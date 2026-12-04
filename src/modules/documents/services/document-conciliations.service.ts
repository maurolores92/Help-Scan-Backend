import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { Document } from '../document.model';
import { DocumentLink } from '../models/document-link.model';
import { DocumentFormRecord } from '../models/document-form-record.model';
import { Company } from '../../companies/company.model';
import { Client } from '../../clients/client.model';
import {
  buildDocumentUploaderInclude,
  buildDocumentValidatorInclude,
} from '../helpers/document-user-includes.helper';
import { QueryDocumentDto } from '../dto/query-document.dto';
import { buildDocumentSearchWhere } from '../helpers/document-search.helper';
import { computeCompleteConciliationGroups } from '../helpers/purchase-circuit.helper';
import {
  ConciliationGroupItem,
  buildConciliationGroupItems,
} from '../helpers/conciliation-group.helper';
import { DocumentLinksService } from './document-links.service';

export interface PaginatedConciliationsResponse {
  data: ConciliationGroupItem[];
  meta: {
    totalItems: number;
    totalPages: number;
    currentPage: number;
    itemsPerPage: number;
  };
}

/**
 * Servicio dedicado a listar y paginar legajos de Conciliación Completa (`1 fila = 1 circuito 3-vías`),
 * incluyendo los comprobantes extra conciliados (Recibos, NC/ND, Órdenes de Pago) dentro del legajo.
 */
@Injectable()
export class DocumentConciliationsService {
  constructor(
    @InjectModel(Document)
    private readonly documentModel: typeof Document,
    @InjectModel(DocumentLink)
    private readonly documentLinkModel: typeof DocumentLink,
    private readonly documentLinksService: DocumentLinksService,
  ) {}

