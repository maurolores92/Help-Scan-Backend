import { normalizeDocumentTypeBucket } from '../../clients/helpers/client-document-matching.helper';
import {
  ConciliationCounterparty,
  ConciliationDirection,
  ConciliationRequirement,
} from '../../conciliation-templates/conciliation-requirement.types';
import { CompleteConciliationGroup, resolveConciliationLegRole } from './conciliation-leg-role.helper';

export interface ConciliationNodeInput {
  id: number;
  documentType?: string | null;
  fiscalDirection?: string | null;
  clientId?: number | null;
  supplierId?: number | null;
}

export interface ConciliationEdgeInput {
  sourceDocumentId: number;
  targetDocumentId: number;
  createdAt?: string | Date | null;
}

export interface ConciliationLegIds {
  key: string;
  label: string;
  documentIds: number[];
}

export interface TemplateConciliationGroup extends CompleteConciliationGroup {
  legs: ConciliationLegIds[];
  /** Claves de los requisitos que faltan (vacío en un legajo completo). */
  missingKeys: string[];
}

/** COMPLETE: legajos cerrados. INCOMPLETE: circuitos en curso (2+ documentos asignados). ALL: ambos. */
export type TemplateGroupStatusFilter = 'COMPLETE' | 'INCOMPLETE' | 'ALL';

/** Un ticket fiscal cuenta como factura, igual que en el circuito 3-vías histórico. */
const resolveRequirementBucket = (documentType?: string | null): string => {
  const bucket = normalizeDocumentTypeBucket(documentType);
  return bucket === 'ticket_fiscal' ? 'factura' : bucket;
};

const isCarrierDocument = (doc: ConciliationNodeInput, carrierClientIds: Set<number>) =>
  [doc.supplierId, doc.clientId].some((id) => id != null && carrierClientIds.has(Number(id)));

export const documentMatchesRequirement = (
  doc: ConciliationNodeInput,
  requirement: ConciliationRequirement,
  carrierClientIds: Set<number>,
): boolean => {
  if (resolveRequirementBucket(doc.documentType) !== requirement.documentType) return false;
  if (
    requirement.fiscalDirection !== ConciliationDirection.ANY &&
    doc.fiscalDirection !== requirement.fiscalDirection
  ) {
    return false;
  }
  if (requirement.counterparty === ConciliationCounterparty.ANY) return true;

  const isCarrier = isCarrierDocument(doc, carrierClientIds);
  return requirement.counterparty === ConciliationCounterparty.CARRIER ? isCarrier : !isCarrier;
};

/** Los requisitos más restrictivos se asignan primero para que no les "roben" documentos los genéricos. */
const specificity = (req: ConciliationRequirement) =>
  (req.counterparty !== ConciliationCounterparty.ANY ? 2 : 0) +
  (req.fiscalDirection !== ConciliationDirection.ANY ? 1 : 0);

const buildAdjacency = (edges: ConciliationEdgeInput[], allowed: Set<number>) => {
  const adjacency = new Map<number, Set<number>>();
  for (const edge of edges) {
    const src = Number(edge.sourceDocumentId);
    const tgt = Number(edge.targetDocumentId);
    if (src === tgt || !allowed.has(src) || !allowed.has(tgt)) continue;
    if (!adjacency.has(src)) adjacency.set(src, new Set());
    if (!adjacency.has(tgt)) adjacency.set(tgt, new Set());
    adjacency.get(src)!.add(tgt);
    adjacency.get(tgt)!.add(src);
  }
  return adjacency;
};

const collectComponent = (
  startId: number,
  adjacency: Map<number, Set<number>>,
  visited: Set<number>,
  canEnter: (id: number) => boolean = () => true,
): number[] => {
  const component: number[] = [];
  const queue = [startId];
  visited.add(startId);
  while (queue.length > 0) {
    const current = queue.shift()!;
    component.push(current);
    for (const next of adjacency.get(current) ?? []) {
      if (visited.has(next) || !canEnter(next)) continue;
      visited.add(next);
      queue.push(next);
    }
  }
  return component;
};

/**
 * Asigna documentos distintos a cada requisito (los más específicos primero). Devuelve los legajos
 * por requisito y las claves de los requisitos que no llegan a su cantidad mínima.
 */
