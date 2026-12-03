import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import type { Response } from 'express';
import { existsSync } from 'fs';
import { PDFDocument } from 'pdf-lib';
import { Op } from 'sequelize';
import { Document } from '../document.model';
import { DocumentLink } from '../models/document-link.model';
import { Client } from '../../clients/client.model';
import { Company } from '../../companies/company.model';
import { AuditService } from '../../audit/audit.service';
import { AuditAction } from '../../audit/audit.model';
import { computePurchaseCircuits } from '../helpers/purchase-circuit.helper';
import {
  buildAdministrativeBundleFilename,
  buildAdministrativeDocumentFilename,
  buildOrderedZipEntryNames,
  sortDocumentsForAdministrativeBundle,
} from '../helpers/document-filename.helper';
import { resolveSafeStorageFilePath } from '../../../common/utils/storage-path.util';
import { readDecryptedVaultFile } from '../../../common/utils/vault-crypto.util';

const MAX_BUNDLE_DOCUMENTS = 50;

export type DocumentBundleDownloadMode = 'merged' | 'zip';

export interface DocumentBundleItemPreview {
  id: number;
  documentType: string | null;
  documentLetter: string | null;
  documentNumber: string | null;
  documentDate: string | null;
  originalName: string;
  administrativeFileName: string;
  order: number;
  isCurrent: boolean;
}

export interface DocumentBundlePreviewResponse {
  documentId: number;
  hasAssociations: boolean;
  isCompleteConciliation: boolean;
  totalDocuments: number;
  singleFileName: string;
  mergedFileName: string;
  zipFileName: string;
  documents: DocumentBundleItemPreview[];
}

interface ResolvedBundleContext {
  primaryDoc: Document;
  documents: Document[];
  isCompleteConciliation: boolean;
}

interface LoadedBundleFile {
  doc: Document;
  buffer: Buffer;
}

/**
 * Servicio dedicado a la descarga administrativa de comprobantes asociados
 * (legajo completo en un solo PDF unificado o en paquete ZIP ordenado).
 */
@Injectable()
export class DocumentBundleDownloadService {
  private readonly logger = new Logger(DocumentBundleDownloadService.name);

  constructor(
    @InjectModel(Document)
    private readonly documentModel: typeof Document,
    @InjectModel(DocumentLink)
    private readonly documentLinkModel: typeof DocumentLink,
    private readonly auditService: AuditService,
  ) {}

