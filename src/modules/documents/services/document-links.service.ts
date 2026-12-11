import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { Document, DocumentPaymentStatus, DocumentStatus } from '../document.model';
import { DocumentFormRecord } from '../models/document-form-record.model';
import {
  DOCUMENT_LINK_TYPE_LABELS,
  DocumentLink,
  DocumentLinkMatchSource,
  DocumentLinkType,
} from '../models/document-link.model';
import {
  BALANCE_TOLERANCE_AMOUNT,
  DocumentBalanceSummary,
  computeDocumentBalanceSummary,
  computeSourceImputationSummary,
  toNumericAmount,
} from '../helpers/document-balance.helper';
import {
  buildLinkedSummariesForDocument,
  evaluateCounterpartyCompatibility,
  resolveLinkDirectionAndType,
  scoreMatchCandidate,
} from '../helpers/document-matching.helper';
import {
  BatchDocumentLinksDto,
  CreateDocumentLinkDto,
  UpdateDocumentLinkDto,
} from '../dto/document-link.dto';
import { toMatchCandidate } from '../helpers/document-match-candidate.mapper';
import { selectUnambiguousExactSuggestions } from '../helpers/auto-exact-link-selection.helper';
import { FreightLinkPlannerService } from './freight-link-planner.service';
import { ConciliationEvaluationService } from '../../conciliation-templates/services/conciliation-evaluation.service';
import { AuditService } from '../../audit/audit.service';
import { AuditAction, AuditActorType } from '../../audit/audit.model';

const DOC_SUMMARY_ATTRIBUTES = [
  'id',
  'companyId',
  'clientId',
  'supplierId',
  'originalName',
  'documentType',
  'documentLetter',
  'fiscalDirection',
  'pointOfSale',
  'documentNumber',
  'referenceNumber',
  'purchaseOrderNumber',
  'documentDate',
  'dueDate',
  'issuerName',
  'issuerTaxId',
  'recipientName',
  'recipientTaxId',
  'currency',
  'totalAmount',
  'items',
  'status',
  'paymentStatus',
  'extractedData',
];

const COMPACT_LINK_DOC_ATTRIBUTES = [
  'id',
  'documentType',
  'documentLetter',
  'fiscalDirection',
  'documentNumber',
  'documentDate',
  'originalName',
  'totalAmount',
];

@Injectable()
export class DocumentLinksService {
  constructor(
    @InjectModel(DocumentLink)
    private readonly documentLinkModel: typeof DocumentLink,
    @InjectModel(Document)
    private readonly documentModel: typeof Document,
    private readonly auditService: AuditService,
    @Optional() private readonly freightLinkPlanner?: FreightLinkPlannerService,
    @Optional() private readonly conciliationEvaluation?: ConciliationEvaluationService,
  ) {}