const assignRequirements = (
  memberIds: number[],
  nodesById: Map<number, ConciliationNodeInput>,
  requirements: ConciliationRequirement[],
  carrierClientIds: Set<number>,
): { assigned: Map<string, number[]>; missingKeys: string[] } => {
  const ordered = [...requirements].sort((a, b) => specificity(b) - specificity(a));
  const used = new Set<number>();
  const assigned = new Map<string, number[]>();
  const missingKeys: string[] = [];

  for (const req of ordered) {
    const candidates = memberIds.filter(
      (id) => !used.has(id) && documentMatchesRequirement(nodesById.get(id)!, req, carrierClientIds),
    );
    // Todos los candidatos libres quedan en este requisito (ej. 1:N remitos de una misma factura)
    candidates.forEach((id) => used.add(id));
    assigned.set(req.key, candidates);
    if (candidates.length < req.minCount) missingKeys.push(req.key);
  }
  return { assigned, missingKeys };
};

const latestEdgeDate = (edges: ConciliationEdgeInput[], members: Set<number>): string | null => {
  let latestMs = -1;
  for (const edge of edges) {
    if (!members.has(Number(edge.sourceDocumentId)) || !members.has(Number(edge.targetDocumentId))) continue;
    if (!edge.createdAt) continue;
    const ms = new Date(edge.createdAt as string).getTime();
    if (!Number.isNaN(ms) && ms > latestMs) latestMs = ms;
  }
  return latestMs >= 0 ? new Date(latestMs).toISOString() : null;
};

export interface TemplateCircuitEvaluation {
  circuitKey: string;
  memberIds: number[];
  assigned: Map<string, number[]>;
  missingKeys: string[];
}

interface TemplateGraphContext {
  nodesById: Map<number, ConciliationNodeInput>;
  circuitNodeIds: Set<number>;
  /** Comprobantes de un tipo que la plantilla exige pero que no cumplen sus requisitos: no participan. */
  excludedIds: Set<number>;
  circuits: TemplateCircuitEvaluation[];
}

type CircuitNodeRole = 'requirement' | 'connector' | 'excluded' | 'none';

/**
 * Rol de un documento en el grafo de una plantilla:
 * - `requirement`: cumple algún requisito.
 * - `connector`: OC / Remito / Factura de un tipo que la plantilla no menciona; une el circuito
 *   (ej. remitos colgados de una OC) sin ocupar requisito.
 * - `excluded`: OC / Remito / Factura de un tipo que la plantilla sí exige, pero con otra contraparte
 *   o dirección (ej. la factura mensual del transportista en una conciliación de logística). No une
 *   circuitos: así un mismo comprobante puede participar en conciliaciones de tipos distintos.
 */
const resolveCircuitNodeRole = (
  doc: ConciliationNodeInput,
  requirements: ConciliationRequirement[],
  carrierClientIds: Set<number>,
): CircuitNodeRole => {
  if (requirements.some((req) => documentMatchesRequirement(doc, req, carrierClientIds))) return 'requirement';
  if (!resolveConciliationLegRole(doc.documentType)) return 'none';

  const bucket = resolveRequirementBucket(doc.documentType);
  return requirements.some((req) => req.documentType === bucket) ? 'excluded' : 'connector';
};

/**
 * Recorre los circuitos de la compañía para una plantilla y asigna sus requisitos.
 *
 * - Nodos de circuito: documentos que cumplen algún requisito de la plantilla más OC / Remito / Factura
 *   (estos últimos unen el circuito aunque la plantilla no los exija, ej. remitos colgados de una OC).
 * - Los comprobantes sueltos (recibos, NC/ND, OP...) nunca unen dos circuitos.
 */
const evaluateTemplateCircuits = (
  requirements: ConciliationRequirement[],
  docs: ConciliationNodeInput[],
  edges: ConciliationEdgeInput[],
  carrierClientIds: Set<number>,
): TemplateGraphContext => {
  const nodesById = new Map<number, ConciliationNodeInput>();
  const circuitNodeIds = new Set<number>();
  const excludedIds = new Set<number>();
  for (const doc of docs) {
    const id = Number(doc.id);
    if (!Number.isInteger(id)) continue;
    nodesById.set(id, doc);
    const role = resolveCircuitNodeRole(doc, requirements, carrierClientIds);
    if (role === 'requirement' || role === 'connector') circuitNodeIds.add(id);
    if (role === 'excluded') excludedIds.add(id);
  }

  const circuitAdjacency = buildAdjacency(edges, circuitNodeIds);
  const visited = new Set<number>();
  const circuits: TemplateCircuitEvaluation[] = [];
  for (const startId of circuitNodeIds) {
    if (visited.has(startId)) continue;
    const memberIds = collectComponent(startId, circuitAdjacency, visited);
    circuits.push({
      circuitKey: `circuit-${Math.min(...memberIds)}`,
      memberIds,
      ...assignRequirements(memberIds, nodesById, requirements, carrierClientIds),
    });
  }
  return { nodesById, circuitNodeIds, excludedIds, circuits };
};

const buildLegs = (requirements: ConciliationRequirement[], assigned: Map<string, number[]>) =>
  requirements.map((req) => ({
    key: req.key,
    label: req.label,
    documentIds: [...(assigned.get(req.key) ?? [])].sort((a, b) => a - b),
  }));

