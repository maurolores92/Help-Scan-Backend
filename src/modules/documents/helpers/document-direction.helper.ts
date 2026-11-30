import { DocumentFiscalDirection } from '../document.model';
import {
  isValidArgentineCuit,
  normalizeTaxIdDigits,
} from './document-fiscal-checks.helper';
import {
  buildCompanyNameKeys,
  matchesCompanyName,
} from './company-name-matching.helper';

export interface CompanyFiscalIdentity {
  id?: number;
  name?: string | null;
  legalName?: string | null;
  tradeName?: string | null;
  taxId?: string | null;
  taxCondition?: string | null;
  phone?: string | null;
  address?: string | null;
  email?: string | null;
}

export interface DocumentPartyInput {
  issuerName?: string | null;
  issuerTaxId?: string | null;
  recipientName?: string | null;
  recipientTaxId?: string | null;
  recipientPhone?: string | null;
  recipientEmail?: string | null;
  deliveryAddress?: string | null;
  extractedData?: Record<string, any> | null;
  rawText?: string | null;
}

/**
 * Dígitos de CUIT/CUIL/DNI de una parte del comprobante aptos para comparar.
 * Un CUIT de 11 dígitos que no pasa el dígito verificador AFIP se considera una lectura
 * errónea del OCR y se descarta (devuelve ''), para que la comparación siga por nombre.
 */
export function usablePartyTaxIdDigits(taxId?: string | null): string {
  const digits = normalizeTaxIdDigits(taxId);
  if (digits.length === 11 && !isValidArgentineCuit(digits)) return '';

  return digits;
}

function normalizePhoneTail(phone?: string | null): string {
  const digits = String(phone || '').replace(/\D+/g, '');
  if (digits.length < 7) return '';
  return digits.length > 8 ? digits.slice(-8) : digits;
}

function normalizeEmailValue(email?: string | null): string {
  const clean = String(email || '')
    .trim()
    .toLowerCase();
  return clean.includes('@') ? clean : '';
}

function tokenizeAddress(address?: string | null): string[] {
  return String(address || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 3);
}

function addressesLookSimilar(a?: string | null, b?: string | null): boolean {
  const tokensA = tokenizeAddress(a);
  const tokensB = new Set(tokenizeAddress(b));
  if (tokensA.length < 2 || tokensB.size < 2) return false;

  let matches = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) matches++;
  }
  return (
    matches >= Math.min(2, tokensA.length) && matches / tokensA.length >= 0.5
  );
}

function pickAttr(
  extractedData: Record<string, any> | null | undefined,
  keys: string[],
): string | null {
  const attrs = extractedData?.attributes;
  if (!attrs || typeof attrs !== 'object') return null;
  for (const k of keys) {
    const val = attrs[k];
    if (val !== undefined && val !== null && String(val).trim()) {
      return String(val).trim();
    }
  }
  return null;
}

/**
 * Determina si una contraparte (nombre / CUIT / contacto) representa a la propia empresa iniciada.
 */
export function doesPartyMatchCompany(
  company: CompanyFiscalIdentity | null | undefined,
  party: {
    name?: string | null;
    taxId?: string | null;
    email?: string | null;
    phone?: string | null;
    address?: string | null;
  },
): boolean {
  if (!company) return false;

  const companyDigits = normalizeTaxIdDigits(company.taxId);
  if (companyDigits.length >= 7) {
    if (normalizeTaxIdDigits(party.taxId) === companyDigits) return true;
    // Un CUIT válido y distinto descarta a la empresa; uno ilegible (OCR) sigue por nombre.
    if (usablePartyTaxIdDigits(party.taxId).length >= 7) return false;
  }

  const companyNameKeys = buildCompanyNameKeys(company);
  if (matchesCompanyName(party.name, companyNameKeys)) {
    return true;
  }

  const compEmail = normalizeEmailValue(company.email);
  const partyEmail = normalizeEmailValue(party.email);
  if (compEmail && partyEmail && compEmail === partyEmail) {
    return true;
  }

  const compPhone = normalizePhoneTail(company.phone);
  const partyPhone = normalizePhoneTail(party.phone);
  if (compPhone && partyPhone && compPhone === partyPhone) {
    return true;
  }

  if (addressesLookSimilar(company.address, party.address)) {
    return true;
  }

  return false;
}

/**
 * Clasifica automáticamente un comprobante como emitido por la empresa (`EMITTED`),
 * recibido de un tercero (`RECEIVED`) o sin determinar (`UNKNOWN`).
 */
