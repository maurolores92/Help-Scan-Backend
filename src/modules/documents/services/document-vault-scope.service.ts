import { Injectable, Logger, Optional } from '@nestjs/common';
import { Op, WhereOptions } from 'sequelize';
import { ConciliationEvaluationService } from '../../conciliation-templates/services/conciliation-evaluation.service';

/**
 * Alcance del listado general de la Bóveda: los documentos que ya forman una conciliación
 * completa se muestran aparte (en los botones de cada conciliación), no en "Todos" ni en su tipo.
 */
@Injectable()
export class DocumentVaultScopeService {
  private readonly logger = new Logger(DocumentVaultScopeService.name);

  constructor(
    @Optional()
    private readonly conciliationEvaluation?: ConciliationEvaluationService,
  ) {}

  /** Condición que excluye los documentos con alguna conciliación completa, o `null` si no hay ninguno. */
  async buildCompleteConciliationExclusion(
    companyId: number,
  ): Promise<WhereOptions | null> {
    if (!this.conciliationEvaluation) return null;
    try {
      const ids = await this.conciliationEvaluation.findDocumentIdsByStatus(
        companyId,
        'COMPLETE',
      );
      if (ids.size === 0) return null;
      return { id: { [Op.notIn]: Array.from(ids) } };
    } catch (error) {
      this.logger.warn(
        `No se pudo evaluar conciliaciones completas de la compañía ${companyId}: ${(error as Error).message}`,
      );
      return null;
    }
  }
}
