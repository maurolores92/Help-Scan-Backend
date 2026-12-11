import { Injectable } from '@nestjs/common';
import { NotificationsService } from '../../notifications/notifications.service';

const WARNING_THRESHOLD_PERCENT = 85;

/**
 * Avisos de consumo del plan: cupo agotado y cupo próximo al límite (85%).
 */
@Injectable()
export class QuotaAlertsService {
  constructor(private readonly notificationsService: NotificationsService) {}

  async notifyQuotaExceeded(companyId: number, detailMessage: string): Promise<void> {
    await this.notificationsService.dispatch({
      type: 'company.quota_exceeded',
      title: '🛑 Límite de plan alcanzado',
      body: detailMessage,
      companyId,
    });
  }

  /**
   * Avisa una sola vez, cuando el consumo cruza el umbral: de `previousValue` (por defecto,
   * una unidad menos) a `projectedValue`.
   */
  async emitWarningIfNearThreshold(
    companyId: number,
    resourceLabel: string,
    projectedValue: number,
    maxLimit: number,
    previousValue: number = projectedValue - 1,
  ): Promise<void> {
    if (maxLimit <= 0) return;
    const prevPct = Math.round((previousValue / maxLimit) * 100);
    const nextPct = Math.round((projectedValue / maxLimit) * 100);
    if (prevPct >= WARNING_THRESHOLD_PERCENT || nextPct < WARNING_THRESHOLD_PERCENT || nextPct >= 100) return;

    await this.notificationsService.dispatch({
      type: 'company.quota_warning',
      title: '⚡ Cupo próximo al límite',
      body: `El consumo de ${resourceLabel} alcanzó el ${nextPct}% de su plan (${projectedValue} de ${maxLimit}).`,
      companyId,
    });
  }
}
