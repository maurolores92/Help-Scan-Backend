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
}

export interface PurchaseCircuitDocRef {
  id: number;
  role: PurchaseCircuitRole;
  documentNumber?: string | null;
  documentDate?: string | null;
}

export interface PurchaseCircuitSummary {
  status: PurchaseCircuitStatus;
  hasOrder: boolean;
  hasDelivery: boolean;
  hasInvoice: boolean;
  missing: PurchaseCircuitRole[];
  circuitDocs: PurchaseCircuitDocRef[];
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
  status: 'NOT_APPLICABLE',
  hasOrder: false,
  hasDelivery: false,
  hasInvoice: false,
  missing: [],
  circuitDocs: [],
};

/**
 * Mapea un tipo de documento a una de las 3 patas del circuito de compras (OC, Remito, Factura).
 * Devuelve `null` para documentos que no participan del circuito 3-vías (recibos, retenciones, etc.).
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

    const summary: PurchaseCircuitSummary = {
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
