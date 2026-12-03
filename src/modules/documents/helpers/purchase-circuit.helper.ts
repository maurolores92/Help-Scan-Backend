import { normalizeDocumentTypeBucket } from '../../clients/helpers/client-document-matching.helper';
import { DocumentLinkType } from '../models/document-link.model';

export type PurchaseCircuitRole = 'orden_compra' | 'remito' | 'factura';
export type PurchaseCircuitStatus =
  | 'COMPLETE'
  | 'INCOMPLETE'
  | 'NOT_APPLICABLE';

export interface PurchaseCircuitNodeInput {
  id: number;
  documentType?: string | null;
  documentNumber?: string | null;
  documentDate?: string | null;
  fiscalDirection?: string | null;
}

export interface PurchaseCircuitEdgeInput {
  sourceDocumentId: number;
  targetDocumentId: number;
  linkType: DocumentLinkType | string;
  createdAt?: string | Date | null;
}

export interface PurchaseCircuitDocRef {
  id: number;
  role: PurchaseCircuitRole;
  documentNumber?: string | null;
  documentDate?: string | null;
}

export interface PurchaseCircuitSummary {
  circuitKey: string | null;
  status: PurchaseCircuitStatus;
  hasOrder: boolean;
  hasDelivery: boolean;
  hasInvoice: boolean;
  missing: PurchaseCircuitRole[];
  circuitDocs: PurchaseCircuitDocRef[];
}

export interface CompleteConciliationGroup {
  circuitKey: string;
  coreDocumentIds: number[];
  extraDocumentIds: number[];
  allDocumentIds: number[];
  conciliationDate: string | null;
}

const CIRCUIT_LINK_TYPES = new Set<string>([
  DocumentLinkType.ORDER_FULFILLMENT,
  DocumentLinkType.BILLING_FROM_DELIVERY,
  DocumentLinkType.GENERAL_RELATED,
]);

const ROLE_SORT_ORDER: Record<PurchaseCircuitRole, number> = {
  orden_compra: 0,
  remito: 1,
  factura: 2,
};

export const NOT_APPLICABLE_CIRCUIT: PurchaseCircuitSummary = {
  circuitKey: null,
  status: 'NOT_APPLICABLE',
  hasOrder: false,
  hasDelivery: false,
  hasInvoice: false,
  missing: [],
  circuitDocs: [],
};

/**
 * Mapea un tipo de documento a una de las 3 patas del circuito (OC, Remito, Factura).
 * Devuelve `null` para documentos que no participan del circuito 3-vías (recibos, retenciones, NC, etc.).
 */
export function resolvePurchaseCircuitRole(
  documentType?: string | null,
): PurchaseCircuitRole | null {
  const bucket = normalizeDocumentTypeBucket(documentType);
  if (bucket === 'orden_compra') return 'orden_compra';
  if (bucket === 'remito') return 'remito';
  if (bucket === 'factura' || bucket === 'ticket_fiscal') return 'factura';
  return null;
}

/**
 * Evalúa el estado del circuito 3-vías (Orden de Compra + Remito + Factura) por componente conexa.
 * Soporta cualquier topología de vinculación (cadena OC↔Remito↔Factura, estrella desde OC o Factura,
 * triángulo completo y relaciones 1:N con múltiples remitos o facturas parciales).
 */
export function computePurchaseCircuits(
  docs: PurchaseCircuitNodeInput[],
  edges: PurchaseCircuitEdgeInput[],
): Map<number, PurchaseCircuitSummary> {
  const result = new Map<number, PurchaseCircuitSummary>();
  const eligibleById = new Map<
    number,
    { node: PurchaseCircuitNodeInput; role: PurchaseCircuitRole }
  >();

  for (const doc of docs || []) {
    const id = Number(doc.id);
    if (!Number.isInteger(id)) continue;
    const role = resolvePurchaseCircuitRole(doc.documentType);
    if (!role) {
      result.set(id, NOT_APPLICABLE_CIRCUIT);
      continue;
    }
    eligibleById.set(id, { node: doc, role });
  }

  const adjacency = new Map<number, Set<number>>();
  for (const id of eligibleById.keys()) {
    adjacency.set(id, new Set<number>());
  }

  for (const edge of edges || []) {
    if (!CIRCUIT_LINK_TYPES.has(String(edge.linkType))) continue;
    const src = Number(edge.sourceDocumentId);
    const tgt = Number(edge.targetDocumentId);
    if (src === tgt) continue;
    if (!eligibleById.has(src) || !eligibleById.has(tgt)) continue;

    adjacency.get(src)!.add(tgt);
    adjacency.get(tgt)!.add(src);
  }

  const visited = new Set<number>();

  for (const startId of eligibleById.keys()) {
    if (visited.has(startId)) continue;

    const componentIds: number[] = [];
    const queue: number[] = [startId];
    visited.add(startId);

    while (queue.length > 0) {
      const current = queue.shift()!;
      componentIds.push(current);
      const neighbors = adjacency.get(current);
      if (!neighbors) continue;
      for (const next of neighbors) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }

    let hasOrder = false;
    let hasDelivery = false;
    let hasInvoice = false;
    const circuitDocs: PurchaseCircuitDocRef[] = [];

    for (const memberId of componentIds) {
      const entry = eligibleById.get(memberId)!;
      if (entry.role === 'orden_compra') hasOrder = true;
      else if (entry.role === 'remito') hasDelivery = true;
      else if (entry.role === 'factura') hasInvoice = true;

      circuitDocs.push({
        id: memberId,
        role: entry.role,
        documentNumber: entry.node.documentNumber || null,
        documentDate: entry.node.documentDate || null,
      });
    }

    circuitDocs.sort(
      (a, b) =>
        ROLE_SORT_ORDER[a.role] - ROLE_SORT_ORDER[b.role] || a.id - b.id,
    );

    const missing: PurchaseCircuitRole[] = [];
    if (!hasOrder) missing.push('orden_compra');
    if (!hasDelivery) missing.push('remito');
    if (!hasInvoice) missing.push('factura');

    const minMemberId = Math.min(...componentIds);
    const summary: PurchaseCircuitSummary = {
      circuitKey: `circuit-${minMemberId}`,
      status: missing.length === 0 ? 'COMPLETE' : 'INCOMPLETE',
      hasOrder,
      hasDelivery,
      hasInvoice,
      missing,
      circuitDocs: circuitDocs.slice(0, 12),
    };

    for (const memberId of componentIds) {
      result.set(memberId, summary);
    }
  }

  return result;
}

