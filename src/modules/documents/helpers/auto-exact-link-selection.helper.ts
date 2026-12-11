import { DocumentLinkType } from '../models/document-link.model';
import { BALANCE_TOLERANCE_AMOUNT } from './document-balance.helper';
import { normalizeVoucherCode } from './document-matching.helper';

export interface AutoExactSuggestion {
  targetDocumentId: number;
  linkType: DocumentLinkType;
  isExactNumberMatch: boolean;
  swapDirection?: boolean;
  candidateRemainingBalance?: number | null;
  suggestedAppliedAmount?: number | null;
  relatedDocument?: {
    documentNumber?: string | null;
    pointOfSale?: string | null;
    currency?: string | null;
  } | null;
}

const ambiguityKey = (s: AutoExactSuggestion) => {
  const norm = normalizeVoucherCode(s.relatedDocument?.documentNumber, s.relatedDocument?.pointOfSale);
  return `${s.linkType}::${norm || s.relatedDocument?.documentNumber || s.targetDocumentId}`;
};

const exceedsRemainingBalance = (s: AutoExactSuggestion) =>
  (s.linkType === DocumentLinkType.PAYMENT_IMPUTATION ||
    s.linkType === DocumentLinkType.CREDIT_NOTE_ADJUSTMENT) &&
  !s.swapDirection &&
  s.candidateRemainingBalance !== null &&
  s.candidateRemainingBalance !== undefined &&
  s.suggestedAppliedAmount !== null &&
  s.suggestedAppliedAmount !== undefined &&
  s.suggestedAppliedAmount > s.candidateRemainingBalance + BALANCE_TOLERANCE_AMOUNT;

/**
 * Filtra las sugerencias que pueden vincularse automáticamente sin riesgo: número exacto,
 * sin ambigüedad (un solo comprobante con ese número), moneda compatible y sin sobre-imputación.
 */
export const selectUnambiguousExactSuggestions = <T extends AutoExactSuggestion>(
  suggestions: T[],
  sourceCurrency?: string | null,
): T[] => {
  const exact = suggestions.filter((s) => s.isExactNumberMatch);
  const counts = new Map<string, number>();
  for (const s of exact) {
    const key = ambiguityKey(s);
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  return exact.filter((s) => {
    if ((counts.get(ambiguityKey(s)) || 0) > 1) return false;
    const targetCurrency = s.relatedDocument?.currency;
    if (sourceCurrency && targetCurrency && sourceCurrency !== targetCurrency) return false;
    return !exceedsRemainingBalance(s);
  });
};
