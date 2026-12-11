import {
  ConciliationEdgeInput,
  ConciliationNodeInput,
  TemplateConciliationGroup,
} from '../../documents/helpers/conciliation-template-engine.helper';

export type ConciliationMembershipStatus = 'COMPLETE' | 'INCOMPLETE';

export interface ConciliationEvaluationResult {
  /** `null` si no se indicó una conciliación (no se evalúa nada). */
  templateId: number | null;
  groups: TemplateConciliationGroup[];
  /** Fecha del comprobante por id, para ordenar legajos sin fecha de vínculo. */
  documentDateById: Map<number, string | null>;
  /** Legajos completos de Ventas que todavía no validó una persona (vista "Por Aprobar"). */
  pendingApprovalKeys: Set<string>;
}

export interface ConciliationTemplateSummary {
  templateId: number;
  name: string;
  circuitScope: 'purchases' | 'sales';
  /** Legajos completos y aprobados (los de Compras no requieren aprobación). */
  completeCount: number;
  /** Legajos completos de Ventas pendientes de validación humana. */
  pendingApprovalCount: number;
  /** Circuitos en curso: 2+ documentos asociados pero falta algún requisito. */
  incompleteCount: number;
}

export interface ConciliationSummaryOptions {
  /** Solo las conciliaciones de este módulo (Compras o Ventas). */
  circuitScope?: 'purchases' | 'sales';
  /** Solo cuenta los legajos con alguno de estos comprobantes (ej. los de un cliente). */
  documentIds?: Set<number>;
}

/** Conciliación en la que participa un documento, para la columna "Conciliación". */
export interface DocumentConciliationMembership {
  templateId: number;
  templateName: string;
  circuitKey: string;
  status: ConciliationMembershipStatus;
  missing: string[];
  legs: Array<{
    key: string;
    label: string;
    documents: Array<{ id: number; documentNumber: string | null }>;
  }>;
}

export interface CompanyConciliationGraph {
  docs: Array<
    ConciliationNodeInput & {
      documentDate: string | null;
      documentNumber: string | null;
      status: string | null;
    }
  >;
  links: ConciliationEdgeInput[];
  carrierClientIds: Set<number>;
}
