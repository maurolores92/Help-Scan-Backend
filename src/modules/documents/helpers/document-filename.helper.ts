import { normalizeDocumentTypeBucket } from '../../clients/helpers/client-document-matching.helper';
import {
  CompanyFiscalIdentity,
  doesPartyMatchCompany,
} from './document-direction.helper';

export interface AdministrativeFilenameDocumentInput {
  id?: number | null;
  originalName?: string | null;
  documentType?: string | null;
  documentLetter?: string | null;
  fiscalDirection?: string | null;
  pointOfSale?: string | null;
  documentNumber?: string | null;
  documentDate?: string | null;
  createdAt?: string | Date | null;
  issuerName?: string | null;
  issuerTaxId?: string | null;
  recipientName?: string | null;
  recipientTaxId?: string | null;
  company?: CompanyFiscalIdentity | null;
  client?: { name?: string | null; tradeName?: string | null } | null;
  supplier?: { name?: string | null; tradeName?: string | null } | null;
}

const BUNDLE_BUCKET_ORDER: Record<string, number> = {
  orden_compra: 0,
  presupuesto: 1,
  nota_pedido: 1,
  remito: 2,
  factura: 3,
  ticket_fiscal: 3,
  nota_credito: 4,
  nota_debito: 4,
  recibo: 5,
  orden_pago: 5,
  transferencia_pago: 5,
  certificado_retencion: 5,
};

/**
 * Normaliza un texto a un token ASCII seguro para nombres de archivo en Windows/macOS/Linux.
 * Conserva únicamente letras A-Z, dígitos 0-9 y guiones medios.
 */
export function sanitizeFilenameToken(
  value?: string | null,
  maxLen = 36,
): string {
  if (!value) return '';
  const cleaned = String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\./g, '')
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (!cleaned) return '';
  return cleaned.slice(0, maxLen).replace(/-+$/g, '');
}

/**
 * Resuelve el nombre de la contraparte externa (Proveedor en Compras, Cliente en Ventas),
 * evitando colocar el nombre de la empresa propia del tenant.
 */
export function resolveCounterpartyNameForFilename(
  doc: AdministrativeFilenameDocumentInput,
): string {
  const bucket = normalizeDocumentTypeBucket(doc.documentType);
  const direction = String(doc.fiscalDirection || '').toUpperCase();

  const supplierName = doc.supplier?.name || doc.supplier?.tradeName || null;
  const clientName = doc.client?.name || doc.client?.tradeName || null;
  const rawIssuer = doc.issuerName?.trim() || null;
  const rawRecipient = doc.recipientName?.trim() || null;

  const isOwnIssuer =
    Boolean(doc.company) &&
    Boolean(rawIssuer || doc.issuerTaxId) &&
    doesPartyMatchCompany(doc.company, {
      name: rawIssuer,
      taxId: doc.issuerTaxId,
    });
  const isOwnRecipient =
    Boolean(doc.company) &&
    Boolean(rawRecipient || doc.recipientTaxId) &&
    doesPartyMatchCompany(doc.company, {
      name: rawRecipient,
      taxId: doc.recipientTaxId,
    });

  const externalIssuer = isOwnIssuer ? null : rawIssuer;
  const externalRecipient = isOwnRecipient ? null : rawRecipient;

  let raw: string | null = null;

  if (direction === 'RECEIVED') {
    raw =
      supplierName ||
      (bucket === 'orden_compra'
        ? externalRecipient || externalIssuer
        : externalIssuer || externalRecipient) ||
      clientName ||
      rawIssuer ||
      rawRecipient;
  } else if (direction === 'EMITTED') {
    raw =
      clientName ||
      (bucket === 'orden_compra'
        ? externalIssuer || externalRecipient
        : externalRecipient || externalIssuer) ||
      supplierName ||
      rawRecipient ||
      rawIssuer;
  } else {
    raw =
      supplierName ||
      clientName ||
      externalIssuer ||
      externalRecipient ||
      rawIssuer ||
      rawRecipient;
  }

  return sanitizeFilenameToken(raw, 36) || 'SIN-CONTRAPARTE';
}