  private assertCompanyScope(companyId?: number | null): number {
    const parsed = Number(companyId);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      throw new ForbiddenException('Compañía inválida para gestionar vínculos documentales.');
    }
    return parsed;
  }

  private async loadDocumentOrThrow(id: number, companyId: number): Promise<Document> {
    const doc = await this.documentModel.findOne({
      where: { id, companyId },
      include: [{ model: DocumentFormRecord, attributes: ['id', 'documentType', 'formData'] }],
    });
    if (!doc) {
      throw new NotFoundException(`Documento #${id} no encontrado en tu compañía.`);
    }
    return doc;
  }

  private serializeRelatedDoc(doc: any) {
    if (!doc) return null;
    const plain = typeof doc.toJSON === 'function' ? doc.toJSON() : doc;
    return {
      id: plain.id,
      originalName: plain.originalName,
      documentType: plain.documentType,
      documentLetter: plain.documentLetter,
      fiscalDirection: plain.fiscalDirection || null,
      pointOfSale: plain.pointOfSale,
      documentNumber: plain.documentNumber,
      documentDate: plain.documentDate,
      issuerName: plain.issuerName,
      issuerTaxId: plain.issuerTaxId,
      recipientName: plain.recipientName,
      recipientTaxId: plain.recipientTaxId,
      currency: plain.currency,
      totalAmount: plain.totalAmount !== null && plain.totalAmount !== undefined ? Number(plain.totalAmount) : null,
      status: plain.status,
      paymentStatus: plain.paymentStatus,
    };
  }

  async recalculateDocumentBalance(documentId: number, companyId: number): Promise<DocumentBalanceSummary> {
    const doc = await this.documentModel.findOne({ where: { id: documentId, companyId } });
    if (!doc) {
      throw new NotFoundException(`Documento #${documentId} no encontrado.`);
    }

    const incomingLinks = await this.documentLinkModel.findAll({
      where: { companyId, targetDocumentId: documentId },
      include: [{ model: Document, as: 'sourceDocument', attributes: ['id', 'totalAmount'] }],
    });

    const summary = computeDocumentBalanceSummary({
      documentId: doc.id,
      documentType: doc.documentType,
      totalAmount: doc.totalAmount,
      currentPaymentStatus: doc.paymentStatus,
      links: incomingLinks.map((lnk) => ({
        sourceDocumentId: lnk.sourceDocumentId,
        targetDocumentId: lnk.targetDocumentId,
        linkType: lnk.linkType,
        appliedAmount: lnk.appliedAmount,
        sourceTotalAmount: lnk.sourceDocument?.totalAmount,
      })),
    });

    if (
      summary.isTrackable &&
      doc.paymentStatus !== DocumentPaymentStatus.NOT_APPLICABLE &&
      doc.paymentStatus !== summary.derivedPaymentStatus
    ) {
      const nextPaidAt =
        summary.derivedPaymentStatus === DocumentPaymentStatus.PAID
          ? doc.paidAt || new Date().toISOString().slice(0, 10)
          : null;
      await doc.update({
        paymentStatus: summary.derivedPaymentStatus,
        paidAt: nextPaidAt,
      });
    }

    return summary;
  }

  /**
   * Lista vínculos activos, resumen de saldo y sugerencias inteligentes para un documento.
   */
  async getDocumentLinksAndSuggestions(documentId: number, companyId: number) {
    const scopedCompanyId = this.assertCompanyScope(companyId);
    const doc = await this.loadDocumentOrThrow(documentId, scopedCompanyId);

    const activeLinks = await this.documentLinkModel.findAll({
      where: {
        companyId: scopedCompanyId,
        [Op.or]: [{ sourceDocumentId: doc.id }, { targetDocumentId: doc.id }],
      },
      include: [
        { model: Document, as: 'sourceDocument', attributes: DOC_SUMMARY_ATTRIBUTES },
        { model: Document, as: 'targetDocument', attributes: DOC_SUMMARY_ATTRIBUTES },
      ],
      order: [['createdAt', 'DESC']],
    });

    const balanceSummary = await this.recalculateDocumentBalance(doc.id, scopedCompanyId);
    const sourceImputationSummary = computeSourceImputationSummary({
      documentId: doc.id,
      documentType: doc.documentType,
      totalAmount: doc.totalAmount,
      links: activeLinks.map((lnk) => ({
        sourceDocumentId: lnk.sourceDocumentId,
        targetDocumentId: lnk.targetDocumentId,
        linkType: lnk.linkType,
        appliedAmount: lnk.appliedAmount,
      })),
    });
    const alreadyLinkedIds = new Set<number>([doc.id]);
    const formattedLinks = activeLinks.map((lnk) => {
      const isOutgoing = lnk.sourceDocumentId === doc.id;
      const relatedRaw = isOutgoing ? lnk.targetDocument : lnk.sourceDocument;
      if (relatedRaw?.id) alreadyLinkedIds.add(relatedRaw.id);

      return {
        id: lnk.id,
        sourceDocumentId: lnk.sourceDocumentId,
        targetDocumentId: lnk.targetDocumentId,
        direction: isOutgoing ? ('outgoing' as const) : ('incoming' as const),
        linkType: lnk.linkType,
        linkTypeLabel: DOCUMENT_LINK_TYPE_LABELS[lnk.linkType] || lnk.linkType,
        appliedAmount:
          lnk.appliedAmount !== null && lnk.appliedAmount !== undefined
            ? Number(lnk.appliedAmount)
            : null,
        matchSource: lnk.matchSource,
        confidence: lnk.confidence,
        notes: lnk.notes,
        createdAt: lnk.createdAt,
        relatedDocument: this.serializeRelatedDoc(relatedRaw),
      };
    });

    const candidates = await this.documentModel.findAll({
      where: {
        companyId: scopedCompanyId,
        id: { [Op.notIn]: Array.from(alreadyLinkedIds) },
        status: {
          [Op.in]: [
            DocumentStatus.PENDING_APPROVAL,
            DocumentStatus.VALIDATED,
            DocumentStatus.PROCESSED,
          ],
        },
      },
      attributes: DOC_SUMMARY_ATTRIBUTES,
      include: [{ model: DocumentFormRecord, attributes: ['id', 'documentType', 'formData'] }],
      order: [['createdAt', 'DESC']],
      limit: 120,
    });

    const candidateIds = candidates.map((c) => c.id);
    const candidateIncomingLinks =
      candidateIds.length > 0
        ? await this.documentLinkModel.findAll({
            where: { companyId: scopedCompanyId, targetDocumentId: candidateIds },
            include: [{ model: Document, as: 'sourceDocument', attributes: ['id', 'totalAmount'] }],
          })
        : [];

    const docCandidate = toMatchCandidate(doc);
    const suggestions: any[] = [];

    for (const candidate of candidates) {
      const incomingForCandidate = candidateIncomingLinks.filter(
        (l) => l.targetDocumentId === candidate.id,
      );
      const candidateBalance = computeDocumentBalanceSummary({
        documentId: candidate.id,
        documentType: candidate.documentType,
        totalAmount: candidate.totalAmount,
        currentPaymentStatus: candidate.paymentStatus,
        links: incomingForCandidate.map((l) => ({
          sourceDocumentId: l.sourceDocumentId,
          targetDocumentId: l.targetDocumentId,
          linkType: l.linkType,
          appliedAmount: l.appliedAmount,
          sourceTotalAmount: l.sourceDocument?.totalAmount,
        })),
      });

      const scored = scoreMatchCandidate(
        docCandidate,
        toMatchCandidate(candidate),
        candidateBalance.isTrackable ? candidateBalance.remainingBalance : null,
      );
      if (!scored) continue;

      const { swapDirection } = resolveLinkDirectionAndType(doc.documentType, candidate.documentType);
      suggestions.push({
        targetDocumentId: candidate.id,
        swapDirection,
        linkType: scored.linkType,
        linkTypeLabel: DOCUMENT_LINK_TYPE_LABELS[scored.linkType] || scored.linkType,
        score: scored.score,
        isExactNumberMatch: scored.isExactNumberMatch,
        reasons: scored.reasons,
        suggestedAppliedAmount: scored.suggestedAppliedAmount,
        candidateRemainingBalance: candidateBalance.isTrackable
          ? candidateBalance.remainingBalance
          : null,
        relatedDocument: this.serializeRelatedDoc(candidate),
      });
    }

    suggestions.sort((a, b) => b.score - a.score);

    return {
      documentId: doc.id,
      balanceSummary,
      sourceImputationSummary,
      links: formattedLinks,
      suggestions: suggestions.slice(0, 12),
    };
  }

  /**
   * Enriquece un listado paginado de documentos con conteo de vínculos,
   * resumen de saldo pendiente, saldo disponible por imputar y las conciliaciones en las que participa.
   */
  async enrichDocumentsWithBalances(companyId: number, docs: Document[]) {
    if (!docs || docs.length === 0) return [];
    const docIds = docs.map((d) => d.id);
    const [links, conciliationsByDocId] = await Promise.all([
      this.documentLinkModel.findAll({
        where: {
          companyId,
          [Op.or]: [{ sourceDocumentId: docIds }, { targetDocumentId: docIds }],
        },
        include: [
          { model: Document, as: 'sourceDocument', attributes: COMPACT_LINK_DOC_ATTRIBUTES },
          { model: Document, as: 'targetDocument', attributes: COMPACT_LINK_DOC_ATTRIBUTES },
        ],
      }),
      this.conciliationEvaluation
        ? this.conciliationEvaluation.evaluateMemberships(companyId).catch(() => null)
        : Promise.resolve(null),
    ]);

    const linksByDocId = new Map<number, any[]>();
    for (const lnk of links) {
      const plain = typeof (lnk as any).toJSON === 'function' ? (lnk as any).toJSON() : lnk;
      const srcList = linksByDocId.get(plain.sourceDocumentId) || [];
      srcList.push(plain);
      linksByDocId.set(plain.sourceDocumentId, srcList);

      if (plain.targetDocumentId !== plain.sourceDocumentId) {
        const tgtList = linksByDocId.get(plain.targetDocumentId) || [];
        tgtList.push(plain);
        linksByDocId.set(plain.targetDocumentId, tgtList);
      }
    }

    return docs.map((doc) => {
      const plainDoc = typeof (doc as any).toJSON === 'function' ? (doc as any).toJSON() : { ...doc };
      const docLinks = linksByDocId.get(doc.id) || [];
      const linkInputs = docLinks.map((l) => ({
        sourceDocumentId: l.sourceDocumentId,
        targetDocumentId: l.targetDocumentId,
        linkType: l.linkType,
        appliedAmount: l.appliedAmount,
        sourceTotalAmount: l.sourceDocument?.totalAmount,
      }));

      return {
        ...plainDoc,
        linkedCount: docLinks.length,
        linkedSummary: buildLinkedSummariesForDocument(doc.id, docLinks),
        conciliations: conciliationsByDocId?.get(doc.id) ?? [],
        balanceSummary: computeDocumentBalanceSummary({
          documentId: doc.id,
          documentType: doc.documentType,
          totalAmount: doc.totalAmount,
          currentPaymentStatus: doc.paymentStatus,
          links: linkInputs,
        }),
        imputationSummary: computeSourceImputationSummary({
          documentId: doc.id,
          documentType: doc.documentType,
          totalAmount: doc.totalAmount,
          links: linkInputs,
        }),
      };
    });
  }

  /**
   * Crea un vínculo documental validando coherencia, duplicados y recalculando saldo.
   */
  async createLink(
    documentId: number,
    companyId: number,
    actorUserId: number,
    dto: CreateDocumentLinkDto,
  ) {
    const scopedCompanyId = this.assertCompanyScope(companyId);
    if (Number(documentId) === Number(dto.targetDocumentId)) {
      throw new BadRequestException('No se puede vincular un comprobante consigo mismo.');
    }

    const [docA, docB] = await Promise.all([
      this.loadDocumentOrThrow(documentId, scopedCompanyId),
      this.loadDocumentOrThrow(dto.targetDocumentId, scopedCompanyId),
    ]);

    const resolved = resolveLinkDirectionAndType(docA.documentType, docB.documentType);
    const shouldSwap =
      dto.swapDirection !== undefined ? dto.swapDirection : dto.linkType ? false : resolved.swapDirection;

    const sourceDoc = shouldSwap ? docB : docA;
    const targetDoc = shouldSwap ? docA : docB;
    const finalLinkType = dto.linkType || resolved.linkType;

    const existing = await this.documentLinkModel.findOne({
      where: {
        companyId: scopedCompanyId,
        sourceDocumentId: sourceDoc.id,
        targetDocumentId: targetDoc.id,
        linkType: finalLinkType,
      },
    });
    if (existing) {
      throw new BadRequestException('Ya existe ese vínculo entre ambos comprobantes.');
    }

    const warnings: string[] = [];
    const compat = evaluateCounterpartyCompatibility(
      toMatchCandidate(sourceDoc),
      toMatchCandidate(targetDoc),
    );
    if (!compat.compatible) {
      warnings.push(
        'Los comprobantes no coinciden automáticamente por cliente ni CUIT. Se vinculó por confirmación manual.',
      );
    }

    if (sourceDoc.currency && targetDoc.currency && sourceDoc.currency !== targetDoc.currency) {
      warnings.push(
        `Diferencia de moneda detectada (${sourceDoc.currency} vs ${targetDoc.currency}). Verifica el importe imputado.`,
      );
    }

    const targetBalanceBefore = await this.recalculateDocumentBalance(targetDoc.id, scopedCompanyId);
    let finalAppliedAmount: number | null =
      dto.appliedAmount !== undefined && dto.appliedAmount !== null ? Number(dto.appliedAmount) : null;

    const isMonetaryLink =
      finalLinkType === DocumentLinkType.PAYMENT_IMPUTATION ||
      finalLinkType === DocumentLinkType.CREDIT_NOTE_ADJUSTMENT ||
      finalLinkType === DocumentLinkType.DEBIT_NOTE_ADJUSTMENT;

    if (isMonetaryLink && finalAppliedAmount === null) {
      const srcTotal = toNumericAmount(sourceDoc.totalAmount);
      if (srcTotal > 0 && targetBalanceBefore.remainingBalance > 0) {
        finalAppliedAmount = Math.min(srcTotal, targetBalanceBefore.remainingBalance);
      } else if (srcTotal > 0) {
        finalAppliedAmount = srcTotal;
      }
    }

    if (
      (finalLinkType === DocumentLinkType.PAYMENT_IMPUTATION ||
        finalLinkType === DocumentLinkType.CREDIT_NOTE_ADJUSTMENT) &&
      finalAppliedAmount !== null &&
      targetBalanceBefore.isTrackable &&
      finalAppliedAmount > targetBalanceBefore.remainingBalance + BALANCE_TOLERANCE_AMOUNT
    ) {
      warnings.push(
        `El monto imputado ($${finalAppliedAmount.toLocaleString('es-AR')}) supera el saldo pendiente ($${targetBalanceBefore.remainingBalance.toLocaleString('es-AR')}). Se registró igualmente.`,
      );
    }

    const created = await this.documentLinkModel.create({
      companyId: scopedCompanyId,
      sourceDocumentId: sourceDoc.id,
      targetDocumentId: targetDoc.id,
      linkType: finalLinkType,
      appliedAmount: finalAppliedAmount,
      matchSource: dto.matchSource || DocumentLinkMatchSource.MANUAL,
      notes: dto.notes?.trim() || null,
      createdByUserId: actorUserId,
    });

    const targetBalanceSummary = await this.recalculateDocumentBalance(targetDoc.id, scopedCompanyId);

    const isAiMatch = created.matchSource === DocumentLinkMatchSource.AUTO_EXACT;
    await this.auditService.log({
      action: AuditAction.LINK,
      actorType: isAiMatch ? AuditActorType.AI : AuditActorType.USER,
      entity: 'DocumentLink',
      entityId: created.id,
      companyId: scopedCompanyId,
      userId: actorUserId || undefined,
      description: `${isAiMatch ? 'Asociación automática' : 'Asociación'} '${DOCUMENT_LINK_TYPE_LABELS[finalLinkType] ?? finalLinkType}' entre '${sourceDoc.originalName}' (#${sourceDoc.id}) y '${targetDoc.originalName}' (#${targetDoc.id})`,
      payload: {
        sourceDocumentId: sourceDoc.id,
        targetDocumentId: targetDoc.id,
        linkType: finalLinkType,
        matchSource: created.matchSource,
        appliedAmount: finalAppliedAmount,
        warnings,
      },
    });

    return {
      message: 'Comprobantes vinculados correctamente',
      link: created,
      warnings,
      targetBalanceSummary,
    };
  }

  async createBatchLinks(companyId: number, actorUserId: number, dto: BatchDocumentLinksDto) {
    const scopedCompanyId = this.assertCompanyScope(companyId);
    const createdLinks: DocumentLink[] = [];
    const warnings: string[] = [];
    const skipped: Array<{ sourceDocumentId: number; targetDocumentId: number; reason: string }> = [];

    for (const item of dto.links || []) {
      try {
        const res = await this.createLink(item.sourceDocumentId, scopedCompanyId, actorUserId, {
          targetDocumentId: item.targetDocumentId,
          linkType: item.linkType,
          appliedAmount: item.appliedAmount,
          notes: item.notes,
          matchSource: DocumentLinkMatchSource.MANUAL,
        });
        createdLinks.push(res.link);
        warnings.push(...res.warnings);
      } catch (err: any) {
        skipped.push({
          sourceDocumentId: item.sourceDocumentId,
          targetDocumentId: item.targetDocumentId,
          reason: err?.message || 'No se pudo vincular el par de comprobantes',
        });
      }
    }

    return {
      createdCount: createdLinks.length,
      links: createdLinks,
      warnings: Array.from(new Set(warnings)),
      skipped,
    };
  }

  async updateLink(
    documentId: number,
    linkId: number,
    companyId: number,
    actorUserId: number,
    dto: UpdateDocumentLinkDto,
  ) {
    const scopedCompanyId = this.assertCompanyScope(companyId);
    const link = await this.documentLinkModel.findOne({
      where: {
        id: linkId,
        companyId: scopedCompanyId,
        [Op.or]: [{ sourceDocumentId: documentId }, { targetDocumentId: documentId }],
      },
    });
    if (!link) {
      throw new NotFoundException(`Vínculo #${linkId} no encontrado.`);
    }

    await link.update({
      appliedAmount: dto.appliedAmount !== undefined ? dto.appliedAmount : link.appliedAmount,
      linkType: dto.linkType !== undefined ? dto.linkType : link.linkType,
      notes: dto.notes !== undefined ? dto.notes?.trim() || null : link.notes,
    });

    const targetBalanceSummary = await this.recalculateDocumentBalance(
      link.targetDocumentId,
      scopedCompanyId,
    );

    await this.auditService.log({
      action: AuditAction.UPDATE,
      entity: 'DocumentLink',
      entityId: link.id,
      companyId: scopedCompanyId,
      userId: actorUserId,
      description: `Vínculo #${link.id} actualizado (monto imputado: ${link.appliedAmount ?? 'N/A'})`,
    });

    return {
      message: 'Vínculo actualizado correctamente',
      link,
      targetBalanceSummary,
    };
  }

  async removeLink(documentId: number, linkId: number, companyId: number, actorUserId: number) {
    const scopedCompanyId = this.assertCompanyScope(companyId);
    const link = await this.documentLinkModel.findOne({
      where: {
        id: linkId,
        companyId: scopedCompanyId,
        [Op.or]: [{ sourceDocumentId: documentId }, { targetDocumentId: documentId }],
      },
    });
    if (!link) {
      throw new NotFoundException(`Vínculo #${linkId} no encontrado.`);
    }

    const targetId = link.targetDocumentId;
    await link.destroy();
    const targetBalanceSummary = await this.recalculateDocumentBalance(targetId, scopedCompanyId);

    await this.auditService.log({
      action: AuditAction.UNLINK,
      entity: 'DocumentLink',
      entityId: linkId,
      companyId: scopedCompanyId,
      userId: actorUserId,
      payload: {
        sourceDocumentId: link.sourceDocumentId,
        targetDocumentId: link.targetDocumentId,
        linkType: link.linkType,
        matchSource: link.matchSource,
      },
      description: `Asociación #${linkId} quitada del documento #${documentId}`,
    });

    return {
      message: 'Vínculo eliminado correctamente',
      targetBalanceSummary,
    };
  }

  /**
   * Ejecuta conciliación automática estrictamente determinística (Cero errores silenciosos):
   * solo crea vínculos AUTO_EXACT cuando hay número exacto único, mismo circuito cliente/CUIT,
   * moneda compatible y sin sobre-imputación.
   */
  async runAutoExactMatchingForDocument(
    documentId: number,
    companyId: number,
    actorUserId?: number,
  ) {
    const scopedCompanyId = this.assertCompanyScope(companyId);
    const doc = await this.loadDocumentOrThrow(documentId, scopedCompanyId);
    const { suggestions } = await this.getDocumentLinksAndSuggestions(doc.id, scopedCompanyId);

    const created: DocumentLink[] = [];
    for (const item of selectUnambiguousExactSuggestions(suggestions, doc.currency)) {
      try {
        const res = await this.createLink(doc.id, scopedCompanyId, actorUserId || 0, {
          targetDocumentId: item.targetDocumentId,
          linkType: item.linkType,
          appliedAmount: item.suggestedAppliedAmount,
          matchSource: DocumentLinkMatchSource.AUTO_EXACT,
          swapDirection: item.swapDirection,
        });
        await res.link.update({ confidence: item.score });
        created.push(res.link);
      } catch {
        // Ignorar duplicados o conflictos no determinísticos
      }
    }

    created.push(...(await this.createFreightLinks(doc.id, scopedCompanyId, actorUserId)));

    return {
      autoMatchedCount: created.length,
      autoMatchedLinks: created,
    };
  }

  /**
   * Factura de transporte: solo se vincula sola si el proveedor es transportista y cita un
   * remito/factura único de la empresa (ver FreightLinkPlannerService). Si ya existe cualquier
   * vínculo entre ambos comprobantes, se respeta y no se duplica.
   */
  private async createFreightLinks(
    documentId: number,
    companyId: number,
    actorUserId?: number,
  ): Promise<DocumentLink[]> {
    if (!this.freightLinkPlanner) return [];
    const plan = await this.freightLinkPlanner.planForDocument(documentId, companyId).catch(() => []);

    const created: DocumentLink[] = [];
    for (const match of plan) {
      const pair = [match.freightInvoiceId, match.targetDocumentId];
      const alreadyLinked = await this.documentLinkModel.findOne({
        where: { companyId, sourceDocumentId: { [Op.in]: pair }, targetDocumentId: { [Op.in]: pair } },
        attributes: ['id'],
      });
      if (alreadyLinked) continue;

      try {
        const res = await this.createLink(match.freightInvoiceId, companyId, actorUserId || 0, {
          targetDocumentId: match.targetDocumentId,
          linkType: DocumentLinkType.FREIGHT_TRANSPORT,
          matchSource: DocumentLinkMatchSource.AUTO_EXACT,
          swapDirection: false,
          notes: `Factura de transporte que referencia el comprobante ${match.reference}`,
        });
        await res.link.update({ confidence: match.matchKind === 'exact' ? 100 : 90 });
        created.push(res.link);
      } catch {
        // Conflictos no determinísticos: queda para asociación manual
      }
    }
    return created;
  }

  async cleanupLinksForDeletedDocument(documentId: number, companyId: number) {
    const scopedCompanyId = this.assertCompanyScope(companyId);
    const links = await this.documentLinkModel.findAll({
      where: {
        companyId: scopedCompanyId,
        [Op.or]: [{ sourceDocumentId: documentId }, { targetDocumentId: documentId }],
      },
    });
    if (links.length === 0) return;

    const affectedTargetIds = new Set<number>();
    for (const link of links) {
      if (link.targetDocumentId !== documentId) {
        affectedTargetIds.add(link.targetDocumentId);
      }
      await link.destroy();
    }

    for (const targetId of affectedTargetIds) {
      await this.recalculateDocumentBalance(targetId, scopedCompanyId).catch(() => null);
    }
  }
}
