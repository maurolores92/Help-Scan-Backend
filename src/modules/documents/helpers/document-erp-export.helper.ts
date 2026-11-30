import { DocumentFiscalDirection, DocumentStatus } from '../document.model';

/**
 * Tipos de comprobante que pueden precargarse en un ERP (siempre recibidos de proveedores/terceros).
 */
export enum ErpExportDocumentKind {
  SUPPLIER_INVOICE = 'SUPPLIER_INVOICE',
  SUPPLIER_CREDIT_NOTE = 'SUPPLIER_CREDIT_NOTE',
  SUPPLIER_DEBIT_NOTE = 'SUPPLIER_DEBIT_NOTE',
  EXPENSE_TICKET = 'EXPENSE_TICKET',
  WITHHOLDING_CERTIFICATE = 'WITHHOLDING_CERTIFICATE',
  SUPPLIER_DELIVERY_NOTE = 'SUPPLIER_DELIVERY_NOTE',
}

export interface ErpExportCandidate {
  documentType?: string | null;
  status: DocumentStatus | string;
  validatedByUserId?: number | null;
  fiscalDirection?: DocumentFiscalDirection | string | null;
  erpExportedAt?: Date | string | null;
}

export type ErpExportIneligibilityReason =
  'UNSUPPORTED_TYPE' | 'NOT_VALIDATED' | 'NOT_RECEIVED' | 'ALREADY_EXPORTED';

export const ErpExportIneligibilityMessage: Record<
  ErpExportIneligibilityReason,
  string
> = {
  UNSUPPORTED_TYPE: 'Este tipo de comprobante no se puede precargar en el ERP',
  NOT_VALIDATED:
    'El comprobante debe estar validado por un usuario antes de enviarlo al ERP',
  NOT_RECEIVED:
    'Solo se pueden precargar comprobantes recibidos de proveedores o terceros',
  ALREADY_EXPORTED: 'El comprobante ya fue precargado en el ERP',
};

/**
 * Resuelve la categoría de precarga a partir del `documentType` (código del formulario).
 * Devuelve `null` si el tipo no se precarga en el ERP.
 */
export const resolveErpExportKind = (
  documentType?: string | null,
): ErpExportDocumentKind | null => {
  const normalized = (documentType || '').toLowerCase().trim();
  if (!normalized) return null;
  if (normalized.startsWith('nota_cred'))
    return ErpExportDocumentKind.SUPPLIER_CREDIT_NOTE;
  if (normalized.startsWith('nota_deb'))
    return ErpExportDocumentKind.SUPPLIER_DEBIT_NOTE;
  if (normalized.startsWith('factura'))
    return ErpExportDocumentKind.SUPPLIER_INVOICE;
  if (normalized.startsWith('ticket') || normalized.startsWith('tique'))
    return ErpExportDocumentKind.EXPENSE_TICKET;
  if (normalized.startsWith('certificado_retencion'))
    return ErpExportDocumentKind.WITHHOLDING_CERTIFICATE;
  if (normalized === 'remito')
    return ErpExportDocumentKind.SUPPLIER_DELIVERY_NOTE;

  return null;
};

/** Validación humana: mismo criterio que la columna "Validado" del listado. */
export const isHumanValidated = (doc: ErpExportCandidate): boolean => {
  const status = String(doc.status);

  return (
    status === String(DocumentStatus.VALIDATED) ||
    (Boolean(doc.validatedByUserId) &&
      status !== String(DocumentStatus.REJECTED))
  );
};

/**
 * Determina por qué un comprobante no puede precargarse en el ERP, o `null` si es elegible.
 */
export const getErpExportIneligibilityReason = (
  doc: ErpExportCandidate,
): ErpExportIneligibilityReason | null => {
  if (!resolveErpExportKind(doc.documentType)) return 'UNSUPPORTED_TYPE';
  if (!isHumanValidated(doc)) return 'NOT_VALIDATED';
  if (doc.fiscalDirection !== DocumentFiscalDirection.RECEIVED)
    return 'NOT_RECEIVED';
  if (doc.erpExportedAt) return 'ALREADY_EXPORTED';

  return null;
};
