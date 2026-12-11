import { Injectable } from '@nestjs/common';
import {
  computeTemplateConciliationGroups,
  computeTemplateMemberships,
  TemplateGroupStatusFilter,
} from '../../documents/helpers/conciliation-template-engine.helper';
import { ConciliationTemplatesService } from '../conciliation-templates.service';
import { isGroupPendingApproval } from '../helpers/conciliation-approval.helper';
import { ConciliationCircuitScope } from '../conciliation-requirement.types';
import { ConciliationGraphLoaderService } from './conciliation-graph-loader.service';
import {
  CompanyConciliationGraph,
  ConciliationEvaluationResult,
  ConciliationMembershipStatus,
  ConciliationSummaryOptions,
  ConciliationTemplateSummary,
  DocumentConciliationMembership,
} from './conciliation-evaluation.types';

/**
 * Carga el grafo liviano de la compañía (documentos, vínculos y proveedores transportistas)
 * y evalúa sobre él las plantillas de conciliación.
 */
@Injectable()
export class ConciliationEvaluationService {
  constructor(
    private readonly templatesService: ConciliationTemplatesService,
    private readonly graphLoader: ConciliationGraphLoaderService,
  ) {}

  /** Legajos de la plantilla pedida en el estado pedido (sin plantilla, el resultado está vacío). */
  async evaluate(
    companyId: number,
    templateId?: number,
    status: TemplateGroupStatusFilter = 'COMPLETE',
  ): Promise<ConciliationEvaluationResult> {
    const [template, graph] = await Promise.all([
      this.templatesService.resolveForCompany(companyId, templateId),
      this.graphLoader.load(companyId),
    ]);
    if (!template) {
      return {
        templateId: null,
        groups: [],
        documentDateById: new Map(),
        pendingApprovalKeys: new Set(),
      };
    }
    const groups = computeTemplateConciliationGroups(
      template.requirements,
      graph.docs,
      graph.links,
      graph.carrierClientIds,
      status,
    );
    const isPending = this.buildPendingApprovalCheck(
      graph,
      template.circuitScope,
    );

    return {
      templateId: template.id,
      groups,
      documentDateById: new Map(
        graph.docs.map((d) => [Number(d.id), d.documentDate || null]),
      ),
      pendingApprovalKeys: new Set(
        groups
          .filter((g) => g.missingKeys.length === 0 && isPending(g))
          .map((g) => g.circuitKey),
      ),
    };
  }

  /**
   * Por cada conciliación activa (solo las del módulo pedido, si se indica): legajos completos
   * (aprobados), por aprobar y en curso.
   */
  async summarize(
    companyId: number,
    options: ConciliationSummaryOptions = {},
  ): Promise<ConciliationTemplateSummary[]> {
    const [allTemplates, graph] = await Promise.all([
      this.templatesService.findByCompany(companyId, true),
      this.graphLoader.load(companyId),
    ]);
    const templates = options.circuitScope
      ? allTemplates.filter((t) => t.circuitScope === options.circuitScope)
      : allTemplates;
    const isInScope = (id: number) =>
      !options.documentIds || options.documentIds.has(id);

    return templates.map((template) => {
      const isPending = this.buildPendingApprovalCheck(
        graph,
        template.circuitScope,
      );
      const groups = computeTemplateConciliationGroups(
        template.requirements,
        graph.docs,
        graph.links,
        graph.carrierClientIds,
        'ALL',
      );
      const scopedGroups = groups.filter((g) =>
        g.coreDocumentIds.some(isInScope),
      );
      const completeGroups = scopedGroups.filter(
        (g) => g.missingKeys.length === 0,
      );
      const pendingApprovalCount = completeGroups.filter(isPending).length;
      return {
        templateId: template.id,
        name: template.name,
        circuitScope: template.circuitScope,
        completeCount: completeGroups.length - pendingApprovalCount,
        pendingApprovalCount,
        incompleteCount: scopedGroups.length - completeGroups.length,
      };
    });
  }

