import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { Document, DocumentStatus } from '../document.model';
import { DocumentFormRecord } from '../models/document-form-record.model';
import { Client } from '../../clients/client.model';
import { normalizeDocumentTypeBucket } from '../../clients/helpers/client-document-matching.helper';
import { MatchableDocumentCandidate } from '../helpers/document-matching.helper';
import { toMatchCandidate } from '../helpers/document-match-candidate.mapper';
import {
  FREIGHT_TARGET_BUCKETS,
  FreightLinkMatch,
  findFreightLinkMatches,
} from '../helpers/freight-invoice-matching.helper';

const FREIGHT_DOC_ATTRIBUTES = [
  'id',
  'documentType',
  'pointOfSale',
  'documentNumber',
  'referenceNumber',
  'purchaseOrderNumber',
  'clientId',
  'supplierId',
  'items',
  'extractedData',
];

const EXCLUDED_STATUSES = [DocumentStatus.REJECTED, DocumentStatus.ERROR];

const belongsToCarrier = (doc: MatchableDocumentCandidate, carrierIds: Set<number>) =>
  carrierIds.has(Number(doc.supplierId)) || carrierIds.has(Number(doc.clientId));

/**
 * Decide qué vínculos de flete corresponde crear para un documento recién procesado/validado:
 * - si es una factura de un transportista, busca los remitos/facturas que referencia;
 * - si es un remito/factura común, busca facturas de transportistas que lo citen.
 * Solo planifica: la creación (con auditoría) la hace DocumentLinksService.
 */
@Injectable()
export class FreightLinkPlannerService {
  constructor(
    @InjectModel(Document) private readonly documentModel: typeof Document,
    @InjectModel(Client) private readonly clientModel: typeof Client,
  ) {}

  async planForDocument(documentId: number, companyId: number): Promise<FreightLinkMatch[]> {
    const carrierIds = await this.loadCarrierIds(companyId);
    if (carrierIds.size === 0) return [];

    const doc = await this.documentModel.findOne({
      where: { id: documentId, companyId },
      attributes: FREIGHT_DOC_ATTRIBUTES,
      include: [{ model: DocumentFormRecord, attributes: ['formData'] }],
    });
    if (!doc) return [];

    const current = toMatchCandidate(doc);
    const bucket = normalizeDocumentTypeBucket(current.documentType);
    if (!FREIGHT_TARGET_BUCKETS.has(bucket)) return [];

    const targets = await this.loadNonCarrierTargets(companyId, carrierIds);
    if (belongsToCarrier(current, carrierIds)) {
      return findFreightLinkMatches(current, targets);
    }

    const freightInvoices = await this.loadCarrierInvoices(companyId, carrierIds);
    return freightInvoices
      .flatMap((invoice) => findFreightLinkMatches(invoice, targets))
      .filter((match) => match.targetDocumentId === current.id);
  }

  private async loadCarrierIds(companyId: number): Promise<Set<number>> {
    const carriers = await this.clientModel.findAll({
      where: { companyId, isCarrier: true },
      attributes: ['id'],
      raw: true,
    });
    return new Set(carriers.map((c: any) => Number(c.id)));
  }

  private async loadNonCarrierTargets(
    companyId: number,
    carrierIds: Set<number>,
  ): Promise<MatchableDocumentCandidate[]> {
    const rows = await this.documentModel.findAll({
      where: {
        companyId,
        documentNumber: { [Op.ne]: null },
        status: { [Op.notIn]: EXCLUDED_STATUSES },
      },
      attributes: ['id', 'documentType', 'pointOfSale', 'documentNumber', 'clientId', 'supplierId'],
      raw: true,
    });
    return rows
      .map(toMatchCandidate)
      .filter((doc) => !belongsToCarrier(doc, carrierIds))
      .filter((doc) => FREIGHT_TARGET_BUCKETS.has(normalizeDocumentTypeBucket(doc.documentType)));
  }

  private async loadCarrierInvoices(
    companyId: number,
    carrierIds: Set<number>,
  ): Promise<MatchableDocumentCandidate[]> {
    const ids = Array.from(carrierIds);
    const rows = await this.documentModel.findAll({
      where: {
        companyId,
        status: { [Op.notIn]: EXCLUDED_STATUSES },
        [Op.or]: [{ supplierId: { [Op.in]: ids } }, { clientId: { [Op.in]: ids } }],
      },
      attributes: FREIGHT_DOC_ATTRIBUTES,
      include: [{ model: DocumentFormRecord, attributes: ['formData'] }],
    });
    return rows
      .map(toMatchCandidate)
      .filter((doc) => normalizeDocumentTypeBucket(doc.documentType) === 'factura');
  }
}
