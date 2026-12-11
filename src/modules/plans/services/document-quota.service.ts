import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { col, fn, Transaction } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { Company } from '../../companies/company.model';
import { Document } from '../../documents/document.model';
import { CompanyMonthlyUsage } from '../models/company-monthly-usage.model';
import { loadActiveCompanyWithPlan } from '../helpers/active-company.loader';
import { evaluateMonthlyPageQuota } from '../helpers/page-quota.helper';
import {
  bytesToMegabytes,
  calcStorageMbFromDocuments,
  getCurrentBillingPeriod,
  resolveCompanyEffectiveLimits,
} from '../helpers/quota-calculator.helper';
import { QuotaAlertsService } from './quota-alerts.service';

export interface DocumentQuotaCheck {
  allowed: boolean;
  reason?: string;
}

/**
 * Cupo de carga de documentos. El plan se mide en HOJAS cargadas por mes (no en archivos):
 * un PDF de 300 hojas consume 300. El contador mensual nunca baja al borrar archivos y se
 * reinicia con el período. Además se controla el espacio en disco (MB).
 */
@Injectable()
export class DocumentQuotaService {
  constructor(
    @InjectModel(Company) private readonly companyModel: typeof Company,
    @InjectModel(Document) private readonly documentModel: typeof Document,
    @InjectModel(CompanyMonthlyUsage)
    private readonly monthlyUsageModel: typeof CompanyMonthlyUsage,
    private readonly sequelize: Sequelize,
    private readonly quotaAlerts: QuotaAlertsService,
  ) {}

  /**
   * Evalúa si se puede guardar un archivo. `incomingPages = 0` indica que no son hojas nuevas
   * (p. ej. documentos generados a partir de hojas ya contabilizadas): solo se controla el disco.
   */
  async checkDocumentQuota(
    companyId: number,
    incomingFileSizeBytes: number,
    incomingPages: number = 1,
    transaction?: Transaction,
  ): Promise<DocumentQuotaCheck> {
    const company = await loadActiveCompanyWithPlan(this.companyModel, companyId, transaction);
    const limits = resolveCompanyEffectiveLimits(company);
    const period = getCurrentBillingPeriod();

    const usage = await this.monthlyUsageModel.findOne({
      where: { companyId, period },
      attributes: ['pagesCount'],
      transaction,
    });
    const usedPages = Number(usage?.pagesCount ?? 0);
    const pageCheck = evaluateMonthlyPageQuota({ usedPages, incomingPages, maxPages: limits.maxPages, period });
    if (!pageCheck.allowed) return pageCheck;

    const currentBytes = await this.sumStoredBytes(companyId, transaction);
    const projectedMb = bytesToMegabytes(currentBytes + incomingFileSizeBytes);
    const effectiveStorageMb = limits.maxStorageMb ?? calcStorageMbFromDocuments(limits.maxPages);

    if (effectiveStorageMb !== null && projectedMb > effectiveStorageMb) {
      return {
        allowed: false,
        reason: `El archivo supera la cuota de almacenamiento disponible de su plan (${bytesToMegabytes(currentBytes)} MB usados de ${effectiveStorageMb} MB).`,
      };
    }

    if (limits.maxPages !== null && incomingPages > 0) {
      await this.quotaAlerts.emitWarningIfNearThreshold(
        companyId,
        'hojas del mes',
        usedPages + incomingPages,
        limits.maxPages,
        usedPages,
      );
    }
    if (effectiveStorageMb !== null) {
      await this.quotaAlerts.emitWarningIfNearThreshold(
        companyId,
        'almacenamiento (MB)',
        projectedMb,
        effectiveStorageMb,
      );
    }

    return { allowed: true };
  }

  async assertCanStoreDocument(
    companyId: number,
    incomingFileSizeBytes: number,
    incomingPages: number = 1,
    transaction?: Transaction,
  ): Promise<void> {
    const check = await this.checkDocumentQuota(companyId, incomingFileSizeBytes, incomingPages, transaction);
    if (check.allowed) return;

    await this.quotaAlerts.notifyQuotaExceeded(companyId, check.reason!);
    throw new BadRequestException(check.reason);
  }

  /**
   * Suma las hojas cargadas al consumo del mes y al odómetro histórico de la compañía.
   * Ninguno de los dos disminuye al eliminar archivos.
   */
  async recordPagesUploaded(companyId: number, pageCount: number): Promise<void> {
    if (!pageCount || pageCount <= 0) return;
    const period = getCurrentBillingPeriod();
    const transaction = await this.sequelize.transaction();

    try {
      const [usage] = await this.monthlyUsageModel.findOrCreate({
        where: { companyId, period },
        defaults: {
          companyId,
          period,
          aiQueriesCount: 0,
          aiDocumentsProcessed: 0,
          tokensUsed: 0,
          pagesCount: 0,
        },
        transaction,
      });

      await usage.increment({ pagesCount: pageCount }, { transaction });
      await this.companyModel.increment(
        { totalPagesUploaded: pageCount },
        { where: { id: companyId }, transaction },
      );

      await transaction.commit();
    } catch {
      await transaction.rollback();
    }
  }

  private async sumStoredBytes(companyId: number, transaction?: Transaction): Promise<number> {
    const [aggregate] = (await this.documentModel.findAll({
      attributes: [[fn('COALESCE', fn('SUM', col('file_size')), 0), 'totalBytes']],
      where: { companyId },
      raw: true,
      transaction,
    })) as unknown as Array<{ totalBytes?: string | number }>;

    return Number(aggregate?.totalBytes || 0);
  }
}
