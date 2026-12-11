import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op, Transaction } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { CompanyMonthlyUsage } from '../models/company-monthly-usage.model';
import { Company } from '../../companies/company.model';
import { Users, UserStatus } from '../../users/users.model';
import { AuditService } from '../../audit/audit.service';
import { AuditAction } from '../../audit/audit.model';
import { CompanyQuotaSummaryService } from './company-quota-summary.service';
import {
  CompanyQuotaSummary,
  getCurrentBillingPeriod,
  resolveCompanyEffectiveLimits,
} from '../helpers/quota-calculator.helper';
import { loadActiveCompanyWithPlan } from '../helpers/active-company.loader';
import { DocumentQuotaCheck, DocumentQuotaService } from './document-quota.service';
import { QuotaAlertsService } from './quota-alerts.service';

/**
 * Servicio transversal encargado de aplicar límites de usuarios, hojas mensuales/storage
 * y consultas mensuales de IA por compañía, delegando resúmenes a `CompanyQuotaSummaryService`.
 */
@Injectable()
export class TenantQuotasService {
  constructor(
    @InjectModel(Company) private readonly companyModel: typeof Company,
    @InjectModel(Users) private readonly userModel: typeof Users,
    @InjectModel(CompanyMonthlyUsage)
    private readonly monthlyUsageModel: typeof CompanyMonthlyUsage,
    private readonly sequelize: Sequelize,
    private readonly auditService: AuditService,
    private readonly quotaSummaryService: CompanyQuotaSummaryService,
    private readonly documentQuota: DocumentQuotaService,
    private readonly quotaAlerts: QuotaAlertsService,
  ) {}

  async getCompanyQuotaSummary(companyId: number): Promise<CompanyQuotaSummary> {
    return this.quotaSummaryService.getCompanyQuotaSummary(companyId);
  }

  async getBatchQuotaSummaries(companies: Company[]): Promise<Map<number, CompanyQuotaSummary>> {
    return this.quotaSummaryService.getBatchQuotaSummaries(companies);
  }

  /**
   * Valida que la compañía esté activa y no haya alcanzado su tope de usuarios activos.
   */
  async assertCanCreateOrActivateUser(companyId: number, transaction?: Transaction): Promise<void> {
    const company = await this.loadActiveCompanyWithPlan(companyId, transaction);
    const limits = resolveCompanyEffectiveLimits(company);
    if (limits.maxUsers === null) return;

    const currentActiveUsers = await this.userModel.count({
      where: { companyId, status: { [Op.ne]: UserStatus.INACTIVE } },
      transaction,
    });

    if (currentActiveUsers >= limits.maxUsers) {
      throw new BadRequestException(
        `La compañía '${company.name}' ha alcanzado el límite máximo de usuarios permitidos (${limits.maxUsers}). Actualice su plan para agregar más usuarios.`,
      );
    }

    await this.quotaAlerts.emitWarningIfNearThreshold(companyId, 'usuarios', currentActiveUsers + 1, limits.maxUsers);
  }

  /** Cupo de carga medido en hojas por mes y espacio en disco: ver `DocumentQuotaService`. */
  checkDocumentQuota(
    companyId: number,
    incomingFileSizeBytes: number,
    incomingPages: number = 1,
    transaction?: Transaction,
  ): Promise<DocumentQuotaCheck> {
    return this.documentQuota.checkDocumentQuota(companyId, incomingFileSizeBytes, incomingPages, transaction);
  }

  assertCanStoreDocument(
    companyId: number,
    incomingFileSizeBytes: number,
    incomingPages: number = 1,
    transaction?: Transaction,
  ): Promise<void> {
    return this.documentQuota.assertCanStoreDocument(companyId, incomingFileSizeBytes, incomingPages, transaction);
  }

  /** Suma hojas al consumo mensual y al odómetro histórico (nunca disminuyen). */
  recordPagesUploaded(companyId: number, pageCount: number): Promise<void> {
    return this.documentQuota.recordPagesUploaded(companyId, pageCount);
  }