/**
 * Agrupa los circuitos 3-vías COMPLETOS en legajos únicos (`1 legajo = 1 Conciliación Completa`).
 * Una vez verificada la conciliación 3-vías (`OC + Remito + Factura`), incluye además los comprobantes
 * extra conciliados directamente con ese circuito (Recibos, Órdenes de Pago, Notas de Crédito/Débito,
 * Transferencias y Retenciones) sin cruzar hacia otros circuitos 3-vías ajenos.
 */
export function computeCompleteConciliationGroups(
  docs: PurchaseCircuitNodeInput[],
  edges: PurchaseCircuitEdgeInput[],
): CompleteConciliationGroup[] {
  const circuitsByDocId = computePurchaseCircuits(docs, edges);
  const allDocIds = new Set<number>();
  const coreEligibleIds = new Set<number>();

  for (const doc of docs || []) {
    const id = Number(doc.id);
    if (!Number.isInteger(id)) continue;
    allDocIds.add(id);
    if (resolvePurchaseCircuitRole(doc.documentType)) {
      coreEligibleIds.add(id);
    }
  }

  // Agrupa los IDs núcleo por circuitKey únicamente para circuitos COMPLETE
  const coreIdsByCircuitKey = new Map<string, Set<number>>();
  for (const [docId, summary] of circuitsByDocId.entries()) {
    if (summary.status !== 'COMPLETE' || !summary.circuitKey) continue;
    if (!coreIdsByCircuitKey.has(summary.circuitKey)) {
      coreIdsByCircuitKey.set(summary.circuitKey, new Set<number>());
    }
    coreIdsByCircuitKey.get(summary.circuitKey)!.add(docId);
  }

  if (coreIdsByCircuitKey.size === 0) return [];

  // Grafo completo de aristas para descubrir documentos extra (Recibos, NC/ND, OP, Retenciones)
  const fullAdjacency = new Map<number, Set<number>>();
  for (const edge of edges || []) {
    const src = Number(edge.sourceDocumentId);
    const tgt = Number(edge.targetDocumentId);
    if (src === tgt || !allDocIds.has(src) || !allDocIds.has(tgt)) continue;
    if (!fullAdjacency.has(src)) fullAdjacency.set(src, new Set<number>());
    if (!fullAdjacency.has(tgt)) fullAdjacency.set(tgt, new Set<number>());
    fullAdjacency.get(src)!.add(tgt);
    fullAdjacency.get(tgt)!.add(src);
  }

  const groups: CompleteConciliationGroup[] = [];

  for (const [circuitKey, coreSet] of coreIdsByCircuitKey.entries()) {
    // 1. Fecha de conciliación = createdAt más reciente de las aristas del circuito 3-vías
    let latestEdgeTime = -1;
    let conciliationDate: string | null = null;
    for (const edge of edges || []) {
      if (!CIRCUIT_LINK_TYPES.has(String(edge.linkType))) continue;
      const src = Number(edge.sourceDocumentId);
      const tgt = Number(edge.targetDocumentId);
      if (!coreSet.has(src) || !coreSet.has(tgt) || !edge.createdAt) continue;
      const dt =
        edge.createdAt instanceof Date
          ? edge.createdAt
          : new Date(String(edge.createdAt));
      if (!Number.isNaN(dt.getTime()) && dt.getTime() > latestEdgeTime) {
        latestEdgeTime = dt.getTime();
        conciliationDate = dt.toISOString();
      }
    }

    // 2. Descubrir extras conciliados conectados al núcleo sin saltar hacia otros nodos 3-vías ajenos
    const extraSet = new Set<number>();
    const queue = Array.from(coreSet);
    const visited = new Set<number>(coreSet);

    while (queue.length > 0) {
      const current = queue.shift()!;
      const neighbors = fullAdjacency.get(current);
      if (!neighbors) continue;
      for (const next of neighbors) {
        if (visited.has(next)) continue;
        // No saltar a otro nodo de circuito 3-vías (OC/Remito/Factura) que no pertenezca a este coreSet
        if (coreEligibleIds.has(next) && !coreSet.has(next)) continue;
        visited.add(next);
        extraSet.add(next);
        queue.push(next);
      }
    }

    const coreDocumentIds = Array.from(coreSet).sort((a, b) => a - b);
    const extraDocumentIds = Array.from(extraSet).sort((a, b) => a - b);
    const allDocumentIds = [...coreDocumentIds, ...extraDocumentIds];

    groups.push({
      circuitKey,
      coreDocumentIds,
      extraDocumentIds,
      allDocumentIds,
      conciliationDate,
    });
  }

  return groups;
}
