import { MatchableDocumentCandidate } from './document-matching.helper';

/**
 * Convierte un Document (instancia Sequelize o plano) al contrato liviano que usan
 * los algoritmos de matching de comprobantes.
 */
export const toMatchCandidate = (doc: any): MatchableDocumentCandidate => {
  const plain = typeof doc?.toJSON === 'function' ? doc.toJSON() : doc;
  return {
    id: plain.id,
    documentType: plain.documentType,
    documentLetter: plain.documentLetter,
    fiscalDirection: plain.fiscalDirection || null,
    pointOfSale: plain.pointOfSale,
    documentNumber: plain.documentNumber,
    referenceNumber: plain.referenceNumber,
    purchaseOrderNumber: plain.purchaseOrderNumber,
    documentDate: plain.documentDate,
    issuerTaxId: plain.issuerTaxId,
    issuerName: plain.issuerName,
    recipientTaxId: plain.recipientTaxId,
    recipientName: plain.recipientName,
    clientId: plain.clientId,
    supplierId: plain.supplierId ?? null,
    currency: plain.currency,
    totalAmount: plain.totalAmount,
    paymentStatus: plain.paymentStatus,
    status: plain.status,
    items: Array.isArray(plain.items)
      ? plain.items
      : Array.isArray(plain.extractedData?.items)
        ? plain.extractedData.items
        : null,
    formData: plain.formRecord?.formData || null,
    extractedAttributes: plain.extractedData?.attributes || null,
  };
};
