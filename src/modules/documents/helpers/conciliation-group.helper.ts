import { normalizeDocumentTypeBucket } from '../../clients/helpers/client-document-matching.helper';
import {
  CompleteConciliationGroup,
  resolveConciliationLegRole,
} from './conciliation-leg-role.helper';
import { sortDocumentsForAdministrativeBundle } from './document-filename.helper';
import { ConciliationLegIds } from './conciliation-template-engine.helper';

export interface ConciliationLegDocRef {
  id: number;
  documentType?: string | null;
  documentLetter?: string | null;
  documentNumber: string | null;
  documentDate: string | null;
  totalAmount?: number | null;
  currency?: string | null;
}

/** Una columna del legajo: los comprobantes que cumplen un requisito de la plantilla. */
export interface ConciliationRequirementLeg {
  key: string;
  label: string;
  documents: ConciliationLegDocRef[];
}

export interface ConciliationSourceInfo {
  source: string;
  uploaderLabel: string | null;
  ftpDeviceName: string | null;
}

export interface ConciliationGroupItem {
  circuitKey: string;
  primaryDocumentId: number;
  conciliationDate: string | null;
  issuerName: string | null;
  issuerTaxId: string | null;
  recipientName: string | null;
  recipientTaxId: string | null;
  fiscalDirection: string | null;
  currency: string;
  totalInvoicedAmount: number | null;
  documentsCount: number;
  extraDocsCount: number;
  validatedCount: number;
  totalCount: number;
  allValidated: boolean;
  latestValidatedAt: string | null;
  /** Nombre y apellido de quien hizo la última validación del legajo. */
  latestValidatorLabel: string | null;
  warningsCount: number;
  hasDuplicateWarning: boolean;
  sources: ConciliationSourceInfo[];
  legs: {
    orders: ConciliationLegDocRef[];
    deliveries: ConciliationLegDocRef[];
    invoices: ConciliationLegDocRef[];
    extras: ConciliationLegDocRef[];
  };
  /** Columnas dinámicas según los requisitos de la plantilla de conciliación evaluada. */
  requirementLegs: ConciliationRequirementLeg[];
  /** Requisitos que faltan para cerrar el legajo (vacío si está completo). */
  documents: any[];
}

/** Columnas del circuito clásico (detalle de cliente), equivalentes a la plantilla precargada. */
const buildLegacyRequirementLegs = (legs: ConciliationGroupItem['legs']): ConciliationRequirementLeg[] => [
  { key: 'r1', label: 'Orden de Compra', documents: legs.orders },
  { key: 'r2', label: 'Remito', documents: legs.deliveries },
  { key: 'r3', label: 'Factura', documents: legs.invoices },
];

const buildTemplateRequirementLegs = (
  legIds: ConciliationLegIds[],
  refsById: Map<number, ConciliationLegDocRef>,
): ConciliationRequirementLeg[] =>
  legIds.map((leg) => ({
    key: leg.key,
    label: leg.label,
    documents: leg.documentIds.map((id) => refsById.get(id)).filter(Boolean) as ConciliationLegDocRef[],
  }));

function toPlain(doc: any): any {
  return typeof doc?.toJSON === 'function' ? doc.toJSON() : doc;
}

function formatUserDisplayName(user: any): string | null {
  if (!user) return null;
  const fullName = `${user.name || ''} ${user.lastName || ''}`.trim();
  if (fullName) return fullName;
  if (user.username) return `@${user.username}`;
  if (user.email) return String(user.email);
  return user.id ? `Usuario #${user.id}` : null;
}

function isDocumentHumanValidated(doc: any): boolean {
  return (
    doc.status === 'VALIDATED' ||
    (Boolean(doc.validatedByUserId) && doc.status !== 'REJECTED')
  );
}

function resolveFallbackConciliationDate(docs: any[]): string | null {
  let latestMs = -1;
  let latestIso: string | null = null;

  for (const doc of docs) {
    const raw = doc.documentDate || doc.createdAt;
    if (!raw) continue;
    const dt = raw instanceof Date ? raw : new Date(String(raw));
    if (!Number.isNaN(dt.getTime()) && dt.getTime() > latestMs) {
      latestMs = dt.getTime();
      latestIso = dt.toISOString();
    }
  }
  return latestIso;
}