  private assertValidCompanyScope(companyId?: number | null): number {
    const parsed = Number(companyId);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      throw new ForbiddenException(
        'Acceso denegado: Compañía inválida para consultar conciliaciones.',
      );
    }
    return parsed;
  }

  async findCompleteConciliations(
    companyId: number,
    query: QueryDocumentDto,
    allowedDocumentIds?: Set<number>,
  ): Promise<PaginatedConciliationsResponse> {
    const scopedCompanyId = this.assertValidCompanyScope(companyId);
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 10));

    // 1. Cargar grafo liviano completo de documentos y vínculos de la compañía
    const [allCompanyDocs, allCompanyLinks] = await Promise.all([
      this.documentModel.findAll({
        where: { companyId: scopedCompanyId },
        attributes: [
          'id',
          'documentType',
          'documentNumber',
          'documentDate',
          'fiscalDirection',
        ],
        raw: true,
      }) as unknown as Promise<
        Array<{
          id: number;
          documentType: string | null;
          documentNumber: string | null;
          documentDate: string | null;
          fiscalDirection: string | null;
        }>
      >,
      this.documentLinkModel.findAll({
        where: { companyId: scopedCompanyId },
        attributes: [
          'sourceDocumentId',
          'targetDocumentId',
          'linkType',
          'createdAt',
        ],
        raw: true,
      }) as unknown as Promise<
        Array<{
          sourceDocumentId: number;
          targetDocumentId: number;
          linkType: string;
          createdAt?: Date | string | null;
        }>
      >,
    ]);

    const completeGroups = computeCompleteConciliationGroups(
      allCompanyDocs,
      allCompanyLinks,
    );

    if (completeGroups.length === 0) {
      return {
        data: [],
        meta: {
          totalItems: 0,
          totalPages: 0,
          currentPage: page,
          itemsPerPage: limit,
        },
      };
    }

    // 2. Aplicar filtros de búsqueda/alcance existentes sobre los documentos candidatos
    const allCandidateIds = Array.from(
      new Set<number>(completeGroups.flatMap((g) => g.allDocumentIds)),
    );

    const hasFilterQuery = Boolean(
      query.search ||
        query.status ||
        query.circuitScope ||
        query.fiscalDirection ||
        query.paymentStatus ||
        query.dueFilter ||
        query.source ||
        query.dateFrom ||
        query.dateTo ||
        query.purchaseOrderNumber ||
        query.department ||
        query.documentLetter ||
        query.recipientTaxId ||
        query.clientId ||
        query.userId ||
        query.minAmount !== undefined ||
        query.maxAmount !== undefined,
    );

    let matchedDocIds: Set<number> | null = null;
    if (hasFilterQuery) {
      const searchWhere = buildDocumentSearchWhere(scopedCompanyId, {
        ...query,
        documentType: undefined,
        circuitStatus: undefined,
      });
      const matchedRows = (await this.documentModel.findAll({
        where: {
          [Op.and]: [searchWhere, { id: { [Op.in]: allCandidateIds } }],
        },
        attributes: ['id'],
        raw: true,
      })) as unknown as Array<{ id: number }>;
      matchedDocIds = new Set<number>(matchedRows.map((r) => Number(r.id)));
    }

    // También aislar circuitScope sobre los documentos núcleo para no mezclar compras con ventas
    let circuitScopeIds: Set<number> | null = null;
    if (query.circuitScope) {
      const scopeWhere = buildDocumentSearchWhere(scopedCompanyId, {
        circuitScope: query.circuitScope,
      });
      const scopeRows = (await this.documentModel.findAll({
        where: {
          [Op.and]: [scopeWhere, { id: { [Op.in]: allCandidateIds } }],
        },
        attributes: ['id'],
        raw: true,
      })) as unknown as Array<{ id: number }>;
      circuitScopeIds = new Set<number>(scopeRows.map((r) => Number(r.id)));
    }

    const filteredGroups = completeGroups.filter((group) => {
      if (
        allowedDocumentIds &&
        !group.coreDocumentIds.some((id) => allowedDocumentIds.has(id))
      ) {
        return false;
      }
      if (
        circuitScopeIds &&
        !group.coreDocumentIds.some((id) => circuitScopeIds!.has(id))
      ) {
        return false;
      }
      if (
        matchedDocIds &&
        !group.allDocumentIds.some((id) => matchedDocIds!.has(id))
      ) {
        return false;
      }
      return true;
    });

    if (filteredGroups.length === 0) {
      return {
        data: [],
        meta: {
          totalItems: 0,
          totalPages: 0,
          currentPage: page,
          itemsPerPage: limit,
        },
      };
    }

    // 3. Ordenar grupos por fecha de conciliación DESC antes de paginar
    const dateByDocId = new Map<number, string | null>();
    for (const d of allCompanyDocs) {
      dateByDocId.set(Number(d.id), d.documentDate || null);
    }

    const getGroupSortTimestamp = (g: (typeof filteredGroups)[number]) => {
      if (g.conciliationDate) {
        const ms = new Date(g.conciliationDate).getTime();
        if (!Number.isNaN(ms)) return ms;
      }
      let maxMs = 0;
      for (const id of g.allDocumentIds) {
        const dtStr = dateByDocId.get(id);
        if (!dtStr) continue;
        const ms = new Date(dtStr).getTime();
        if (!Number.isNaN(ms) && ms > maxMs) maxMs = ms;
      }
      return maxMs;
    };

    const sortedGroups = [...filteredGroups].sort((a, b) => {
      const diff = getGroupSortTimestamp(b) - getGroupSortTimestamp(a);
      if (diff !== 0) return diff;
      const maxIdA = Math.max(...a.coreDocumentIds);
      const maxIdB = Math.max(...b.coreDocumentIds);
      return maxIdB - maxIdA;
    });

    const totalItems = sortedGroups.length;
    const offset = (page - 1) * limit;
    const pageGroups = sortedGroups.slice(offset, offset + limit);

    if (pageGroups.length === 0) {
      return {
        data: [],
        meta: {
          totalItems,
          totalPages: Math.ceil(totalItems / limit),
          currentPage: page,
          itemsPerPage: limit,
        },
      };
    }

    // 4. Hidratar y enriquecer únicamente los documentos de la página solicitada
    const pageDocIds = Array.from(
      new Set<number>(pageGroups.flatMap((g) => g.allDocumentIds)),
    );

    const hydratedDocs = await this.documentModel.findAll({
      where: {
        companyId: scopedCompanyId,
        id: { [Op.in]: pageDocIds },
      },
      include: [
        {
          model: Company,
          attributes: ['id', 'name', 'slug', 'legalName', 'tradeName', 'taxId'],
        },
        {
          model: Client,
          as: 'client',
          attributes: ['id', 'name', 'tradeName', 'taxId'],
          required: false,
        },
        {
          model: Client,
          as: 'supplier',
          attributes: ['id', 'name', 'tradeName', 'taxId', 'erpCode'],
          required: false,
        },
        buildDocumentUploaderInclude(),
        buildDocumentValidatorInclude(),
        {
          model: DocumentFormRecord,
          attributes: [
            'id',
            'formSchemaId',
            'documentType',
            'formData',
            'schemaVersion',
            'validatedAt',
          ],
          required: false,
        },
      ],
    });

    const enrichedDocs =
      await this.documentLinksService.enrichDocumentsWithBalances(
        scopedCompanyId,
        hydratedDocs,
      );

    const docsById = new Map<number, any>();
    for (const doc of enrichedDocs) {
      docsById.set(Number(doc.id), doc);
    }

    const data = buildConciliationGroupItems(pageGroups, docsById);

    return {
      data,
      meta: {
        totalItems,
        totalPages: Math.ceil(totalItems / limit),
        currentPage: page,
        itemsPerPage: limit,
      },
    };
  }
}
