import { Op } from 'sequelize';
import { SecurityAccessLog } from '../models/security-access-log.model';

export interface DbConnectionStats {
  activeDbConnections: number;
  publicDbConnections: number;
}

export type AccessLogSummary = Awaited<
  ReturnType<typeof fetchAccessLogSummary>
>;

/** Resumen de 24 h que acompaña a `/security/access-logs` (sin cursor). */
export async function fetchAccessLogSummary(
  accessLogModel: typeof SecurityAccessLog,
  getDbStats: () => Promise<DbConnectionStats>,
) {
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const recent = { createdAt: { [Op.gte]: since24h } };

  const [
    uniquePublicIps24h,
    uniqueCountries24h,
    failedLogins24h,
    frontendVisits24h,
    apiRejected24h,
    errors4xx24h,
    errors5xx24h,
    dbStats,
  ] = await Promise.all([
    accessLogModel.count({
      where: { ...recent, isPrivateIp: false },
      distinct: true,
      col: 'ipAddress',
    }),
    accessLogModel.count({
      where: {
        ...recent,
        isPrivateIp: false,
        countryCode: { [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: 'LOCAL' }] },
      },
      distinct: true,
      col: 'countryCode',
    }),
    accessLogModel.count({ where: { ...recent, eventType: 'LOGIN_FAILED' } }),
    accessLogModel.count({ where: { ...recent, eventType: 'FRONTEND_VISIT' } }),
    accessLogModel.count({
      where: {
        ...recent,
        [Op.or]: [
          { statusCode: { [Op.in]: [401, 403] } },
          {
            eventType: {
              [Op.in]: [
                'API_REJECTED',
                'LOGIN_BLOCKED_ACTIVE_SESSION',
                'SESSION_REVOKED',
              ],
            },
          },
        ],
      },
    }),
    accessLogModel.count({
      where: { ...recent, statusCode: { [Op.gte]: 400, [Op.lt]: 500 } },
    }),
    accessLogModel.count({
      where: {
        ...recent,
        [Op.or]: [{ statusCode: { [Op.gte]: 500 } }, { statusCode: 0 }],
      },
    }),
    getDbStats(),
  ]);

  return {
    uniquePublicIps24h: Number(uniquePublicIps24h || 0),
    uniqueCountries24h: Number(uniqueCountries24h || 0),
    failedLogins24h: Number(failedLogins24h || 0),
    frontendVisits24h: Number(frontendVisits24h || 0),
    apiRejected24h: Number(apiRejected24h || 0),
    errors4xx24h: Number(errors4xx24h || 0),
    errors5xx24h: Number(errors5xx24h || 0),
    activeDbConnections: dbStats.activeDbConnections,
    publicDbConnections: dbStats.publicDbConnections,
  };
}