  private assertCompanyScope(companyId?: number | null): number {
    const parsed = Number(companyId);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      throw new ForbiddenException(
        'Compañía inválida para descargar legajos documentales.',
      );
    }
    return parsed;
  }

  /**
   * Recorre la componente conexa completa de vínculos desde `documentId` dentro del tenant
   * (por ejemplo Factura ↔ Remito ↔ Orden de Compra + Recibo/NC), ordena los documentos
   * en orden administrativo lógico y evalúa si conforman una conciliación 3-vías completa.
   */
  private async resolveBundleContext(
    documentId: number,
    companyId: number,
  ): Promise<ResolvedBundleContext> {
    const scopedCompanyId = this.assertCompanyScope(companyId);

    const anchorDoc = await this.documentModel.findOne({
      where: { id: documentId, companyId: scopedCompanyId },
      include: [
        {
          model: Company,
          attributes: ['id', 'name', 'legalName', 'tradeName', 'taxId'],
          required: false,
        },
        {
          model: Client,
          as: 'client',
          attributes: ['id', 'name', 'tradeName'],
          required: false,
        },
        {
          model: Client,
          as: 'supplier',
          attributes: ['id', 'name', 'tradeName'],
          required: false,
        },
      ],
    });

    if (!anchorDoc) {
      throw new NotFoundException(
        `Documento #${documentId} no encontrado en tu compañía.`,
      );
    }

    const companyLinks = await this.documentLinkModel.findAll({
      where: { companyId: scopedCompanyId },
      attributes: ['sourceDocumentId', 'targetDocumentId', 'linkType'],
    });

    const adjacency = new Map<number, Set<number>>();
    for (const link of companyLinks) {
      const src = Number(link.sourceDocumentId);
      const tgt = Number(link.targetDocumentId);
      if (!Number.isInteger(src) || !Number.isInteger(tgt) || src === tgt) {
        continue;
      }
      if (!adjacency.has(src)) adjacency.set(src, new Set<number>());
      if (!adjacency.has(tgt)) adjacency.set(tgt, new Set<number>());
      adjacency.get(src)!.add(tgt);
      adjacency.get(tgt)!.add(src);
    }

    const visited = new Set<number>([documentId]);
    const queue: number[] = [documentId];

    while (queue.length > 0 && visited.size < MAX_BUNDLE_DOCUMENTS) {
      const current = queue.shift()!;
      const neighbors = adjacency.get(current);
      if (!neighbors) continue;
      for (const next of neighbors) {
        if (!visited.has(next)) {
          visited.add(next);
          if (visited.size >= MAX_BUNDLE_DOCUMENTS) break;
          queue.push(next);
        }
      }
    }

    const componentIds = Array.from(visited);
    const docs =
      componentIds.length === 1
        ? [anchorDoc]
        : await this.documentModel.findAll({
            where: {
              companyId: scopedCompanyId,
              id: { [Op.in]: componentIds },
            },
            include: [
              {
                model: Company,
                attributes: ['id', 'name', 'legalName', 'tradeName', 'taxId'],
                required: false,
              },
              {
                model: Client,
                as: 'client',
                attributes: ['id', 'name', 'tradeName'],
                required: false,
              },
              {
                model: Client,
                as: 'supplier',
                attributes: ['id', 'name', 'tradeName'],
                required: false,
              },
            ],
          });

    const sortedDocs = sortDocumentsForAdministrativeBundle(docs);
    const primaryDoc =
      sortedDocs.find((d) => d.id === documentId) || anchorDoc;

    const circuitMap = computePurchaseCircuits(
      sortedDocs.map((d) => ({
        id: d.id,
        documentType: d.documentType,
        documentNumber: d.documentNumber,
        documentDate: d.documentDate,
        fiscalDirection: d.fiscalDirection,
      })),
      companyLinks
        .filter(
          (l) =>
            visited.has(Number(l.sourceDocumentId)) &&
            visited.has(Number(l.targetDocumentId)),
        )
        .map((l) => ({
          sourceDocumentId: l.sourceDocumentId,
          targetDocumentId: l.targetDocumentId,
          linkType: l.linkType,
        })),
    );

    const isCompleteConciliation = Array.from(circuitMap.values()).some(
      (summary) => summary.status === 'COMPLETE',
    );

    return {
      primaryDoc,
      documents: sortedDocs,
      isCompleteConciliation,
    };
  }

  /**
   * Lee y descifra desde bóveda los PDFs físicos correspondientes a los documentos del legajo.
   */
  private loadDecryptedBundleFiles(
    docs: Document[],
    companyId: number,
  ): { loaded: LoadedBundleFile[]; missing: string[] } {
    const loaded: LoadedBundleFile[] = [];
    const missing: string[] = [];

    for (const doc of docs) {
      try {
        const fullPath = resolveSafeStorageFilePath(
          doc.filePath,
          doc.companyId,
          doc.fileName,
        );
        if (!existsSync(fullPath)) {
          missing.push(`#${doc.id} - ${doc.originalName} (no encontrado en bóveda)`);
          continue;
        }
        const buffer = readDecryptedVaultFile(fullPath, companyId);
        loaded.push({ doc, buffer });
      } catch (err: any) {
        this.logger.warn(
          `No se pudo leer PDF del documento #${doc.id} para el legajo: ${err?.message}`,
        );
        missing.push(`#${doc.id} - ${doc.originalName} (${err?.message || 'error de lectura'})`);
      }
    }

    return { loaded, missing };
  }

  /**
   * Une múltiples buffers PDF en un único documento PDF respetando el orden recibido.
   */
  async mergePdfBuffers(items: LoadedBundleFile[]): Promise<Buffer> {
    const mergedPdf = await PDFDocument.create();
    let mergedCount = 0;

    for (const item of items) {
      try {
        const sourcePdf = await PDFDocument.load(item.buffer, {
          ignoreEncryption: true,
        });
        const copiedPages = await mergedPdf.copyPages(
          sourcePdf,
          sourcePdf.getPageIndices(),
        );
        for (const page of copiedPages) {
          mergedPdf.addPage(page);
        }
        mergedCount += 1;
      } catch (err: any) {
        this.logger.warn(
          `No se pudo fusionar el PDF del documento #${item.doc.id} (${item.doc.originalName}): ${err?.message}`,
        );
      }
    }

    if (mergedCount === 0) {
      throw new NotFoundException(
        'No se pudo generar el PDF unificado porque ninguno de los archivos asociados es un PDF válido en bóveda.',
      );
    }

    const savedBytes = await mergedPdf.save();
    return Buffer.from(savedBytes);
  }

  /**
   * Devuelve metadatos del legajo asociado para el diálogo de descarga del visor PDF.
   */
  async getBundlePreviewInfo(
    documentId: number,
    companyId: number,
  ): Promise<DocumentBundlePreviewResponse> {
    const { primaryDoc, documents, isCompleteConciliation } =
      await this.resolveBundleContext(documentId, companyId);

    return {
      documentId: primaryDoc.id,
      hasAssociations: documents.length > 1,
      isCompleteConciliation,
      totalDocuments: documents.length,
      singleFileName: buildAdministrativeDocumentFilename(primaryDoc),
      mergedFileName: buildAdministrativeBundleFilename({
        docs: documents,
        primaryDoc,
        format: 'pdf',
        isCompleteConciliation,
      }),
      zipFileName: buildAdministrativeBundleFilename({
        docs: documents,
        primaryDoc,
        format: 'zip',
        isCompleteConciliation,
      }),
      documents: documents.map((doc, idx) => ({
        id: doc.id,
        documentType: doc.documentType || null,
        documentLetter: doc.documentLetter || null,
        documentNumber: doc.documentNumber || null,
        documentDate: doc.documentDate || null,
        originalName: doc.originalName,
        administrativeFileName: buildAdministrativeDocumentFilename(doc),
        order: idx + 1,
        isCurrent: doc.id === primaryDoc.id,
      })),
    };
  }

  protected async createZipArchive(): Promise<any> {
    const { ZipArchive } = await import('archiver');
    return new ZipArchive({ zlib: { level: 6 } });
  }

  /**
   * Transmite al cliente el legajo asociado en modo `merged` (un solo PDF) o `zip` (archivos separados ordenados).
   */
  async streamAssociatedBundle(params: {
    documentId: number;
    companyId: number;
    actorUserId?: number;
    mode: string;
    res: Response;
  }): Promise<void> {
    const normalizedMode = String(params.mode || 'merged')
      .trim()
      .toLowerCase();

    if (normalizedMode !== 'merged' && normalizedMode !== 'zip') {
      throw new BadRequestException(
        'Modo de descarga inválido. Utiliza "merged" (PDF unificado) o "zip" (archivos separados).',
      );
    }

    const scopedCompanyId = this.assertCompanyScope(params.companyId);
    const { primaryDoc, documents, isCompleteConciliation } =
      await this.resolveBundleContext(params.documentId, scopedCompanyId);

    const { loaded, missing } = this.loadDecryptedBundleFiles(
      documents,
      scopedCompanyId,
    );

    if (loaded.length === 0) {
      throw new NotFoundException(
        'No se encontraron archivos PDF físicos disponibles en la bóveda para descargar.',
      );
    }

    const format = normalizedMode === 'zip' ? 'zip' : 'pdf';
    const bundleFileName = buildAdministrativeBundleFilename({
      docs: loaded.map((item) => item.doc),
      primaryDoc,
      format,
      isCompleteConciliation,
    });

    await this.auditService
      .log({
        action: AuditAction.DOWNLOAD,
        entity: 'Document',
        entityId: primaryDoc.id,
        companyId: scopedCompanyId,
        userId: params.actorUserId,
        description: `Descarga de legajo asociado (${normalizedMode === 'zip' ? 'ZIP' : 'PDF unificado'}, ${loaded.length} archivos): ${bundleFileName}`,
      })
      .catch(() => undefined);

    if (normalizedMode === 'merged') {
      const mergedBuffer = await this.mergePdfBuffers(loaded);
      params.res.set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${bundleFileName}"`,
        'Content-Length': String(mergedBuffer.length),
      });
      params.res.send(mergedBuffer);
      return;
    }

    params.res.set({
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${bundleFileName}"`,
    });

    const archive = await this.createZipArchive();
    archive.on('error', (err: any) => {
      this.logger.error(
        `Error generando ZIP de legajo asociado #${primaryDoc.id}: ${err?.message}`,
      );
      if (!params.res.headersSent) {
        params.res.status(500).end();
      } else {
        params.res.end();
      }
    });

    archive.pipe(params.res);

    const entryNames = buildOrderedZipEntryNames(
      loaded.map((item) => item.doc),
    );
    loaded.forEach((item, idx) => {
      archive.append(item.buffer, { name: entryNames[idx] });
    });

    if (missing.length > 0) {
      archive.append(
        Buffer.from(
          `Archivos omitidos por no encontrarse disponibles en bóveda:\r\n${missing.join('\r\n')}`,
          'utf8',
        ),
        { name: '_archivos_omitidos.txt' },
      );
    }

    await archive.finalize();
  }
}