export function classifyDocumentFiscalDirection(
  company: CompanyFiscalIdentity | null | undefined,
  doc: DocumentPartyInput,
): DocumentFiscalDirection {
  if (!company) return DocumentFiscalDirection.UNKNOWN;

  const companyDigits = normalizeTaxIdDigits(company.taxId);
  const issuerRawTaxId =
    doc.issuerTaxId ||
    pickAttr(doc.extractedData, ['cuit_emisor', 'issuer_tax_id']);
  const recipientRawTaxId =
    doc.recipientTaxId ||
    pickAttr(doc.extractedData, [
      'cuit_cliente',
      'cuit_receptor',
      'recipient_tax_id',
    ]);
  // Dígitos "usables": descartan CUIT con dígito verificador inválido (lectura errónea del OCR)
  const issuerDigits = usablePartyTaxIdDigits(issuerRawTaxId);
  const recipientDigits = usablePartyTaxIdDigits(recipientRawTaxId);

  // 1. Nivel más confiable: comparación estricta por CUIT/CUIL/DNI
  if (companyDigits.length >= 7) {
    const issuerMatchTax =
      normalizeTaxIdDigits(issuerRawTaxId) === companyDigits;
    const recipientMatchTax =
      normalizeTaxIdDigits(recipientRawTaxId) === companyDigits;

    if (issuerMatchTax && !recipientMatchTax) {
      return DocumentFiscalDirection.EMITTED;
    }
    if (recipientMatchTax && !issuerMatchTax) {
      return DocumentFiscalDirection.RECEIVED;
    }
    // Si ambos CUIT existen y ninguno coincide con la empresa, no forzar falso positivo por texto
    if (
      issuerDigits.length >= 7 &&
      recipientDigits.length >= 7 &&
      !issuerMatchTax &&
      !recipientMatchTax
    ) {
      return DocumentFiscalDirection.UNKNOWN;
    }
  }

  // 2. Nivel secundario: Razón Social / Nombre Comercial / Nombre de Fantasía
  const companyNameKeys = buildCompanyNameKeys(company);
  const issuerName =
    doc.issuerName ||
    pickAttr(doc.extractedData, ['razon_social_emisor', 'emisor', 'proveedor']);
  const recipientName =
    doc.recipientName ||
    pickAttr(doc.extractedData, [
      'cliente',
      'razon_social',
      'razon_social_cliente',
      'receptor',
    ]);

  const issuerMatchName = matchesCompanyName(issuerName, companyNameKeys);
  const recipientMatchName = matchesCompanyName(recipientName, companyNameKeys);

  if (issuerMatchName && !recipientMatchName) {
    return DocumentFiscalDirection.EMITTED;
  }
  if (recipientMatchName && !issuerMatchName) {
    return DocumentFiscalDirection.RECEIVED;
  }

  // 3. Nivel terciario: señales de contacto (teléfono, email, domicilio fiscal)
  const issuerEmail = normalizeEmailValue(
    pickAttr(doc.extractedData, ['email_emisor', 'correo_emisor']),
  );
  const recipientEmail = normalizeEmailValue(
    doc.recipientEmail ||
      pickAttr(doc.extractedData, ['email_cliente', 'correo_cliente']),
  );
  const compEmail = normalizeEmailValue(company.email);

  const issuerPhone = normalizePhoneTail(
    pickAttr(doc.extractedData, ['telefono_emisor', 'tel_emisor']),
  );
  const recipientPhone = normalizePhoneTail(
    doc.recipientPhone ||
      pickAttr(doc.extractedData, ['telefono_cliente', 'telefono']),
  );
  const compPhone = normalizePhoneTail(company.phone);

  const issuerAddress = pickAttr(doc.extractedData, [
    'domicilio_emisor',
    'direccion_emisor',
  ]);
  const recipientAddress =
    doc.deliveryAddress ||
    pickAttr(doc.extractedData, [
      'domicilio_cliente',
      'direccion_cliente',
      'domicilio',
    ]);

  const issuerContactMatch =
    (compEmail && issuerEmail && compEmail === issuerEmail) ||
    (compPhone && issuerPhone && compPhone === issuerPhone) ||
    addressesLookSimilar(company.address, issuerAddress);

  const recipientContactMatch =
    (compEmail && recipientEmail && compEmail === recipientEmail) ||
    (compPhone && recipientPhone && compPhone === recipientPhone) ||
    addressesLookSimilar(company.address, recipientAddress);

  if (issuerContactMatch && !recipientContactMatch) {
    return DocumentFiscalDirection.EMITTED;
  }
  if (recipientContactMatch && !issuerContactMatch) {
    return DocumentFiscalDirection.RECEIVED;
  }

  return DocumentFiscalDirection.UNKNOWN;
}

