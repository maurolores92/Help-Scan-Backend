import { ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { Document } from '../document.model';
import { DocumentLink } from '../models/document-link.model';
import { Client } from '../../clients/client.model';
import { Company } from '../../companies/company.model';
import { ConciliationEvaluationService } from '../../conciliation-templates/services/conciliation-evaluation.service';
import { sortDocumentsForAdministrativeBundle } from '../helpers/document-filename.helper';

const MAX_BUNDLE_DOCUMENTS = 50;

const BUNDLE_DOC_INCLUDES = [
  { model: Company, attributes: ['id', 'name', 'legalName', 'tradeName', 'taxId'], required: false },
  { model: Client, as: 'client', attributes: ['id', 'name', 'tradeName'], required: false },
  { model: Client, as: 'supplier', attributes: ['id', 'name', 'tradeName'], required: false },
];

export interface ResolvedBundleContext {
  primaryDoc: Document;
  documents: Document[];
  isCompleteConciliation: boolean;
  /** Nombres de las conciliaciones que el documento tiene completas. */
  completedConciliations: string[];
}

/**
 * Resuelve qué documentos forman el legajo a descargar:
 * - con `conciliationTemplateId`, exactamente el legajo de esa conciliación (núcleo + extras);
 * - sin plantilla, toda la componente conexa de vínculos desde el documento.
 */
@Injectable()
export class DocumentBundleContextService {
  constructor(
    @InjectModel(Document) private readonly documentModel: typeof Document,
    @InjectModel(DocumentLink) private readonly documentLinkModel: typeof DocumentLink,
    @Optional() private readonly conciliationEvaluation?: ConciliationEvaluationService,
  ) {}

  async resolve(
    documentId: number,
    companyId: number,
    conciliationTemplateId?: number,
  ): Promise<ResolvedBundleContext> {
    const scopedCompanyId = Number(companyId);
    if (!Number.isInteger(scopedCompanyId) || scopedCompanyId <= 0) {
      throw new ForbiddenException('Compañía inválida para descargar legajos documentales.');
    }

    const anchorDoc = await this.documentModel.findOne({
      where: { id: documentId, companyId: scopedCompanyId },
      include: BUNDLE_DOC_INCLUDES,
    });
    if (!anchorDoc) {
      throw new NotFoundException(`Documento #${documentId} no encontrado en tu compañía.`);
    }

    const [templateGroupIds, memberships] = await Promise.all([
      this.findTemplateGroupIds(documentId, scopedCompanyId, conciliationTemplateId),
      this.conciliationEvaluation?.evaluateMemberships(scopedCompanyId).catch(() => null),
    ]);
    const componentIds = templateGroupIds ?? (await this.collectLinkedComponent(documentId, scopedCompanyId));

    const docs =
      componentIds.length === 1
        ? [anchorDoc]
        : await this.documentModel.findAll({
            where: { companyId: scopedCompanyId, id: { [Op.in]: componentIds } },
            include: BUNDLE_DOC_INCLUDES,
          });

    const sortedDocs = sortDocumentsForAdministrativeBundle(docs);
    const completedConciliations = (memberships?.get(documentId) ?? [])
      .filter((m) => m.status === 'COMPLETE')
      .map((m) => m.templateName);

    return {
      primaryDoc: sortedDocs.find((d) => d.id === documentId) || anchorDoc,
      documents: sortedDocs,
      isCompleteConciliation: completedConciliations.length > 0,
      completedConciliations,
    };
  }

  private async findTemplateGroupIds(
    documentId: number,
    companyId: number,
    templateId?: number,
  ): Promise<number[] | null> {
    if (!templateId || !this.conciliationEvaluation) return null;
    const { groups } = await this.conciliationEvaluation.evaluate(companyId, templateId, 'ALL');
    const group = groups.find((g) => g.allDocumentIds.includes(documentId));
    return group ? group.allDocumentIds.slice(0, MAX_BUNDLE_DOCUMENTS) : null;
  }

  /** Componente conexa de vínculos (ej. Factura ↔ Remito ↔ OC + Recibo/NC), acotada a 50 documentos. */
  private async collectLinkedComponent(documentId: number, companyId: number): Promise<number[]> {
    const links = await this.documentLinkModel.findAll({
      where: { companyId },
      attributes: ['sourceDocumentId', 'targetDocumentId'],
    });

    const adjacency = new Map<number, Set<number>>();
    for (const link of links) {
      const src = Number(link.sourceDocumentId);
      const tgt = Number(link.targetDocumentId);
      if (!Number.isInteger(src) || !Number.isInteger(tgt) || src === tgt) continue;
      if (!adjacency.has(src)) adjacency.set(src, new Set<number>());
      if (!adjacency.has(tgt)) adjacency.set(tgt, new Set<number>());
      adjacency.get(src)!.add(tgt);
      adjacency.get(tgt)!.add(src);
    }

    const visited = new Set<number>([documentId]);
    const queue: number[] = [documentId];
    while (queue.length > 0 && visited.size < MAX_BUNDLE_DOCUMENTS) {
      const current = queue.shift()!;
      for (const next of adjacency.get(current) ?? []) {
        if (visited.has(next)) continue;
        visited.add(next);
        if (visited.size >= MAX_BUNDLE_DOCUMENTS) break;
        queue.push(next);
      }
    }
    return Array.from(visited);
  }
}