  /**
   * Todas las conciliaciones activas en las que participa cada documento de la compañía
   * (completas primero). Los documentos sin conciliación no figuran en el mapa.
   */
  async evaluateMemberships(
    companyId: number,
  ): Promise<Map<number, DocumentConciliationMembership[]>> {
    const [templates, graph] = await Promise.all([
      this.templatesService.findByCompany(companyId, true),
      this.graphLoader.load(companyId),
    ]);
    const numberById = new Map(
      graph.docs.map((d) => [Number(d.id), d.documentNumber || null]),
    );
    const result = new Map<number, DocumentConciliationMembership[]>();

    for (const template of templates) {
      const memberships = computeTemplateMemberships(
        template.requirements,
        graph.docs,
        graph.links,
        graph.carrierClientIds,
      );
      for (const [documentId, membership] of memberships) {
        const list = result.get(documentId) ?? [];
        list.push({
          templateId: template.id,
          templateName: template.name,
          circuitKey: membership.circuitKey,
          status: membership.status,
          missing: membership.missing.map((req) => req.label),
          legs: membership.legs.map((leg) => ({
            key: leg.key,
            label: leg.label,
            documents: leg.documentIds.map((id) => ({
              id,
              documentNumber: numberById.get(id) ?? null,
            })),
          })),
        });
        result.set(documentId, list);
      }
    }

    for (const list of result.values()) {
      list.sort(
        (a, b) =>
          Number(a.status !== 'COMPLETE') - Number(b.status !== 'COMPLETE'),
      );
    }
    return result;
  }

  /**
   * Ids de documentos con alguna conciliación en el estado pedido (opcionalmente de una plantilla).
   * "Incompleta" excluye a los que ya completaron alguna conciliación.
   */
  async findDocumentIdsByStatus(
    companyId: number,
    status: ConciliationMembershipStatus,
    templateId?: number,
  ): Promise<Set<number>> {
    const memberships = await this.evaluateMemberships(companyId);
    const ids = new Set<number>();
    for (const [documentId, list] of memberships) {
      const relevant = templateId
        ? list.filter((m) => m.templateId === templateId)
        : list;
      if (resolveOverallConciliationStatus(relevant) === status)
        ids.add(documentId);
    }
    return ids;
  }

  /**
   * Resumen de estados para los facets del listado: legajos completos distintos (por plantilla)
   * y documentos que solo tienen conciliaciones incompletas, dentro de `documentIds`.
   */
  async countStatuses(
    companyId: number,
    documentIds: Set<number>,
  ): Promise<{ complete: number; incomplete: number }> {
    const memberships = await this.evaluateMemberships(companyId);
    const completeKeys = new Set<string>();
    let incomplete = 0;
    for (const [documentId, list] of memberships) {
      if (!documentIds.has(documentId)) continue;
      list
        .filter((m) => m.status === 'COMPLETE')
        .forEach((m) => completeKeys.add(`${m.templateId}:${m.circuitKey}`));
      if (resolveOverallConciliationStatus(list) === 'INCOMPLETE') incomplete++;
    }
    return { complete: completeKeys.size, incomplete };
  }

  private buildPendingApprovalCheck(
    graph: CompanyConciliationGraph,
    circuitScope: ConciliationCircuitScope,
  ) {
    const statusById = new Map(
      graph.docs.map((d) => [Number(d.id), d.status ?? null]),
    );
    const requiresApproval = circuitScope === 'sales';
    return (group: { allDocumentIds: number[] }) =>
      isGroupPendingApproval(group, requiresApproval, statusById);
  }
}

/** Estado global de un documento: completo si cerró alguna conciliación, incompleto si solo participa. */
export const resolveOverallConciliationStatus = (
  memberships: DocumentConciliationMembership[] | undefined,
): ConciliationMembershipStatus | null => {
  if (!memberships || memberships.length === 0) return null;
  return memberships.some((m) => m.status === 'COMPLETE')
    ? 'COMPLETE'
    : 'INCOMPLETE';
};
