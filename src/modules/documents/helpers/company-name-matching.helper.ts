/**
 * Comparación de nombres de la propia empresa (Razón Social / Nombre Comercial / Nombre de Fantasía)
 * contra las partes de un comprobante, para clasificarlo como emitido o recibido.
 *
 * Tolerancias soportadas: mayúsculas/minúsculas, tildes, puntuación, "&" ≡ "y",
 * tipo societario (S.A., SRL, S.A.S., Sociedad Anónima, etc.) y espacios ("Help Copies" ≡ "HELPCOPIES").
 */

export interface CompanyNameKeys {
  /** Nombres normalizados con espacios entre palabras */
  full: Set<string>;
  /** Mismos nombres sin espacios, para tolerar diferencias de separación */
  compact: Set<string>;
}

interface NameCandidates {
  legalName?: string | null;
  name?: string | null;
  tradeName?: string | null;
}

const MIN_KEY_LENGTH = 3;
const MIN_PARTIAL_MATCH_LENGTH = 5;

/**
 * Tipos societarios que se ignoran al final del nombre. Se evalúan después de quitar los puntos,
 * por lo que "S.R.L." llega como "srl" y "S. A." como "s a".
 */
const LEGAL_SUFFIX_PATTERN = new RegExp(
  '\\s+(' +
    [
      'sociedad anonima',
      'sociedad de responsabilidad limitada',
      'sociedad por acciones simplificada',
      'sociedad de hecho',
      'sociedad colectiva',
      's ?a ?c ?i ?f ?i ?a',
      's ?a ?c ?i ?f',
      's ?a ?i ?c ?a',
      's ?a ?i ?c',
      's ?a ?c ?i',
      's ?a ?s',
      's ?a ?u',
      's ?r ?l',
      's ?c ?a',
      's ?a',
      's ?h',
      's ?e',
      'ltda',
    ].join('|') +
    ')$',
);

const stripLegalSuffixes = (value: string): string => {
  let current = value;
  let previous = '';
  while (current !== previous) {
    previous = current;
    const stripped = current.replace(LEGAL_SUFFIX_PATTERN, '').trim();
    if (stripped.length >= MIN_KEY_LENGTH) current = stripped;
  }

  return current;
};

/**
 * Normaliza un nombre de empresa para compararlo: sin tildes, en minúsculas, sin puntuación,
 * con "&" como "y" y sin el tipo societario final.
 */
export const normalizeCompanyNameKey = (value?: string | null): string => {
  if (!value) return '';
  const base = String(value)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' y ')
    .replace(/\./g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return stripLegalSuffixes(base);
};

const toCompactKey = (key: string): string => key.replace(/\s+/g, '');

export const buildCompanyNameKeys = (
  company: NameCandidates,
): CompanyNameKeys => {
  const keys: CompanyNameKeys = { full: new Set(), compact: new Set() };
  for (const candidate of [
    company.legalName,
    company.name,
    company.tradeName,
  ]) {
    const key = normalizeCompanyNameKey(candidate);
    if (key.length < MIN_KEY_LENGTH) continue;
    keys.full.add(key);
    keys.compact.add(toCompactKey(key));
  }

  return keys;
};

/**
 * Indica si el nombre de una parte del comprobante corresponde a la empresa.
 * Coincidencia exacta (normalizada o sin espacios) o inclusión parcial de nombres de 5+ caracteres.
 */
export const matchesCompanyName = (
  partyName: string | null | undefined,
  companyNameKeys: CompanyNameKeys,
): boolean => {
  if (companyNameKeys.full.size === 0) return false;
  const partyKey = normalizeCompanyNameKey(partyName);
  if (partyKey.length < MIN_KEY_LENGTH) return false;

  if (companyNameKeys.full.has(partyKey)) return true;
  if (companyNameKeys.compact.has(toCompactKey(partyKey))) return true;

  for (const companyKey of companyNameKeys.full) {
    if (
      companyKey.length >= MIN_PARTIAL_MATCH_LENGTH &&
      partyKey.length >= MIN_PARTIAL_MATCH_LENGTH &&
      (partyKey.includes(companyKey) || companyKey.includes(partyKey))
    ) {
      return true;
    }
  }

  return false;
};
