import { normalizeDocumentTypeBucket } from '../../clients/helpers/client-document-matching.helper';

/** Columnas clásicas del legajo (OC, Remito, Factura); el resto de comprobantes va a "Extras". */
export type ConciliationLegRole = 'orden_compra' | 'remito' | 'factura';

/** Legajo de conciliación: documentos núcleo (cumplen requisitos), extras y fecha de cierre. */
export interface CompleteConciliationGroup {
  circuitKey: string;
  coreDocumentIds: number[];
  extraDocumentIds: number[];
  allDocumentIds: number[];
  conciliationDate: string | null;
}

/**
 * Mapea un tipo de documento a su columna clásica del legajo (OC, Remito o Factura; el ticket
 * fiscal cuenta como factura). Devuelve `null` para recibos, retenciones, NC, etc.
 */
export const resolveConciliationLegRole = (documentType?: string | null): ConciliationLegRole | null => {
  const bucket = normalizeDocumentTypeBucket(documentType);
  if (bucket === 'orden_compra') return 'orden_compra';
  if (bucket === 'remito') return 'remito';
  if (bucket === 'factura' || bucket === 'ticket_fiscal') return 'factura';
  return null;
};
