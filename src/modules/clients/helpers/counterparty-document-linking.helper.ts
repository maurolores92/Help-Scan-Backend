import { DocumentFiscalDirection } from '../../documents/document.model';
import { isPurchaseOrderDocument } from '../../documents/helpers/document-direction.helper';
import { normalizeTaxIdDigits } from '../../documents/helpers/document-fiscal-checks.helper';
import { normalizeClientNameKey } from './client-document-matching.helper';

export interface LinkableCounterparty {
  name: string;
  tradeName?: string | null;
  email?: string | null;
  normalizedTaxId?: string | null;
  isCustomer: boolean;
  isSupplier: boolean;
}

export interface LinkableDocument {
  id: number;
  documentType?: string | null;
  fiscalDirection?: DocumentFiscalDirection | string | null;
  clientId?: number | null;
  supplierId?: number | null;
  issuerName?: string | null;
  issuerTaxId?: string | null;
  recipientName?: string | null;
  recipientTaxId?: string | null;
  recipientEmail?: string | null;
  rawText?: string | null;
}

export interface DocumentLinkSelection {
  customerDocumentIds: number[];
  supplierDocumentIds: number[];
}

/** Ventas (emitidos) y OC recibidas: la contraparte es un cliente. */
export const isCustomerSideDocument = (doc: LinkableDocument): boolean => {
  const isPurchaseOrder = isPurchaseOrderDocument(doc.documentType);

  return (
    (doc.fiscalDirection === DocumentFiscalDirection.EMITTED &&
      !isPurchaseOrder) ||
    (doc.fiscalDirection === DocumentFiscalDirection.RECEIVED &&
      isPurchaseOrder)
  );
};

/** Compras (recibidos) y OC emitidas: la contraparte es un proveedor. */
export const isSupplierSideDocument = (doc: LinkableDocument): boolean => {
  const isPurchaseOrder = isPurchaseOrderDocument(doc.documentType);

  return (
    (doc.fiscalDirection === DocumentFiscalDirection.RECEIVED &&
      !isPurchaseOrder) ||
    (doc.fiscalDirection === DocumentFiscalDirection.EMITTED && isPurchaseOrder)
  );
};

const CUIT_IN_TEXT_PATTERN = /\b\d{2}[-\s]?\d{8}[-\s]?\d\b/g;

const counterpartyNameKeys = (counterparty: LinkableCounterparty): string[] =>
  [counterparty.name, counterparty.tradeName]
    .map((value) => normalizeClientNameKey(value))
    .filter((key) => key.length > 0);

/** Cliente: CUIT del receptor/emisor o del texto, email o nombre del receptor. */
const matchesAsCustomer = (
  counterparty: LinkableCounterparty,
  doc: LinkableDocument,
): boolean => {
  const target = counterparty.normalizedTaxId;
  if (target) {
    if (normalizeTaxIdDigits(doc.recipientTaxId) === target) return true;
    if (normalizeTaxIdDigits(doc.issuerTaxId) === target) return true;
    const textCuits = doc.rawText?.match(CUIT_IN_TEXT_PATTERN) || [];
    if (textCuits.some((m) => normalizeTaxIdDigits(m) === target)) return true;
  }

  const email = counterparty.email?.trim().toLowerCase();
  if (email && doc.recipientEmail?.trim().toLowerCase() === email) return true;

  const docNameKey = normalizeClientNameKey(doc.recipientName);

  return (
    Boolean(docNameKey) &&
    counterpartyNameKeys(counterparty).includes(docNameKey)
  );
};

/**
 * Proveedor: solo la contraparte del comprobante (emisor de un recibido, destinatario de una OC emitida).
 * No usa el texto completo porque incluye también el CUIT de la propia empresa.
 */
const matchesAsSupplier = (
  counterparty: LinkableCounterparty,
  doc: LinkableDocument,
): boolean => {
  const isPurchaseOrder = isPurchaseOrderDocument(doc.documentType);
  const partyTaxId = isPurchaseOrder ? doc.recipientTaxId : doc.issuerTaxId;
  const partyName = isPurchaseOrder ? doc.recipientName : doc.issuerName;

  if (
    counterparty.normalizedTaxId &&
    normalizeTaxIdDigits(partyTaxId) === counterparty.normalizedTaxId
  ) {
    return true;
  }
  const docNameKey = normalizeClientNameKey(partyName);

  return (
    Boolean(docNameKey) &&
    counterpartyNameKeys(counterparty).includes(docNameKey)
  );
};

/**
 * Selecciona qué documentos sin contraparte asignada deben vincularse a esta contraparte,
 * respetando la Operación: ventas → como cliente; compras → como proveedor.
 * Los documentos sin determinar no se vinculan.
 */
export const selectDocumentsToLink = (
  counterparty: LinkableCounterparty,
  documents: LinkableDocument[],
): DocumentLinkSelection => {
  const selection: DocumentLinkSelection = {
    customerDocumentIds: [],
    supplierDocumentIds: [],
  };

  for (const doc of documents) {
    if (
      counterparty.isCustomer &&
      !doc.clientId &&
      isCustomerSideDocument(doc) &&
      matchesAsCustomer(counterparty, doc)
    ) {
      selection.customerDocumentIds.push(doc.id);
    }
    if (
      counterparty.isSupplier &&
      !doc.supplierId &&
      isSupplierSideDocument(doc) &&
      matchesAsSupplier(counterparty, doc)
    ) {
      selection.supplierDocumentIds.push(doc.id);
    }
  }

  return selection;
};