/**
 * Convierte el tipo de documento + letra en una sigla administrativa concisa (ej. FAC-A, NC-A, REM, OC).
 */
export function resolveDocumentTypeShortCode(
  documentType?: string | null,
  documentLetter?: string | null,
): string {
  const bucket = normalizeDocumentTypeBucket(documentType);
  const letter = sanitizeFilenameToken(documentLetter, 2);

  switch (bucket) {
    case 'factura':
      return letter ? `FAC-${letter}` : 'FAC';
    case 'ticket_fiscal':
      return letter ? `TK-${letter}` : 'TK';
    case 'nota_credito':
      return letter ? `NC-${letter}` : 'NC';
    case 'nota_debito':
      return letter ? `ND-${letter}` : 'ND';
    case 'remito':
      return 'REM';
    case 'orden_compra':
      return 'OC';
    case 'recibo':
      return 'REC';
    case 'orden_pago':
      return 'OP';
    case 'transferencia_pago':
      return 'TRANSF';
    case 'certificado_retencion':
      return 'RET';
    case 'presupuesto':
      return 'PRES';
    case 'nota_pedido':
      return 'NP';
    case 'orden_servicio':
      return 'OS';
    case 'contrato':
      return 'CONT';
    case 'legajo':
      return 'LEG';
    default:
      return 'DOC';
  }
}

/**
 * Formatea el número de comprobante (incluyendo punto de venta si no está presente).
 */
export function resolveDocumentNumberSegment(
  doc: Pick<
    AdministrativeFilenameDocumentInput,
    'id' | 'pointOfSale' | 'documentNumber'
  >,
): string {
  const numToken = sanitizeFilenameToken(doc.documentNumber, 28);
  const posToken = sanitizeFilenameToken(doc.pointOfSale, 8);

  if (numToken) {
    const alreadyConcatenatedPos =
      posToken &&
      numToken.startsWith(posToken) &&
      numToken.length >= posToken.length + 7;
    if (posToken && !numToken.includes('-') && !alreadyConcatenatedPos) {
      return `${posToken}-${numToken}`.slice(0, 32);
    }
    return numToken;
  }

  if (doc.id !== undefined && doc.id !== null) {
    return `ID-${doc.id}`;
  }

  return 'SN';
}

/**
 * Extrae fecha en formato YYYY-MM-DD a partir de `documentDate` o `createdAt`.
 */