const assignedCount = (circuit: TemplateCircuitEvaluation) =>
  Array.from(circuit.assigned.values()).reduce((sum, ids) => sum + ids.length, 0);

const matchesStatusFilter = (circuit: TemplateCircuitEvaluation, status: TemplateGroupStatusFilter) => {
  const isComplete = circuit.missingKeys.length === 0;
  // Un documento suelto no es una conciliación "en curso"
  const isInProgress = !isComplete && assignedCount(circuit) >= 2;
  if (status === 'COMPLETE') return isComplete;
  if (status === 'INCOMPLETE') return isInProgress;
  return isComplete || isInProgress;
};

/**
 * Evalúa una plantilla de conciliación sobre el grafo de vínculos de la compañía y devuelve sus
 * legajos (por defecto solo los COMPLETOS), con los comprobantes extra vinculados al circuito.
 */
export const computeTemplateConciliationGroups = (
  requirements: ConciliationRequirement[],
  docs: ConciliationNodeInput[],
  edges: ConciliationEdgeInput[],
  carrierClientIds: Set<number>,
  status: TemplateGroupStatusFilter = 'COMPLETE',
): TemplateConciliationGroup[] => {
  if (!requirements.length) return [];

  const { nodesById, circuitNodeIds, excludedIds, circuits } = evaluateTemplateCircuits(
    requirements,
    docs,
    edges,
    carrierClientIds,
  );
  const fullAdjacency = buildAdjacency(edges, new Set(nodesById.keys()));

  return circuits
    .filter((circuit) => matchesStatusFilter(circuit, status))
    .map(({ circuitKey, memberIds, assigned, missingKeys }) => {
      const coreIds = Array.from(assigned.values()).flat();
      const coreSet = new Set(coreIds);

      // Extras: lo vinculado al circuito sin saltar hacia nodos de otro circuito ni a excluidos
      const extrasVisited = new Set<number>(memberIds);
      const canJoinAsExtra = (next: number) => !circuitNodeIds.has(next) && !excludedIds.has(next);
      const extraIds = memberIds
        .filter((id) => !coreSet.has(id))
        .concat(
          memberIds.flatMap((id) =>
            collectComponent(id, fullAdjacency, extrasVisited, canJoinAsExtra).slice(1),
          ),
        );

      const sortedCore = [...coreIds].sort((a, b) => a - b);
      const sortedExtras = Array.from(new Set(extraIds)).sort((a, b) => a - b);

      return {
        circuitKey,
        coreDocumentIds: sortedCore,
        extraDocumentIds: sortedExtras,
        allDocumentIds: [...sortedCore, ...sortedExtras],
        conciliationDate: latestEdgeDate(edges, new Set(memberIds)),
        legs: buildLegs(requirements, assigned),
        missingKeys: requirements.filter((req) => missingKeys.includes(req.key)).map((req) => req.key),
      };
    });
};

export interface TemplateCircuitMembership {
  circuitKey: string;
  status: 'COMPLETE' | 'INCOMPLETE';
  /** Requisitos que faltan para completar la conciliación (vacío si está completa). */
  missing: Array<{ key: string; label: string }>;
  legs: ConciliationLegIds[];
}

/**
 * Estado de la plantilla para cada documento que ocupa un requisito en un circuito.
 * Un documento suelto (sin vínculos hacia otro requisito) no participa: se considera
 * "sin asociar" en lugar de abrir una conciliación incompleta por cada plantilla.
 */
export const computeTemplateMemberships = (
  requirements: ConciliationRequirement[],
  docs: ConciliationNodeInput[],
  edges: ConciliationEdgeInput[],
  carrierClientIds: Set<number>,
): Map<number, TemplateCircuitMembership> => {
  const memberships = new Map<number, TemplateCircuitMembership>();
  if (!requirements.length) return memberships;

  const { circuits } = evaluateTemplateCircuits(requirements, docs, edges, carrierClientIds);

  for (const circuit of circuits) {
    if (!matchesStatusFilter(circuit, 'ALL')) continue;
    const { circuitKey, assigned, missingKeys } = circuit;
    const assignedIds = Array.from(assigned.values()).flat();

    const membership: TemplateCircuitMembership = {
      circuitKey,
      status: missingKeys.length === 0 ? 'COMPLETE' : 'INCOMPLETE',
      missing: requirements
        .filter((req) => missingKeys.includes(req.key))
        .map((req) => ({ key: req.key, label: req.label })),
      legs: buildLegs(requirements, assigned),
    };
    assignedIds.forEach((id) => memberships.set(id, membership));
  }
  return memberships;
};