/**
 * Determina si el tipo de documento corresponde a una Orden de Compra (OC).
 */
export function isPurchaseOrderDocument(documentType?: string | null): boolean {
  const norm = String(documentType || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (!norm) return false;
  return (
    norm === 'orden_compra' ||
    norm === 'orden_de_compra' ||
    norm === 'purchase_order' ||
    norm === 'oc' ||
    norm.includes('orden_compra')
  );
}

/**
 * Resuelve qué contraparte (si corresponde) debe asociarse o crearse en `clients`
 * según el tipo documental y la dirección fiscal (`EMITTED` vs `RECEIVED`):
 * - Documentos generales/ventas (`EMITTED`): destinatario (`recipient*`).
 * - Facturas/comprobantes de compra recibidos (`RECEIVED`, no OC): no crea cliente.
 * - Sin determinar (`UNKNOWN`): no crea cliente hasta que se clasifique.
 * - Orden de Compra recibida de un cliente (`orden_compra` + `RECEIVED`): el emisor de la OC ES el cliente.
 * - Orden de Compra emitida a proveedor (`orden_compra` + `EMITTED`): destinatario es proveedor, no crea cliente.
 */
export function resolveClientPartyForDocument(params: {
  documentType?: string | null;
  fiscalDirection: DocumentFiscalDirection;
  issuerName?: string | null;
  issuerTaxId?: string | null;
  recipientName?: string | null;
  recipientTaxId?: string | null;
  recipientEmail?: string | null;
  recipientPhone?: string | null;
  deliveryAddress?: string | null;
  responsiblePerson?: string | null;
  taxCondition?: string | null;
  paymentTerms?: string | null;
  extractedData?: Record<string, any> | null;
}): {
  shouldLinkClient: boolean;
  targetSide: 'recipient' | 'issuer' | null;
  allowPurchaseOrderClient: boolean;
  party?: {
    recipientName?: string | null;
    recipientTaxId?: string | null;
    recipientEmail?: string | null;
    recipientPhone?: string | null;
    deliveryAddress?: string | null;
    responsiblePerson?: string | null;
    taxCondition?: string | null;
    paymentTerms?: string | null;
    issuerTaxId?: string | null;
  };
} {
  if (isPurchaseOrderDocument(params.documentType)) {
    if (params.fiscalDirection === DocumentFiscalDirection.RECEIVED) {
      const attrs =
        params.extractedData?.attributes &&
        typeof params.extractedData.attributes === 'object'
          ? params.extractedData.attributes
          : {};
      const issuerEmail =
        pickAttr(params.extractedData, ['email_emisor', 'correo_emisor']) ||
        null;
      const issuerPhone =
        pickAttr(params.extractedData, ['telefono_emisor', 'tel_emisor']) ||
        null;
      const issuerAddress =
        pickAttr(params.extractedData, [
          'domicilio_emisor',
          'direccion_emisor',
        ]) ||
        params.deliveryAddress ||
        null;

      return {
        shouldLinkClient: true,
        targetSide: 'issuer',
        allowPurchaseOrderClient: true,
        party: {
          recipientName: params.issuerName,
          recipientTaxId: params.issuerTaxId,
          recipientEmail: issuerEmail || attrs.email_comprador || null,
          recipientPhone: issuerPhone || attrs.telefono_comprador || null,
          deliveryAddress: issuerAddress,
          responsiblePerson: params.responsiblePerson,
          taxCondition: params.taxCondition,
          paymentTerms: params.paymentTerms,
          issuerTaxId: params.recipientTaxId,
        },
      };
    }

    return {
      shouldLinkClient: false,
      targetSide: null,
      allowPurchaseOrderClient: false,
    };
  }

  // Recibidos (compras) no generan cliente. Sin determinar tampoco: el receptor podría ser
  // la propia empresa; el cliente se crea cuando el comprobante queda clasificado como emitido.
  if (params.fiscalDirection !== DocumentFiscalDirection.EMITTED) {
    return {
      shouldLinkClient: false,
      targetSide: null,
      allowPurchaseOrderClient: false,
    };
  }

  return {
    shouldLinkClient: true,
    targetSide: 'recipient',
    allowPurchaseOrderClient: false,
    party: {
      recipientName: params.recipientName,
      recipientTaxId: params.recipientTaxId,
      recipientEmail: params.recipientEmail,
      recipientPhone: params.recipientPhone,
      deliveryAddress: params.deliveryAddress,
      responsiblePerson: params.responsiblePerson,
      taxCondition: params.taxCondition,
      paymentTerms: params.paymentTerms,
      issuerTaxId: params.issuerTaxId,
    },
  };
}
