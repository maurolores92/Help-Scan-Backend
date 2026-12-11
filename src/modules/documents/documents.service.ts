import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { col, fn, Op } from 'sequelize';
import { existsSync, unlinkSync } from 'fs';
import { Readable } from 'stream';
import {
  readDecryptedVaultFile,
  writeEncryptedVaultFile,
} from '../../common/utils/vault-crypto.util';
import {
  Document,
  DocumentFiscalDirection,
  DocumentPaymentStatus,
  DocumentSource,
  DocumentStatus,
} from './document.model';
import { DocumentFormRecord } from './models/document-form-record.model';
import { DocumentFormsService } from './services/document-forms.service';
import {
  classifyDocumentFiscalDirection,
  isPurchaseOrderDocument,
  resolveClientPartyForDocument,
} from './helpers/document-direction.helper';
import { QueryDocumentDto } from './dto/query-document.dto';
import { ValidateDocumentDto } from './dto/validate-document.dto';
import { RejectDocumentDto } from './dto/reject-document.dto';
import { UpdatePaymentStatusDto } from './dto/update-payment-status.dto';
import { resolveSafeStorageFilePath } from '../../common/utils/storage-path.util';
import { AuditService } from '../audit/audit.service';
import { AuditAction } from '../audit/audit.model';
import { NotificationsService } from '../notifications/notifications.service';
import { Company } from '../companies/company.model';
import { Client } from '../clients/client.model';
import { Users } from '../users/users.model';
import {
  buildDocumentUploaderInclude,
  buildDocumentValidatorInclude,
} from './helpers/document-user-includes.helper';
import { ClientsService } from '../clients/clients.service';
import { SupplierRegistryService } from '../clients/services/supplier-registry.service';
import { TenantQuotasService } from '../plans/services/tenant-quotas.service';
import {
  assertValidPdfUpload,
  isValidPdfBufferHeader,
  prepareTenantPdfStorageTarget,
} from './helpers/document-storage.helper';
import {
  buildCircuitScopeWhereCondition,
  buildDocumentSearchWhere,
} from './helpers/document-search.helper';
import { extractDiscountInputFromMetadata } from './helpers/document-fiscal-checks.helper';
import { DocumentFiscalChecksService } from './services/document-fiscal-checks.service';
import { ConciliationEvaluationService } from '../conciliation-templates/services/conciliation-evaluation.service';
import { DocumentLinksService } from './services/document-links.service';
import { DocumentVaultScopeService } from './services/document-vault-scope.service';
import { DocumentProcessingQueueService } from './services/document-processing-queue.service';
import { DocumentUploadQueueService } from './services/document-upload-queue.service';
import { TenantInboxWatcherService } from './services/tenant-inbox-watcher.service';
import { isPlatformSuperAdmin } from '../../common/utils/tenant-scope.util';
import { parsePdfBuffer } from './helpers/pdf-parse.helper';

