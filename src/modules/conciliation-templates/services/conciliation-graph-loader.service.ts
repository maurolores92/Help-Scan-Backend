import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Document } from '../../documents/document.model';
import { DocumentLink } from '../../documents/models/document-link.model';
import { Client } from '../../clients/client.model';
import { ConciliationEdgeInput } from '../../documents/helpers/conciliation-template-engine.helper';
import { CompanyConciliationGraph } from './conciliation-evaluation.types';
import { CompanyGraphCache } from '../helpers/company-graph-cache.helper';

/** Vigencia del grafo cacheado; cualquier cambio en documentos, vínculos o proveedores lo descarta antes. */
const GRAPH_CACHE_TTL_MS = 30_000;

const INVALIDATING_HOOKS = [
  'afterCreate',
  'afterUpdate',
  'afterSave',
  'afterDestroy',
  'afterBulkCreate',
  'afterBulkUpdate',
  'afterBulkDestroy',
] as const;

/**
 * Carga el grafo liviano de la compañía (documentos, vínculos y transportistas)
 * con un caché corto que se invalida al escribir en esas tablas.
 */
@Injectable()
export class ConciliationGraphLoaderService implements OnModuleInit {
  private readonly cache = new CompanyGraphCache<CompanyConciliationGraph>(
    GRAPH_CACHE_TTL_MS,
  );

  constructor(
    @InjectModel(Document) private readonly documentModel: typeof Document,
    @InjectModel(DocumentLink)
    private readonly documentLinkModel: typeof DocumentLink,
    @InjectModel(Client) private readonly clientModel: typeof Client,
  ) {}

  onModuleInit(): void {
    const models = [
      this.documentModel,
      this.documentLinkModel,
      this.clientModel,
    ] as any[];
    for (const model of models) {
      for (const hook of INVALIDATING_HOOKS) {
        model.addHook?.(
          hook,
          `conciliation-graph-cache-${hook}`,
          (target: any, options: any) => this.invalidate(target, options),
        );
      }
    }
  }

  load(companyId: number): Promise<CompanyConciliationGraph> {
    return this.cache.get(companyId, () => this.loadFromDatabase(companyId));
  }

  /** Toma la compañía de la fila (o del `where` en operaciones masivas); si no se sabe, vacía todo. */
  private invalidate(target: any, options: any): void {
    const instances = Array.isArray(target) ? target : [target];
    const companyIds = instances
      .map((item) => item?.companyId ?? item?.where?.companyId)
      .concat(options?.where?.companyId)
      .filter((id) => typeof id === 'number' || typeof id === 'string');
    if (companyIds.length === 0) {
      this.cache.invalidate();
      return;
    }
    companyIds.forEach((id) => this.cache.invalidate(Number(id)));
  }

  private async loadFromDatabase(
    companyId: number,
  ): Promise<CompanyConciliationGraph> {
    const [docs, links, carriers] = await Promise.all([
      this.documentModel.findAll({
        where: { companyId },
        attributes: [
          'id',
          'documentType',
          'documentNumber',
          'documentDate',
          'fiscalDirection',
          'clientId',
          'supplierId',
          'status',
        ],
        raw: true,
      }) as unknown as Promise<CompanyConciliationGraph['docs']>,
      this.documentLinkModel.findAll({
        where: { companyId },
        attributes: ['sourceDocumentId', 'targetDocumentId', 'createdAt'],
        raw: true,
      }) as unknown as Promise<ConciliationEdgeInput[]>,
      this.clientModel.findAll({
        where: { companyId, isCarrier: true },
        attributes: ['id'],
        raw: true,
      }) as unknown as Promise<Array<{ id: number }>>,
    ]);

    return {
      docs,
      links,
      carrierClientIds: new Set(carriers.map((c) => Number(c.id))),
    };
  }
}
