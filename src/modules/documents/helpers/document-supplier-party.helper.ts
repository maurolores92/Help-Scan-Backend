import { DocumentFiscalDirection } from '../document.model';
import { isPurchaseOrderDocument } from './document-direction.helper';

/** Datos de la contraparte proveedora tal como figuran en el comprobante. */
export interface SupplierParty {
  name: string | null;
  taxId: string | null;
  taxCondition: string | null;
  iibbNumber: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
}

export interface SupplierPartyInput {
  documentType?: string | null;
  fiscalDirection: DocumentFiscalDirection;
  issuerName?: string | null;
  issuerTaxId?: string | null;
  recipientName?: string | null;
  recipientTaxId?: string | null;
  recipientEmail?: string | null;
  recipientPhone?: string | null;
  deliveryAddress?: string | null;
  taxCondition?: string | null;
  extractedData?: Record<string, unknown> | null;
  formData?: Record<string, unknown> | null;
}

const pickText = (...candidates: unknown[]): string | null => {
  for (const value of candidates) {
    if (typeof value !== 'string' && typeof value !== 'number') continue;
    const clean = String(value).trim();
    if (clean) return clean;
  }

  return null;
};

const attrsOf = (input: SupplierPartyInput): Record<string, unknown> => {
  const attrs = input.extractedData?.attributes;

  return attrs && typeof attrs === 'object'
    ? (attrs as Record<string, unknown>)
    : {};
};

/**
 * Resuelve qué contraparte del comprobante es el proveedor de la empresa:
 * - Comprobante recibido (factura, NC/ND, ticket, remito, etc.): el **emisor**.
 * - Orden de Compra emitida por la empresa: el **destinatario** de la OC.
 * - Emitidos (ventas), OC recibidas y comprobantes sin determinar: no hay proveedor.
 */
export const resolveSupplierPartyForDocument = (
  input: SupplierPartyInput,
): SupplierParty | null => {
  const isPurchaseOrder = isPurchaseOrderDocument(input.documentType);
  const attrs = attrsOf(input);
  const form = input.formData || {};

  if (
    input.fiscalDirection === DocumentFiscalDirection.RECEIVED &&
    !isPurchaseOrder
  ) {
    return {
      name: pickText(
        input.issuerName,
        attrs.razon_social_emisor,
        attrs.emisor,
        attrs.proveedor,
      ),
      taxId: pickText(input.issuerTaxId, attrs.cuit_emisor),
      taxCondition: pickText(
        form.issuerTaxCondition,
        attrs.condicion_iva_emisor,
      ),
      iibbNumber: pickText(
        form.issuerIibb,
        attrs.ingresos_brutos_emisor,
        attrs.iibb_emisor,
      ),
      email: pickText(attrs.email_emisor, attrs.correo_emisor),
      phone: pickText(attrs.telefono_emisor, attrs.tel_emisor),
      address: pickText(attrs.domicilio_emisor, attrs.direccion_emisor),
    };
  }

  if (
    input.fiscalDirection === DocumentFiscalDirection.EMITTED &&
    isPurchaseOrder
  ) {
    return {
      name: pickText(input.recipientName),
      taxId: pickText(input.recipientTaxId),
      taxCondition: pickText(input.taxCondition),
      iibbNumber: null,
      email: pickText(input.recipientEmail),
      phone: pickText(input.recipientPhone),
      address: pickText(input.deliveryAddress),
    };
  }

  return null;
};