@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);

  constructor(
    @InjectModel(Document)
    private readonly documentModel: typeof Document,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
    private readonly tenantQuotasService: TenantQuotasService,
    private readonly fiscalChecksService: DocumentFiscalChecksService,
    private readonly processingQueue: DocumentProcessingQueueService,
    private readonly uploadQueue: DocumentUploadQueueService,
    private readonly inboxWatcherService: TenantInboxWatcherService,
    @Optional() private readonly clientsService?: ClientsService,
    @Optional() private readonly documentFormsService?: DocumentFormsService,
    @Optional() private readonly documentLinksService?: DocumentLinksService,
    @Optional() private readonly supplierRegistry?: SupplierRegistryService,
    @Optional() private readonly conciliationEvaluation?: ConciliationEvaluationService,
    @Optional() private readonly vaultScope?: DocumentVaultScopeService,
  ) {}

  private assertValidCompanyScope(companyId?: number | null): number {
    const parsed = Number(companyId);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      throw new ForbiddenException(
        'Acceso denegado: Se requiere pertenecer a una compañía activa para operar con documentos.',
      );
    }
    return parsed;
  }

  getUploadQueueStatus() {
    return this.uploadQueue.getStatus();
  }

  async getCompanyQueueStatus(companyId: number) {
    const scopedCompanyId = this.assertValidCompanyScope(companyId);
    const snapshot =
      await this.processingQueue.getCompanyQueueSnapshot(scopedCompanyId);
    const uploadStatus = this.uploadQueue.getStatus();
    return {
      ...uploadStatus,
      ...snapshot,
      isProcessing: snapshot.isProcessing || uploadStatus.isProcessing,
    };
  }

  async uploadFromApp(
    file: Express.Multer.File,
    user: {
      id: number;
      companyId: number;
      role?: string;
      username?: string;
      name?: string;
      lastName?: string;
    },
  ): Promise<Document> {
    if (isPlatformSuperAdmin(user)) {
      throw new ForbiddenException(
        'El Super Administrador de plataforma no puede subir documentos.',
      );
    }

    if (!user.companyId || user.companyId <= 0) {
      throw new BadRequestException(
        'El usuario no posee una compañía asignada',
      );
    }

    assertValidPdfUpload(file);

    // Encolado secuencial de 1 en 1 para proteger CPU, RAM y conexiones de la base de datos
    return this.uploadQueue.enqueue(
      {
        companyId: user.companyId,
        userId: user.id,
        fileName: file.originalname,
        source: 'web',
      },
      async () => {
        let pageCount = 1;
        try {
          const parsed = await parsePdfBuffer(file.buffer);
          pageCount = Math.max(1, Number(parsed?.numpages || 1));
        } catch {
          pageCount = 1;
        }

        await this.tenantQuotasService.assertCanStoreDocument(
          user.companyId,
          file.size,
          pageCount,
        );

        const target = prepareTenantPdfStorageTarget(user.companyId, file);
        const duplicate = await this.documentModel.findOne({
          where: { companyId: user.companyId, fileHash: target.fileHash },
          attributes: ['id', 'originalName'],
        });

        if (duplicate) {
          throw new BadRequestException(
            `Este archivo PDF ya se encuentra registrado en su compañía como '${duplicate.originalName}'`,
          );
        }

        writeEncryptedVaultFile(
          target.fullPhysicalPath,
          file.buffer,
          user.companyId,
        );

        const document = await this.documentModel.create({
          companyId: user.companyId,
          userId: user.id,
          originalName: file.originalname,
          fileName: target.physicalFileName,
          filePath: target.relativePath,
          fileSize: file.size,
          mimeType: file.mimetype,
          pageCount,
          source: DocumentSource.APP_UPLOAD,
          status: DocumentStatus.PENDING,
          fileHash: target.fileHash,
        } as never);

        // Odómetro acumulativo estricto: suma hojas y jamás disminuye al borrar
        await this.tenantQuotasService.recordPagesUploaded(
          user.companyId,
          pageCount,
        );

        await this.auditService.log({
          action: AuditAction.UPLOAD,
          entity: 'Document',
          entityId: document.id,
          companyId: user.companyId,
          userId: user.id,
          payload: {
            documentId: document.id,
            fileName: document.fileName,
            filePath: document.filePath,
            size: document.fileSize,
            source: document.source,
          },
          description: `Se subió el documento PDF '${document.originalName}' desde la aplicación`,
        });

        await this.notificationsService.dispatch({
          type: 'document.uploaded',
          title: '📄 Documento cargado',
          body: `Se recibió '${document.originalName}' y comenzó la extracción automática de datos con OCR`,
          companyId: user.companyId,
          actorUser: { id: user.id },
          extraData: { documentId: document.id, link: '/documents' },
        });

        this.processingQueue.enqueue(document.id, user.id);
        void this.processingQueue.emitCompanyQueueSnapshot?.(user.companyId);

        return document;
      },
    );
  }

  async uploadMultipleFromApp(
    files: Express.Multer.File[],
    user: {
      id: number;
      companyId: number;
      role?: string;
      username?: string;
      name?: string;
      lastName?: string;
    },
  ) {
    if (!files || files.length === 0) {
      throw new BadRequestException('No se han enviado archivos para subir');
    }

    const results = await Promise.allSettled(
      files.map((file) => this.uploadFromApp(file, user)),
    );

    const uploaded: Document[] = [];
    const errors: Array<{ fileName: string; reason: string }> = [];

    results.forEach((res, index) => {
      const file = files[index];
      if (res.status === 'fulfilled') {
        uploaded.push(res.value);
      } else {
        errors.push({
          fileName: file?.originalname || `Archivo #${index + 1}`,
          reason: res.reason?.message || 'Error al procesar el archivo',
        });
      }
    });

    return {
      total: files.length,
      successCount: uploaded.length,
      failedCount: errors.length,
      documents: uploaded,
      errors,
    };
  }

  /**
   * Ingesta unificado de buffers PDF provenientes de canales automáticos
   * (Correo electrónico IMAP, WhatsApp, Telegram) hacia la bóveda cifrada del VPS.
   */
  async ingestPdfFromChannel(params: {
    companyId: number;
    buffer: Buffer;
    originalName: string;
    mimeType?: string;
    source: DocumentSource;
    sourceEmailId?: number | null;
    actorUserId?: number | null;
    channelContextLabel?: string;
  }): Promise<{ document: Document; isDuplicate: boolean }> {
    const companyId = this.assertValidCompanyScope(params.companyId);

    if (!isValidPdfBufferHeader(params.buffer)) {
      throw new BadRequestException(
        `El archivo '${params.originalName}' no posee una cabecera PDF válida (%PDF-).`,
      );
    }

    const fakeMulterFile = {
      originalname: params.originalName,
      mimetype: params.mimeType || 'application/pdf',
      buffer: params.buffer,
      size: params.buffer.length,
    } as Express.Multer.File;

    return this.uploadQueue.enqueue(
      {
        companyId,
        userId: params.actorUserId || 0,
        fileName: params.originalName,
        source:
          params.source === DocumentSource.EMAIL
            ? 'email'
            : params.source === DocumentSource.WHATSAPP
              ? 'whatsapp'
              : params.source === DocumentSource.TELEGRAM
                ? 'telegram'
                : 'sync',
      },
      async () => {
        const target = prepareTenantPdfStorageTarget(companyId, fakeMulterFile);

        const existing = await this.documentModel.findOne({
          where: { companyId, fileHash: target.fileHash },
        });
        if (existing) {
          return { document: existing, isDuplicate: true };
        }

        let pageCount = 1;
        try {
          const parsed = await parsePdfBuffer(params.buffer);
          pageCount = Math.max(1, Number(parsed?.numpages || 1));
        } catch {
          pageCount = 1;
        }

        await this.tenantQuotasService.assertCanStoreDocument(
          companyId,
          params.buffer.length,
          pageCount,
        );

        writeEncryptedVaultFile(
          target.fullPhysicalPath,
          params.buffer,
          companyId,
        );

        const document = await this.documentModel.create({
          companyId,
          userId: params.actorUserId ?? null,
          originalName: params.originalName,
          fileName: target.physicalFileName,
          filePath: target.relativePath,
          fileSize: params.buffer.length,
          mimeType: params.mimeType || 'application/pdf',
          pageCount,
          source: params.source,
          sourceEmailId: params.sourceEmailId ?? null,
          status: DocumentStatus.PENDING,
          fileHash: target.fileHash,
        } as never);

        await this.tenantQuotasService.recordPagesUploaded(
          companyId,
          pageCount,
        );

        await this.auditService.log({
          action: AuditAction.UPLOAD,
          entity: 'Document',
          entityId: document.id,
          companyId,
          userId: params.actorUserId ?? undefined,
          payload: {
            documentId: document.id,
            fileName: document.fileName,
            filePath: document.filePath,
            size: document.fileSize,
            source: document.source,
            sourceEmailId: params.sourceEmailId ?? null,
            context: params.channelContextLabel || null,
          },
          description: `Se ingresó '${document.originalName}' vía ${params.source}${params.channelContextLabel ? ` (${params.channelContextLabel})` : ''}`,
        });

        await this.notificationsService.dispatch({
          type: 'document.uploaded',
          title:
            params.source === DocumentSource.EMAIL
              ? '📄 PDF ingresado por Correo'
              : '📄 Documento ingresado',
          body: `Se recibió '${document.originalName}'${params.channelContextLabel ? ` (${params.channelContextLabel})` : ''} y comenzó la extracción automática con IA`,
          companyId,
          actorUser: params.actorUserId ? { id: params.actorUserId } : null,
          extraData: { documentId: document.id, link: '/documents' },
        });

        this.processingQueue.enqueue(
          document.id,
          params.actorUserId ?? undefined,
        );
        void this.processingQueue.emitCompanyQueueSnapshot?.(companyId);

        return { document, isDuplicate: false };
      },
    );
  }

  async scanFtpFolder(companyId: number, actorUserId?: number) {
    const scopedCompanyId = this.assertValidCompanyScope(companyId);
    return this.inboxWatcherService.scanTenantInbox(
      scopedCompanyId,
      actorUserId,
    );
  }

  async getFacets(
    companyId: number,
    circuitScope?: 'purchases' | 'sales',
    excludeCompleteConciliations = false,
  ) {
    const scopedCompanyId = this.assertValidCompanyScope(companyId);
    const scopeWhere = circuitScope
      ? {
          [Op.and]: [
            { companyId: scopedCompanyId },
            buildCircuitScopeWhereCondition(circuitScope),
          ],
        }
      : { companyId: scopedCompanyId };
    const exclusion = excludeCompleteConciliations
      ? await this.vaultScope?.buildCompleteConciliationExclusion(scopedCompanyId)
      : null;
    const vaultWhere = exclusion ? { [Op.and]: [scopeWhere, exclusion] } : scopeWhere;

    const [typeRows, statusRows, departmentRows, scopedDocsForCircuit] =
      await Promise.all([
        this.documentModel.findAll({
          attributes: ['documentType', [fn('COUNT', col('id')), 'count']],
          where: {
            [Op.and]: [vaultWhere, { documentType: { [Op.ne]: null } }],
          },
          group: ['documentType'],
          order: [[fn('COUNT', col('id')), 'DESC']],
          raw: true,
        }) as unknown as Promise<
          Array<{ documentType: string; count: string | number }>
        >,

        this.documentModel.findAll({
          attributes: ['status', [fn('COUNT', col('id')), 'count']],
          where: vaultWhere,
          group: ['status'],
          raw: true,
        }) as unknown as Promise<
          Array<{ status: string; count: string | number }>
        >,

        this.documentModel.findAll({
          attributes: ['department', [fn('COUNT', col('id')), 'count']],
          where: {
            [Op.and]: [vaultWhere, { department: { [Op.ne]: null } }],
          },
          group: ['department'],
          order: [[fn('COUNT', col('id')), 'DESC']],
          limit: 15,
          raw: true,
        }) as unknown as Promise<
          Array<{ department: string; count: string | number }>
        >,

        this.conciliationEvaluation
          ? (this.documentModel.findAll({
              attributes: ['id'],
              where: scopeWhere,
              raw: true,
            }) as unknown as Promise<Array<{ id: number }>>)
          : Promise.resolve([]),
      ]);

    const circuitSummary = this.conciliationEvaluation
      ? await this.conciliationEvaluation
          .countStatuses(
            scopedCompanyId,
            new Set(scopedDocsForCircuit.map((row) => Number(row.id))),
          )
          .catch(() => ({ complete: 0, incomplete: 0 }))
      : { complete: 0, incomplete: 0 };

    return {
      documentTypes: typeRows
        .filter((r) => Boolean(r.documentType))
        .map((r) => ({ value: r.documentType, count: Number(r.count) })),
      statuses: statusRows
        .filter((r) => Boolean(r.status))
        .map((r) => ({ value: r.status, count: Number(r.count) })),
      departments: departmentRows
        .filter((r) => Boolean(r.department))
        .map((r) => ({ value: r.department, count: Number(r.count) })),
      circuitSummary,
    };
  }

  async validateDocument(
    id: number,
    companyId: number,
    userId: number,
    dto: ValidateDocumentDto,
  ) {
    const doc = await this.findById(id, companyId);

    const updatePayload: any = {
      status: DocumentStatus.VALIDATED,
      validatedByUserId: userId,
      validatedAt: new Date(),
    };

    if (dto.documentType !== undefined)
      updatePayload.documentType = dto.documentType;
    if (dto.documentNumber !== undefined)
      updatePayload.documentNumber = dto.documentNumber;
    if (dto.documentDate !== undefined)
      updatePayload.documentDate = dto.documentDate;
    if (dto.dueDate !== undefined) updatePayload.dueDate = dto.dueDate;
    if (dto.issuerName !== undefined) updatePayload.issuerName = dto.issuerName;
    if (dto.issuerTaxId !== undefined)
      updatePayload.issuerTaxId = dto.issuerTaxId;
    if (dto.recipientName !== undefined)
      updatePayload.recipientName = dto.recipientName;
    if (dto.recipientTaxId !== undefined)
      updatePayload.recipientTaxId = dto.recipientTaxId;
    if (dto.recipientPhone !== undefined)
      updatePayload.recipientPhone = dto.recipientPhone;
    if (dto.recipientEmail !== undefined)
      updatePayload.recipientEmail = dto.recipientEmail;
    if (dto.deliveryAddress !== undefined)
      updatePayload.deliveryAddress = dto.deliveryAddress;
    if (dto.responsiblePerson !== undefined)
      updatePayload.responsiblePerson = dto.responsiblePerson;
    if (dto.currency !== undefined) updatePayload.currency = dto.currency;
    if (dto.netAmount !== undefined) updatePayload.netAmount = dto.netAmount;
    if (dto.taxAmount !== undefined) updatePayload.taxAmount = dto.taxAmount;
    if (dto.totalAmount !== undefined)
      updatePayload.totalAmount = dto.totalAmount;
    if (dto.paymentTerms !== undefined)
      updatePayload.paymentTerms = dto.paymentTerms;
    if (dto.paymentMethod !== undefined)
      updatePayload.paymentMethod = dto.paymentMethod;
    if (dto.referenceNumber !== undefined)
      updatePayload.referenceNumber = dto.referenceNumber;
    if (dto.cae !== undefined) updatePayload.cae = dto.cae;
    if (dto.taxCondition !== undefined)
      updatePayload.taxCondition = dto.taxCondition;
    if (dto.documentLetter !== undefined)
      updatePayload.documentLetter = dto.documentLetter;
    if (dto.pointOfSale !== undefined)
      updatePayload.pointOfSale = dto.pointOfSale;
    if (dto.caeDueDate !== undefined) updatePayload.caeDueDate = dto.caeDueDate;
    if (dto.purchaseOrderNumber !== undefined)
      updatePayload.purchaseOrderNumber = dto.purchaseOrderNumber;
    if (dto.exemptAmount !== undefined)
      updatePayload.exemptAmount = dto.exemptAmount;
    if (dto.otherTaxesAmount !== undefined)
      updatePayload.otherTaxesAmount = dto.otherTaxesAmount;
    if (dto.carrierName !== undefined)
      updatePayload.carrierName = dto.carrierName;
    if (dto.department !== undefined) updatePayload.department = dto.department;
    if (dto.branch !== undefined) updatePayload.branch = dto.branch;
    if (dto.period !== undefined) updatePayload.period = dto.period;
    if (dto.summary !== undefined) updatePayload.summary = dto.summary;
    if (dto.tags !== undefined) updatePayload.tags = dto.tags;
    if (dto.validationNotes !== undefined)
      updatePayload.validationNotes = dto.validationNotes;
    if (dto.paymentStatus !== undefined) {
      updatePayload.paymentStatus = dto.paymentStatus;
      if (dto.paymentStatus === DocumentPaymentStatus.PAID) {
        updatePayload.paidAt =
          dto.paidAt || doc.paidAt || new Date().toISOString().slice(0, 10);
      } else if (
        dto.paymentStatus === DocumentPaymentStatus.PENDING ||
        dto.paymentStatus === DocumentPaymentStatus.NOT_APPLICABLE
      ) {
        updatePayload.paidAt = null;
      }
    } else if (dto.paidAt !== undefined) {
      updatePayload.paidAt = dto.paidAt;
    }
    if (dto.paymentReference !== undefined)
      updatePayload.paymentReference = dto.paymentReference;
    if (dto.items !== undefined) {
      updatePayload.items = dto.items;
      updatePayload.extractedData = {
        ...(doc.extractedData || {}),
        ...(dto.extractedData || {}),
        items: dto.items,
      };
    } else if (dto.extractedData?.items !== undefined) {
      updatePayload.items = dto.extractedData.items;
      updatePayload.extractedData = {
        ...(doc.extractedData || {}),
        ...dto.extractedData,
      };
    } else if (dto.extractedData) {
      updatePayload.extractedData = {
        ...(doc.extractedData || {}),
        ...dto.extractedData,
      };
    }

    const discountMeta = extractDiscountInputFromMetadata(
      updatePayload.extractedData ?? doc.extractedData,
      dto.formData ?? doc.formRecord?.formData,
    );

    const fiscalEval = await this.fiscalChecksService.evaluateDocument(
      doc.companyId,
      {
        id: doc.id,
        documentType: updatePayload.documentType ?? doc.documentType,
        documentLetter: updatePayload.documentLetter ?? doc.documentLetter,
        documentNumber: updatePayload.documentNumber ?? doc.documentNumber,
        pointOfSale: updatePayload.pointOfSale ?? doc.pointOfSale,
        issuerTaxId: updatePayload.issuerTaxId ?? doc.issuerTaxId,
        recipientTaxId: updatePayload.recipientTaxId ?? doc.recipientTaxId,
        netAmount: updatePayload.netAmount ?? doc.netAmount,
        taxAmount: updatePayload.taxAmount ?? doc.taxAmount,
        exemptAmount: updatePayload.exemptAmount ?? doc.exemptAmount,
        otherTaxesAmount:
          updatePayload.otherTaxesAmount ?? doc.otherTaxesAmount,
        ...discountMeta,
        totalAmount: updatePayload.totalAmount ?? doc.totalAmount,
      },
      doc.id,
    );
    updatePayload.duplicateOfDocumentId = fiscalEval.duplicateOfDocumentId;
    updatePayload.validationWarnings = fiscalEval.validationWarnings;

    const companyModel = this.documentModel?.sequelize?.models?.[
      'Company'
    ] as any;
    const companyProfile =
      companyModel && typeof companyModel.findByPk === 'function'
        ? await companyModel
            .findByPk(doc.companyId, {
              attributes: [
                'id',
                'name',
                'legalName',
                'tradeName',
                'taxId',
                'taxCondition',
                'phone',
                'address',
                'email',
              ],
              raw: true,
            })
            .catch(() => null)
        : null;

    if (dto.fiscalDirection !== undefined) {
      updatePayload.fiscalDirection = dto.fiscalDirection;
      updatePayload.fiscalDirectionManual = true;
    } else if (!doc.fiscalDirectionManual && companyProfile) {
      updatePayload.fiscalDirection = classifyDocumentFiscalDirection(
        companyProfile,
        {
          issuerName: updatePayload.issuerName ?? doc.issuerName,
          issuerTaxId: updatePayload.issuerTaxId ?? doc.issuerTaxId,
          recipientName: updatePayload.recipientName ?? doc.recipientName,
          recipientTaxId: updatePayload.recipientTaxId ?? doc.recipientTaxId,
          recipientPhone: updatePayload.recipientPhone ?? doc.recipientPhone,
          recipientEmail: updatePayload.recipientEmail ?? doc.recipientEmail,
          deliveryAddress: updatePayload.deliveryAddress ?? doc.deliveryAddress,
          extractedData: updatePayload.extractedData ?? doc.extractedData,
          rawText: doc.rawText,
        },
      );
    }

    const effectiveDirection =
      updatePayload.fiscalDirection ??
      doc.fiscalDirection ??
      DocumentFiscalDirection.UNKNOWN;

    let resolvedFormSchema: any = null;
    if (this.documentFormsService) {
      resolvedFormSchema = await this.documentFormsService
        .resolveFormByDocumentType(
          doc.companyId,
          dto.documentType ?? doc.documentType,
        )
        .catch(() => null);
      if (resolvedFormSchema && dto.documentType !== undefined) {
        updatePayload.documentType = resolvedFormSchema.code;
      }
    }

    const effectiveDocType =
      resolvedFormSchema?.code ||
      updatePayload.documentType ||
      doc.documentType;

    const clientResolution = resolveClientPartyForDocument({
      documentType: effectiveDocType,
      fiscalDirection: effectiveDirection,
      issuerName: updatePayload.issuerName ?? doc.issuerName,
      issuerTaxId: updatePayload.issuerTaxId ?? doc.issuerTaxId,
      recipientName: updatePayload.recipientName ?? doc.recipientName,
      recipientTaxId: updatePayload.recipientTaxId ?? doc.recipientTaxId,
      recipientEmail: updatePayload.recipientEmail ?? doc.recipientEmail,
      recipientPhone: updatePayload.recipientPhone ?? doc.recipientPhone,
      deliveryAddress: updatePayload.deliveryAddress ?? doc.deliveryAddress,
      responsiblePerson:
        updatePayload.responsiblePerson ?? doc.responsiblePerson,
      taxCondition: updatePayload.taxCondition ?? doc.taxCondition,
      paymentTerms: updatePayload.paymentTerms ?? doc.paymentTerms,
      extractedData: updatePayload.extractedData ?? doc.extractedData,
    });

    if (dto.clientId !== undefined) {
      if (dto.clientId === null) {
        updatePayload.clientId = null;
      } else {
        if (this.clientsService) {
          await this.clientsService.findById(dto.clientId, doc.companyId);
        }
        updatePayload.clientId = dto.clientId;
      }
    } else if (!clientResolution.shouldLinkClient) {
      updatePayload.clientId = null;
    } else if (
      this.clientsService &&
      clientResolution.party &&
      (dto.recipientTaxId !== undefined ||
        dto.recipientName !== undefined ||
        dto.issuerTaxId !== undefined ||
        dto.issuerName !== undefined ||
        dto.fiscalDirection !== undefined ||
        !doc.clientId)
    ) {
      const matchedClient = await this.clientsService
        .resolveOrCreateClientForDocument(doc.companyId, {
          ...clientResolution.party,
          rawText: doc.rawText,
          extractedData: updatePayload.extractedData ?? doc.extractedData,
          sourceDocumentName: doc.originalName,
          actorUserId: userId,
          fiscalDirection: effectiveDirection,
          allowPurchaseOrderClient: clientResolution.allowPurchaseOrderClient,
          companyProfile,
        })
        .catch(() => null);
      if (matchedClient) {
        updatePayload.clientId = matchedClient.id;
      }
    }

    if (this.supplierRegistry) {
      updatePayload.supplierId = await this.supplierRegistry
        .resolveSupplierIdForDocument(
          doc.companyId,
          {
            documentType: effectiveDocType,
            fiscalDirection: effectiveDirection,
            issuerName: updatePayload.issuerName ?? doc.issuerName,
            issuerTaxId: updatePayload.issuerTaxId ?? doc.issuerTaxId,
            recipientName: updatePayload.recipientName ?? doc.recipientName,
            recipientTaxId: updatePayload.recipientTaxId ?? doc.recipientTaxId,
            recipientEmail: updatePayload.recipientEmail ?? doc.recipientEmail,
            recipientPhone: updatePayload.recipientPhone ?? doc.recipientPhone,
            deliveryAddress:
              updatePayload.deliveryAddress ?? doc.deliveryAddress,
            taxCondition: updatePayload.taxCondition ?? doc.taxCondition,
            extractedData: updatePayload.extractedData ?? doc.extractedData,
            formData: dto.formData ?? doc.formRecord?.formData ?? null,
          },
          {
            companyProfile,
            actorUserId: userId,
            sourceDocumentName: doc.originalName,
          },
        )
        .catch(() => doc.supplierId ?? null);
    }

    await doc.update(updatePayload);

    if (this.documentFormsService) {
      const targetDocType = effectiveDocType || 'documento_general';
      const mergedFormData =
        this.documentFormsService.buildFormDataFromExtraction(
          resolvedFormSchema,
          updatePayload.extractedData ?? doc.extractedData,
          dto.documentType ?? doc.documentType,
          dto.formData ?? doc.formRecord?.formData ?? {},
        );
      if (
        isPurchaseOrderDocument(targetDocType) &&
        !mergedFormData.orderScope
      ) {
        if (effectiveDirection === DocumentFiscalDirection.RECEIVED) {
          mergedFormData.orderScope =
            'OC Recibida de Cliente (Pedido de Venta)';
        } else if (effectiveDirection === DocumentFiscalDirection.EMITTED) {
          mergedFormData.orderScope = 'OC Emitida a Proveedor (Compra)';
        }
      }
      await this.documentFormsService
        .upsertFormRecord({
          companyId: doc.companyId,
          documentId: doc.id,
          schema: resolvedFormSchema,
          documentType: targetDocType,
          formData: mergedFormData,
          actorUserId: userId,
          markValidated: true,
        })
        .catch(() => null);
    }

    if (this.documentLinksService) {
      await this.documentLinksService
        .runAutoExactMatchingForDocument(doc.id, doc.companyId, userId)
        .catch(() => null);
    }

    const refreshedDoc = await this.findById(doc.id, companyId).catch(
      () => doc,
    );

    await this.auditService.log({
      action: AuditAction.VALIDATE,
      entity: 'Document',
      entityId: doc.id,
      companyId: doc.companyId,
      userId,
      payload: {
        documentId: doc.id,
        originalName: doc.originalName,
        documentType: refreshedDoc?.documentType ?? doc.documentType,
        documentNumber: refreshedDoc?.documentNumber ?? doc.documentNumber,
      },
      description: `Documento #${doc.id} ('${doc.originalName}') validado y confirmado manualmente`,
    });

    await this.notificationsService
      .dispatch({
        type: 'DOCUMENT_PROCESSED',
        companyId: doc.companyId,
        targetUserId: userId,
        title: 'Documento Validado',
        body: `El documento '${doc.originalName}' fue validado exitosamente.`,
      })
      .catch(() => null);

    return {
      message: 'Documento validado y confirmado exitosamente',
      document: refreshedDoc,
    };
  }

  async rejectDocument(
    id: number,
    companyId: number,
    userId: number,
    dto: RejectDocumentDto,
  ) {
    const doc = await this.findById(id, companyId);

    await doc.update({
      status: DocumentStatus.REJECTED,
      validationNotes: dto.reason,
      validatedByUserId: userId,
      validatedAt: new Date(),
    });

    await this.auditService.log({
      action: AuditAction.REJECT,
      entity: 'Document',
      entityId: doc.id,
      companyId: doc.companyId,
      userId,
      payload: { documentId: doc.id, originalName: doc.originalName, reason: dto.reason },
      description: `Documento #${doc.id} ('${doc.originalName}') rechazado: ${dto.reason}`,
    });

    await this.notificationsService
      .dispatch({
        type: 'DOCUMENT_ERROR',
        companyId: doc.companyId,
        targetUserId: userId,
        title: 'Documento Rechazado',
        body: `El documento '${doc.originalName}' fue rechazado. Motivo: ${dto.reason}`,
      })
      .catch(() => null);

    return {
      message: 'Documento marcado como rechazado',
      document: doc,
    };
  }

  async updatePaymentStatus(
    id: number,
    companyId: number,
    userId: number,
    dto: UpdatePaymentStatusDto,
  ) {
    const doc = await this.findById(id, companyId);
    const nextPaidAt =
      dto.paymentStatus === DocumentPaymentStatus.PAID
        ? dto.paidAt || doc.paidAt || new Date().toISOString().slice(0, 10)
        : dto.paymentStatus === DocumentPaymentStatus.PENDING ||
            dto.paymentStatus === DocumentPaymentStatus.NOT_APPLICABLE
          ? null
          : (dto.paidAt ?? doc.paidAt);

    await doc.update({
      paymentStatus: dto.paymentStatus,
      paidAt: nextPaidAt,
      paymentReference:
        dto.paymentReference !== undefined
          ? dto.paymentReference || null
          : doc.paymentReference,
    });

    await this.auditService.log({
      action: AuditAction.STATUS_CHANGE,
      entity: 'Document',
      entityId: doc.id,
      companyId: doc.companyId,
      userId,
      payload: {
        paymentStatus: dto.paymentStatus,
        paidAt: nextPaidAt,
        paymentReference: doc.paymentReference,
      },
      description: `Estado de pago de '${doc.originalName}' actualizado a ${dto.paymentStatus}`,
    });

    return {
      message: 'Estado de pago actualizado correctamente',
      document: doc,
    };
  }

  async findAll(companyId: number, query: QueryDocumentDto) {
    const scopedCompanyId = this.assertValidCompanyScope(companyId);
    const { page = 1, limit = 20 } = query;
    const offset = (page - 1) * limit;
    let where: any = buildDocumentSearchWhere(scopedCompanyId, query);

    const normalizedDocType = query.documentType?.toLowerCase().trim();
    const requestedCircuitStatus =
      normalizedDocType === 'circuito_completo' ||
      normalizedDocType === 'conciliacion_completa'
        ? 'COMPLETE'
        : query.circuitStatus;

    if (requestedCircuitStatus && this.conciliationEvaluation) {
      const matchingIds = Array.from(
        await this.conciliationEvaluation.findDocumentIdsByStatus(
          scopedCompanyId,
          requestedCircuitStatus,
          query.conciliationTemplateId,
        ),
      );
      if (matchingIds.length === 0) {
        return {
          data: [],
          meta: {
            totalItems: 0,
            totalPages: 0,
            currentPage: page,
            itemsPerPage: limit,
          },
        };
      }
      where = { [Op.and]: [where, { id: { [Op.in]: matchingIds } }] };
    } else if (query.excludeCompleteConciliations) {
      const exclusion =
        await this.vaultScope?.buildCompleteConciliationExclusion(scopedCompanyId);
      if (exclusion) where = { [Op.and]: [where, exclusion] };
    }

    const { rows, count } = await this.documentModel.findAndCountAll({
      where,
      limit,
      offset,
      attributes: { exclude: ['rawText'] },
      order: [['createdAt', 'DESC']],
      include: [
        {
          model: Company,
          attributes: ['id', 'name', 'slug', 'legalName', 'tradeName', 'taxId'],
        },
        {
          model: Client,
          as: 'client',
          attributes: [
            'id',
            'name',
            'tradeName',
            'taxId',
            'taxIdType',
            'taxCondition',
            'city',
            'province',
          ],
        },
        {
          model: Client,
          as: 'supplier',
          attributes: ['id', 'name', 'tradeName', 'taxId', 'erpCode'],
          required: false,
        },
        buildDocumentUploaderInclude(),
        buildDocumentValidatorInclude(),
        {
          model: DocumentFormRecord,
          attributes: [
            'id',
            'formSchemaId',
            'documentType',
            'formData',
            'schemaVersion',
            'validatedAt',
          ],
        },
      ],
    });

    const enrichedRows = this.documentLinksService
      ? await this.documentLinksService.enrichDocumentsWithBalances(
          scopedCompanyId,
          rows,
        )
      : rows;

    return {
      data: enrichedRows,
      meta: {
        totalItems: count,
        totalPages: Math.ceil(count / limit),
        currentPage: page,
        itemsPerPage: limit,
      },
    };
  }

  async findById(id: number, companyId: number): Promise<Document> {
    const scopedCompanyId = this.assertValidCompanyScope(companyId);
    const doc = await this.documentModel.findByPk(id, {
      include: [
        {
          model: Company,
          attributes: ['id', 'name', 'slug', 'legalName', 'tradeName', 'taxId'],
        },
        {
          model: Client,
          as: 'client',
          attributes: [
            'id',
            'name',
            'tradeName',
            'taxId',
            'taxIdType',
            'taxCondition',
            'email',
            'phone',
            'city',
            'province',
          ],
        },
        {
          model: Client,
          as: 'supplier',
          attributes: ['id', 'name', 'tradeName', 'taxId', 'erpCode'],
          required: false,
        },
        buildDocumentUploaderInclude(),
        buildDocumentValidatorInclude(),
        {
          model: DocumentFormRecord,
          attributes: [
            'id',
            'formSchemaId',
            'documentType',
            'formData',
            'schemaVersion',
            'validatedAt',
          ],
        },
      ],
    });

    if (!doc) {
      throw new NotFoundException(`Documento con ID ${id} no encontrado`);
    }

    if (doc.companyId !== scopedCompanyId) {
      throw new ForbiddenException(
        'No tienes permiso para acceder a este documento',
      );
    }

    return doc;
  }

  async reprocessDocument(id: number, companyId: number, actorUserId?: number) {
    const doc = await this.findById(id, companyId);
    const fullPath = resolveSafeStorageFilePath(
      doc.filePath,
      doc.companyId,
      doc.fileName,
    );

    if (!existsSync(fullPath)) {
      throw new NotFoundException(
        'El archivo PDF físico no se encuentra disponible en la bóveda',
      );
    }

    await doc.update({
      status: DocumentStatus.PENDING,
      errorMessage: null,
    });

    this.processingQueue.enqueue(doc.id, actorUserId ?? null);
    void this.processingQueue.emitCompanyQueueSnapshot?.(companyId);

    return {
      message: `Se inició el reprocesamiento con IA de '${doc.originalName}'`,
      document: doc,
    };
  }

  async getFileStream(id: number, companyId: number) {
    const doc = await this.findById(id, companyId);
    const fullPath = resolveSafeStorageFilePath(
      doc.filePath,
      doc.companyId,
      doc.fileName,
    );

    if (!existsSync(fullPath)) {
      throw new NotFoundException(
        'El archivo físico no se encuentra en el almacenamiento',
      );
    }

    const plainBuffer = readDecryptedVaultFile(fullPath, doc.companyId);
    const stream = Readable.from(plainBuffer);
    return { stream, plainSize: plainBuffer.length, document: doc };
  }

  async remove(id: number, companyId: number, actorUserId?: number) {
    const doc = await this.findById(id, companyId);
    const fullPath = resolveSafeStorageFilePath(
      doc.filePath,
      doc.companyId,
      doc.fileName,
    );

    if (existsSync(fullPath)) {
      try {
        unlinkSync(fullPath);
      } catch (err: any) {
        this.logger.warn(
          `No se pudo eliminar el archivo físico ${fullPath}: ${err.message}`,
        );
      }
    }

    if (this.documentLinksService) {
      await this.documentLinksService
        .cleanupLinksForDeletedDocument(doc.id, doc.companyId)
        .catch(() => null);
    }

    await doc.destroy();

    await this.auditService.log({
      action: AuditAction.DELETE,
      entity: 'Document',
      entityId: id,
      companyId: doc.companyId,
      userId: actorUserId,
      payload: {
        documentId: id,
        originalName: doc.originalName,
        documentType: doc.documentType,
        status: doc.status,
      },
      description: `Se eliminó el documento #${id} '${doc.originalName}'`,
    });

    return {
      success: true,
      message: `Documento '${doc.originalName}' eliminado correctamente`,
    };
  }

  async bulkRemove(ids: number[], companyId: number, actorUserId?: number) {
    const scopedCompanyId = this.assertValidCompanyScope(companyId);
    if (!ids || ids.length === 0) {
      return {
        success: true,
        count: 0,
        message: 'No se enviaron documentos para eliminar',
      };
    }

    const docs = await this.documentModel.findAll({
      where: {
        id: ids,
        companyId: scopedCompanyId,
      },
    });

    let deletedCount = 0;
    const deletedNames: string[] = [];
    const deletedDocuments: Array<{ id: number; originalName: string }> = [];

    for (const doc of docs) {
      const fullPath = resolveSafeStorageFilePath(
        doc.filePath,
        doc.companyId,
        doc.fileName,
      );
      if (existsSync(fullPath)) {
        try {
          unlinkSync(fullPath);
        } catch (err: any) {
          this.logger.warn(
            `No se pudo eliminar el archivo físico ${fullPath}: ${err.message}`,
          );
        }
      }

      if (this.documentLinksService) {
        await this.documentLinksService
          .cleanupLinksForDeletedDocument(doc.id, doc.companyId)
          .catch(() => null);
      }

      await doc.destroy();
      deletedCount++;
      deletedDocuments.push({ id: doc.id, originalName: doc.originalName });
      if (deletedNames.length < 5) {
        deletedNames.push(doc.originalName);
      }
    }

    if (deletedCount > 0) {
      await this.auditService.log({
        action: AuditAction.DELETE,
        entity: 'Document',
        entityId: ids[0],
        companyId: scopedCompanyId,
        userId: actorUserId,
        payload: { deletedCount, documents: deletedDocuments },
        description: `Se eliminaron en lote ${deletedCount} documentos PDF: [${deletedNames.join(', ')}${deletedCount > 5 ? ` y ${deletedCount - 5} más` : ''}]`,
      });
    }

    return {
      success: true,
      count: deletedCount,
      message: `Se eliminaron ${deletedCount} documento(s) correctamente`,
    };
  }

  /**
   * Lista usuarios de la compañía que pueden figurar como origen/carga de documentos.
   */
  async listUploaders(companyId: number) {
    const scopedCompanyId = this.assertValidCompanyScope(companyId);

    return Users.findAll({
      where: { companyId: scopedCompanyId },
      attributes: ['id', 'name', 'lastName', 'username', 'email', 'status'],
      order: [
        ['name', 'ASC'],
        ['id', 'ASC'],
      ],
    });
  }
}