/**
 * Construye los objetos `ConciliationGroupItem` listos para renderizar en `ConciliatedCircuitsTable`
 * a partir de los grupos completos y los documentos hidratados/enriquecidos.
 */
export function buildConciliationGroupItems(
  groups: Array<CompleteConciliationGroup & { legs?: ConciliationLegIds[]; missingKeys?: string[] }>,
  docsById: Map<number, any>,
): ConciliationGroupItem[] {
  const items: ConciliationGroupItem[] = [];

  for (const group of groups) {
    const rawDocs = group.allDocumentIds
      .map((id) => docsById.get(id))
      .filter(Boolean)
      .map((d) => toPlain(d));

    if (rawDocs.length === 0) continue;

    const sortedDocs = sortDocumentsForAdministrativeBundle(rawDocs);
    const coreSet = new Set<number>(group.coreDocumentIds);

    const orders: ConciliationLegDocRef[] = [];
    const deliveries: ConciliationLegDocRef[] = [];
    const invoices: ConciliationLegDocRef[] = [];
    const extras: ConciliationLegDocRef[] = [];
    const refsById = new Map<number, ConciliationLegDocRef>();
    const templateLegDocIds = new Set<number>((group.legs ?? []).flatMap((leg) => leg.documentIds));

    for (const doc of sortedDocs) {
      const role = resolveConciliationLegRole(doc.documentType);
      const ref: ConciliationLegDocRef = {
        id: doc.id,
        documentType: doc.documentType || null,
        documentLetter: doc.documentLetter || null,
        documentNumber: doc.documentNumber || null,
        documentDate: doc.documentDate || null,
        totalAmount:
          doc.totalAmount !== null && doc.totalAmount !== undefined
            ? Number(doc.totalAmount)
            : null,
        currency: doc.currency || null,
      };
      refsById.set(doc.id, ref);

      if (group.legs && templateLegDocIds.has(doc.id)) {
        if (role === 'orden_compra') orders.push(ref);
        else if (role === 'remito') deliveries.push(ref);
        else if (role === 'factura') invoices.push(ref);
      } else if (coreSet.has(doc.id) && role === 'orden_compra') {
        orders.push(ref);
      } else if (coreSet.has(doc.id) && role === 'remito') {
        deliveries.push(ref);
      } else if (coreSet.has(doc.id) && role === 'factura') {
        invoices.push(ref);
      } else {
        extras.push({
          ...ref,
          documentType:
            doc.normalizedDocumentType ||
            normalizeDocumentTypeBucket(doc.documentType),
        });
      }
    }

    // Documento principal: última factura (o remito, o primero) para Emisor, Receptor y PDF principal
    const invoiceDocs = sortedDocs.filter(
      (d) =>
        coreSet.has(d.id) && resolveConciliationLegRole(d.documentType) === 'factura',
    );
    const remitoDocs = sortedDocs.filter(
      (d) =>
        coreSet.has(d.id) && resolveConciliationLegRole(d.documentType) === 'remito',
    );
    const primaryDoc =
      invoiceDocs[invoiceDocs.length - 1] ||
      remitoDocs[remitoDocs.length - 1] ||
      sortedDocs[0];

    const issuerName =
      primaryDoc.issuerName ||
      primaryDoc.responsiblePerson ||
      remitoDocs[0]?.issuerName ||
      sortedDocs.find((d) => d.issuerName)?.issuerName ||
      null;
    const issuerTaxId =
      primaryDoc.issuerTaxId ||
      remitoDocs[0]?.issuerTaxId ||
      sortedDocs.find((d) => d.issuerTaxId)?.issuerTaxId ||
      null;

    const recipientName =
      primaryDoc.client?.name ||
      primaryDoc.recipientName ||
      (primaryDoc.extractedData?.attributes?.cliente as string) ||
      (primaryDoc.extractedData?.attributes?.razon_social as string) ||
      remitoDocs[0]?.recipientName ||
      sortedDocs.find((d) => d.recipientName)?.recipientName ||
      null;
    const recipientTaxId =
      primaryDoc.client?.taxId ||
      primaryDoc.recipientTaxId ||
      (primaryDoc.extractedData?.attributes?.cuit_cliente as string) ||
      remitoDocs[0]?.recipientTaxId ||
      sortedDocs.find((d) => d.recipientTaxId)?.recipientTaxId ||
      null;

    // Importe total facturado (si hay facturas con monto)
    const invoiceCurrencies = new Set<string>(
      invoiceDocs
        .map((d) => String(d.currency || 'ARS').toUpperCase())
        .filter(Boolean),
    );
    const currency =
      invoiceDocs[0]?.currency || primaryDoc.currency || 'ARS';
    let totalInvoicedAmount: number | null = null;
    if (invoiceDocs.length > 0 && invoiceCurrencies.size <= 1) {
      let sum = 0;
      let hasAnyAmount = false;
      for (const inv of invoiceDocs) {
        if (inv.totalAmount !== null && inv.totalAmount !== undefined) {
          const parsed = Number(inv.totalAmount);
          if (Number.isFinite(parsed)) {
            sum += parsed;
            hasAnyAmount = true;
          }
        }
      }
      totalInvoicedAmount = hasAnyAmount ? Number(sum.toFixed(2)) : null;
    }

    // Orígenes deduplicados del legajo
    const sourceMap = new Map<string, ConciliationSourceInfo>();
    for (const doc of sortedDocs) {
      const srcKey = String(doc.source || 'APP_UPLOAD');
      const uploaderLabel = formatUserDisplayName(doc.user);
      const ftpDeviceName = doc.ftpDeviceName || null;
      const existing = sourceMap.get(srcKey);
      if (!existing) {
        sourceMap.set(srcKey, {
          source: srcKey,
          uploaderLabel,
          ftpDeviceName,
        });
      } else {
        if (!existing.uploaderLabel && uploaderLabel) {
          existing.uploaderLabel = uploaderLabel;
        }
        if (!existing.ftpDeviceName && ftpDeviceName) {
          existing.ftpDeviceName = ftpDeviceName;
        }
      }
    }

    // Consolidado de validación y alertas
    let validatedCount = 0;
    let latestValidatedMs = -1;
    let latestValidatedAt: string | null = null;
    let latestValidatorLabel: string | null = null;
    let warningsCount = 0;
    let hasDuplicateWarning = false;

    for (const doc of sortedDocs) {
      if (isDocumentHumanValidated(doc)) {
        validatedCount += 1;
        if (doc.validatedAt) {
          const dt = new Date(doc.validatedAt);
          if (!Number.isNaN(dt.getTime()) && dt.getTime() > latestValidatedMs) {
            latestValidatedMs = dt.getTime();
            latestValidatedAt = dt.toISOString();
            latestValidatorLabel = formatUserDisplayName(doc.validatedBy);
          }
        }
      }
      const warnings = Array.isArray(doc.validationWarnings)
        ? doc.validationWarnings
        : [];
      warningsCount += warnings.length;
      if (warnings.some((w: any) => w?.code === 'DUPLICATE_FISCAL')) {
        hasDuplicateWarning = true;
      }
    }

    const conciliationDate =
      group.conciliationDate || resolveFallbackConciliationDate(sortedDocs);

    items.push({
      circuitKey: group.circuitKey,
      primaryDocumentId: primaryDoc.id,
      conciliationDate,
      issuerName,
      issuerTaxId,
      recipientName,
      recipientTaxId,
      fiscalDirection: primaryDoc.fiscalDirection || null,
      currency,
      totalInvoicedAmount,
      documentsCount: sortedDocs.length,
      extraDocsCount: extras.length,
      validatedCount,
      totalCount: sortedDocs.length,
      allValidated: sortedDocs.length > 0 && validatedCount === sortedDocs.length,
      latestValidatedAt,
      latestValidatorLabel,
      warningsCount,
      hasDuplicateWarning,
      sources: Array.from(sourceMap.values()),
      legs: {
        orders,
        deliveries,
        invoices,
        extras,
      },
      requirementLegs: group.legs
        ? buildTemplateRequirementLegs(group.legs, refsById)
        : buildLegacyRequirementLegs({ orders, deliveries, invoices, extras }),
      documents: sortedDocs,
    });
  }

  // Ordenar legajos por fecha de conciliación más reciente primero
  items.sort((a, b) => {
    const timeA = a.conciliationDate ? new Date(a.conciliationDate).getTime() : 0;
    const timeB = b.conciliationDate ? new Date(b.conciliationDate).getTime() : 0;
    if (timeB !== timeA) return timeB - timeA;
    return b.primaryDocumentId - a.primaryDocumentId;
  });

  return items;
}
