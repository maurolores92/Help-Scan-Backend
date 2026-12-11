import { normalizeDocumentTypeBucket } from '../../clients/helpers/client-document-matching.helper';
import {
  MatchableDocumentCandidate,
  extractVoucherReferencesFromDocument,
  normalizeVoucherCode,
  voucherCodesMatch,
} from './document-matching.helper';

/**
 * Asociación automática de facturas de transporte (flete).
 *
 * Regla de negocio (estricta, sin heurísticas difusas):
 *  1. La factura pertenece a un proveedor marcado como transportista (lo resuelve el servicio).
 *  2. La factura menciona un número de remito o factura que coincide con UN ÚNICO comprobante
 *     de la empresa. Si no hay coincidencia o hay más de una, la asociación queda manual.
 */

export const FREIGHT_TARGET_BUCKETS = new Set(['remito', 'factura', 'ticket_fiscal']);

export interface FreightReference {
  rawValue: string;
  normalizedCode: string;
}

export interface FreightLinkMatch {
  freightInvoiceId: number;
  targetDocumentId: number;
  reference: string;
  matchKind: 'exact' | 'suffix';
}

const REFERENCE_ATTRIBUTE_KEYS = [
  'remitos_referenciados',
  'facturas_referenciadas',
  'comprobantes_transportados',
  'guias_referenciadas',
];

/** "Remito N° 0001-00001234", "Rto 1234", "Fc A 0003-00004567", "Factura nro: 12-345". */
const INLINE_REFERENCE_PATTERN =
  /\b(?:remitos?|rtos?|facturas?|fc|fact\.?)\s*(?:[abcmr]\s+)?(?:n(?:ro|°|º|o)?\.?\s*)?[:#°º]?\s*(\d{1,5}\s*-\s*\d{1,8}|\d{3,})/gi;

const toStringList = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.flatMap((v) => toStringList(v));
  if (value && typeof value === 'object') {
    const row = value as Record<string, unknown>;
    return toStringList(row.voucherNumber ?? row.numero ?? row.number ?? null);
  }
  const raw = String(value ?? '').trim();
  if (!raw) return [];
  return raw.split(/[,;\n/]+/).map((part) => part.trim()).filter(Boolean);
};

const collectFreeTexts = (doc: MatchableDocumentCandidate): string[] => {
  const attrs = doc.extractedAttributes || {};
  const itemTexts = (doc.items || []).map((item) =>
    String(item?.description || item?.descripcion || item?.nombre || ''),
  );
  return [attrs.observaciones, attrs.detalle, attrs.descripcion, ...itemTexts]
    .map((text) => String(text || ''))
    .filter((text) => text.length > 0);
};

/**
 * Lista los números de comprobantes que la factura de transporte declara (atributos IA,
 * referencias estándar y menciones explícitas "Remito N° ..." en ítems u observaciones).
 */
export const extractFreightReferences = (
  freightInvoice: MatchableDocumentCandidate,
): FreightReference[] => {
  const attrs = freightInvoice.extractedAttributes || {};
  const ownCode = normalizeVoucherCode(freightInvoice.documentNumber, freightInvoice.pointOfSale);

  const rawValues = [
    ...REFERENCE_ATTRIBUTE_KEYS.flatMap((key) => toStringList(attrs[key])),
    ...extractVoucherReferencesFromDocument(freightInvoice)
      .filter((ref) => ref.voucherType !== 'orden_compra')
      .map((ref) => ref.voucherNumber),
    ...collectFreeTexts(freightInvoice).flatMap((text) =>
      Array.from(text.matchAll(INLINE_REFERENCE_PATTERN), (match) => match[1]),
    ),
  ];

  const seen = new Set<string>();
  const references: FreightReference[] = [];
  for (const rawValue of rawValues) {
    const normalizedCode = normalizeVoucherCode(rawValue);
    if (!normalizedCode || normalizedCode === ownCode || seen.has(normalizedCode)) continue;
    seen.add(normalizedCode);
    references.push({ rawValue: rawValue.trim(), normalizedCode });
  }
  return references;
};

const candidateCode = (doc: MatchableDocumentCandidate) =>
  normalizeVoucherCode(doc.documentNumber, doc.pointOfSale);

const isEligibleTarget = (freightInvoiceId: number, doc: MatchableDocumentCandidate) =>
  Number(doc.id) !== Number(freightInvoiceId) &&
  FREIGHT_TARGET_BUCKETS.has(normalizeDocumentTypeBucket(doc.documentType)) &&
  Boolean(candidateCode(doc));

/**
 * Resuelve el comprobante al que apunta una referencia. Prioriza la coincidencia exacta
 * (con punto de venta) y solo acepta coincidencia sin punto de venta si es única.
 */
const resolveUniqueTarget = (
  reference: FreightReference,
  targets: MatchableDocumentCandidate[],
): { doc: MatchableDocumentCandidate; matchKind: 'exact' | 'suffix' } | null => {
  const byKind = (kind: 'exact' | 'suffix') =>
    targets.filter((doc) => voucherCodesMatch(reference.normalizedCode, candidateCode(doc)) === kind);

  const exact = byKind('exact');
  if (exact.length === 1) return { doc: exact[0], matchKind: 'exact' };
  if (exact.length > 1) return null;

  const suffix = byKind('suffix');
  return suffix.length === 1 ? { doc: suffix[0], matchKind: 'suffix' } : null;
};

/**
 * Busca los remitos/facturas que la factura de transporte referencia de forma inequívoca.
 * `candidates` debe venir ya filtrado por empresa y sin comprobantes de otros transportistas.
 */
export const findFreightLinkMatches = (
  freightInvoice: MatchableDocumentCandidate,
  candidates: MatchableDocumentCandidate[],
): FreightLinkMatch[] => {
  if (normalizeDocumentTypeBucket(freightInvoice.documentType) !== 'factura') return [];

  const targets = candidates.filter((doc) => isEligibleTarget(freightInvoice.id, doc));
  if (targets.length === 0) return [];

  const matches = new Map<number, FreightLinkMatch>();
  for (const reference of extractFreightReferences(freightInvoice)) {
    const resolved = resolveUniqueTarget(reference, targets);
    if (!resolved || matches.has(resolved.doc.id)) continue;
    matches.set(resolved.doc.id, {
      freightInvoiceId: freightInvoice.id,
      targetDocumentId: resolved.doc.id,
      reference: reference.rawValue,
      matchKind: resolved.matchKind,
    });
  }
  return Array.from(matches.values());
};