  /**
   * Verifica disponibilidad de consultas de Chat IA en el período mensual vigente ('YYYY-MM').
   */
  async assertCanExecuteAiQuery(companyId: number): Promise<void> {
    const company = await this.loadActiveCompanyWithPlan(companyId);
    const limits = resolveCompanyEffectiveLimits(company);
    if (limits.maxAiQueriesMonthly === null) return;
    if (limits.maxAiQueriesMonthly <= 0) {
      throw new ForbiddenException('Su plan actual no incluye consultas a la Inteligencia Artificial.');
    }

    const period = getCurrentBillingPeriod();
    const usage = await this.monthlyUsageModel.findOne({ where: { companyId, period } });
    const usedQueries = usage?.aiQueriesCount ?? 0;

    if (usedQueries >= limits.maxAiQueriesMonthly) {
      const msg = `Se alcanzó el límite mensual de consultas a la IA (${limits.maxAiQueriesMonthly} consultas en ${period}).`;
      await this.notifyQuotaExceeded(companyId, msg);
      throw new ForbiddenException(msg);
    }
  }

  /**
   * Registra e incrementa atómicamente una consulta conversacional al Chat IA en el mes actual.
   */
  async consumeAiQuery(
    companyId: number,
    options: { tokensUsed?: number; isDocumentExtraction?: boolean; actorUserId?: number } = {},
  ): Promise<CompanyMonthlyUsage> {
    await this.assertCanExecuteAiQuery(companyId);
    const period = getCurrentBillingPeriod();
    const transaction = await this.sequelize.transaction();

    try {
      const [usage] = await this.monthlyUsageModel.findOrCreate({
        where: { companyId, period },
        defaults: { companyId, period, aiQueriesCount: 0, aiDocumentsProcessed: 0, tokensUsed: 0 },
        transaction,
      });

      await usage.increment(
        {
          aiQueriesCount: 1,
          aiDocumentsProcessed: options.isDocumentExtraction ? 1 : 0,
          tokensUsed: options.tokensUsed ?? 0,
        },
        { transaction },
      );

      await usage.reload({ transaction });
      await transaction.commit();

      const company = await this.loadActiveCompanyWithPlan(companyId);
      const limits = resolveCompanyEffectiveLimits(company);
      if (limits.maxAiQueriesMonthly !== null) {
        await this.quotaAlerts.emitWarningIfNearThreshold(
          companyId,
          'consultas mensuales de IA',
          usage.aiQueriesCount,
          limits.maxAiQueriesMonthly,
        );
      }

      if (options.actorUserId) {
        await this.auditService.log({
          action: AuditAction.AI_QUERY,
          entity: 'Company',
          entityId: companyId,
          companyId,
          userId: options.actorUserId,
          payload: { period, aiQueriesCount: usage.aiQueriesCount, tokensUsed: options.tokensUsed ?? 0 },
        });
      }

      return usage;
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  /**
   * Contabiliza la extracción automática de un documento PDF en `aiDocumentsProcessed`
   * sin descontar consultas del cupo de Chat IA (`maxAiQueriesMonthly`).
   */
  async recordDocumentAiProcessing(
    companyId: number,
    options: { tokensUsed?: number } = {},
  ): Promise<CompanyMonthlyUsage> {
    const period = getCurrentBillingPeriod();
    const transaction = await this.sequelize.transaction();
    try {
      const [usage] = await this.monthlyUsageModel.findOrCreate({
        where: { companyId, period },
        defaults: { companyId, period, aiQueriesCount: 0, aiDocumentsProcessed: 0, tokensUsed: 0 },
        transaction,
      });

      await usage.increment(
        { aiDocumentsProcessed: 1, tokensUsed: options.tokensUsed ?? 0 },
        { transaction },
      );

      await this.companyModel.increment(
        { totalDocumentsProcessed: 1 },
        { where: { id: companyId }, transaction },
      );

      await usage.reload({ transaction });
      await transaction.commit();
      return usage;
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  notifyQuotaExceeded(companyId: number, detailMessage: string): Promise<void> {
    return this.quotaAlerts.notifyQuotaExceeded(companyId, detailMessage);
  }

  private loadActiveCompanyWithPlan(companyId: number, transaction?: Transaction): Promise<Company> {
    return loadActiveCompanyWithPlan(this.companyModel, companyId, transaction);
  }
}