export function resolveDocumentDateSegment(
  doc: Pick<AdministrativeFilenameDocumentInput, 'documentDate' | 'createdAt'>,
): string {
  const rawDate = doc.documentDate?.trim();
  if (rawDate) {
    const isoMatch = rawDate.match(/^(\d{4}-\d{2}-\d{2})/);
    if (isoMatch) return isoMatch[1];

    const dmyMatch = rawDate.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
    if (dmyMatch) return `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
  }

  if (doc.createdAt) {
    const dt =
      doc.createdAt instanceof Date
        ? doc.createdAt
        : new Date(String(doc.createdAt));
    if (!Number.isNaN(dt.getTime())) {
      return dt.toISOString().slice(0, 10);
    }
  }

  return '';
}

/**
 * Construye el nombre de archivo administrativo para un documento individual:
 * `CONTRAPARTE_TIPO_NUMERO_YYYY-MM-DD.pdf`
 */
export function buildAdministrativeDocumentFilename(
  doc: AdministrativeFilenameDocumentInput,
): string {
  const counterparty = resolveCounterpartyNameForFilename(doc);
  const typeCode = resolveDocumentTypeShortCode(
    doc.documentType,
    doc.documentLetter,
  );
  const numberSegment = resolveDocumentNumberSegment(doc);
  const dateSegment = resolveDocumentDateSegment(doc);

  const base = [counterparty, typeCode, numberSegment, dateSegment]
    .filter(Boolean)
    .join('_');

  return `${base || `DOCUMENTO_${doc.id ?? 'ARCHIVO'}`}.pdf`;
}

/**
 * Ordena los comprobantes de un legajo en orden administrativo lógico:
 * Orden de Compra -> Presupuesto/NP -> Remito -> Factura -> NC/ND -> Recibo/OP/Retención -> Otros.
 */
export function sortDocumentsForAdministrativeBundle<
  T extends AdministrativeFilenameDocumentInput,
>(docs: T[]): T[] {
  return [...docs].sort((a, b) => {
    const rankA =
      BUNDLE_BUCKET_ORDER[normalizeDocumentTypeBucket(a.documentType)] ?? 6;
    const rankB =
      BUNDLE_BUCKET_ORDER[normalizeDocumentTypeBucket(b.documentType)] ?? 6;
    if (rankA !== rankB) return rankA - rankB;

    const dateA = resolveDocumentDateSegment(a) || '9999-99-99';
    const dateB = resolveDocumentDateSegment(b) || '9999-99-99';
    if (dateA !== dateB) return dateA.localeCompare(dateB);

    return Number(a.id || 0) - Number(b.id || 0);
  });
}

/**
 * Construye el nombre de archivo administrativo para un legajo descargado (PDF unido o ZIP):
 * `CONTRAPARTE_CONCILIACION_OC-00045_2026-12-02.(pdf|zip)`
 */
export function buildAdministrativeBundleFilename(params: {
  docs: AdministrativeFilenameDocumentInput[];
  primaryDoc?: AdministrativeFilenameDocumentInput | null;
  format: 'pdf' | 'zip';
  isCompleteConciliation: boolean;
}): string {
  const sorted = sortDocumentsForAdministrativeBundle(params.docs);
  const primary = params.primaryDoc || sorted[0] || {};

  let counterparty = resolveCounterpartyNameForFilename(primary);
  if (counterparty === 'SIN-CONTRAPARTE') {
    for (const candidate of sorted) {
      const resolved = resolveCounterpartyNameForFilename(candidate);
      if (resolved !== 'SIN-CONTRAPARTE') {
        counterparty = resolved;
        break;
      }
    }
  }

  const tag = params.isCompleteConciliation ? 'CONCILIACION' : 'ASOCIADOS';

  const ocDoc = sorted.find(
    (d) => normalizeDocumentTypeBucket(d.documentType) === 'orden_compra',
  );
  const anchorDoc = ocDoc || primary;
  const anchorType = resolveDocumentTypeShortCode(
    anchorDoc.documentType,
    anchorDoc.documentLetter,
  );
  const anchorNum = resolveDocumentNumberSegment(anchorDoc);
  const anchorSegment = `${anchorType}-${anchorNum}`.slice(0, 36);

  const dates = sorted
    .map((d) => resolveDocumentDateSegment(d))
    .filter(Boolean)
    .sort();
  const latestDate =
    dates[dates.length - 1] ||
    resolveDocumentDateSegment(primary) ||
    new Date().toISOString().slice(0, 10);

  const base = [counterparty, tag, anchorSegment, latestDate]
    .filter(Boolean)
    .join('_');

  return `${base}.${params.format}`;
}

/**
 * Genera nombres internos numerados y libres de colisiones para el archivo ZIP (`01_...`, `02_...`).
 */
export function buildOrderedZipEntryNames<
  T extends AdministrativeFilenameDocumentInput,
>(docs: T[]): string[] {
  const padWidth = docs.length >= 100 ? 3 : 2;
  const used = new Set<string>();

  return docs.map((doc, idx) => {
    const prefix = String(idx + 1).padStart(padWidth, '0');
    const baseFilename = buildAdministrativeDocumentFilename(doc);
    let candidate = `${prefix}_${baseFilename}`;

    if (used.has(candidate.toLowerCase())) {
      const stem = baseFilename.replace(/\.pdf$/i, '');
      const suffix = doc.id !== undefined && doc.id !== null ? `ID-${doc.id}` : `DUP-${idx + 1}`;
      candidate = `${prefix}_${stem}_${suffix}.pdf`;
    }

    let counter = 2;
    while (used.has(candidate.toLowerCase())) {
      const stem = baseFilename.replace(/\.pdf$/i, '');
      candidate = `${prefix}_${stem}_${counter}.pdf`;
      counter += 1;
    }

    used.add(candidate.toLowerCase());
    return candidate;
  });
}
