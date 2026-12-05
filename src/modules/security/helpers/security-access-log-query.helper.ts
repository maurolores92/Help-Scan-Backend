import { Op } from 'sequelize';
import { QueryAccessLogsDto } from '../dto/security-query.dto';

/** Construye el WHERE de `/security/access-logs` (filtros + cursor opcional `sinceId`). */
export function buildAccessLogsWhere(query: QueryAccessLogsDto): any {
  const where: any = {};
  const andConditions: any[] = [];

  if (query.onlyPublic === 'true') {
    where.isPrivateIp = false;
  }

  const statusGroup = String(query.statusGroup || '')
    .trim()
    .toUpperCase();
  if (statusGroup === 'ERRORS') {
    andConditions.push({
      [Op.or]: [{ statusCode: { [Op.gte]: 400 } }, { statusCode: 0 }],
    });
  } else if (statusGroup === '5XX') {
    andConditions.push({
      [Op.or]: [{ statusCode: { [Op.gte]: 500 } }, { statusCode: 0 }],
    });
  } else if (statusGroup === '4XX') {
    andConditions.push({
      statusCode: { [Op.gte]: 400, [Op.lt]: 500 },
    });
  }

  if (query.countryCode && query.countryCode.trim()) {
    where.countryCode = query.countryCode.trim().toUpperCase();
  }

  if (query.search && query.search.trim()) {
    const term = `%${query.search.trim()}%`;
    andConditions.push({
      [Op.or]: [
        { ipAddress: { [Op.iLike]: term } },
        { path: { [Op.iLike]: term } },
        { usernameAttempted: { [Op.iLike]: term } },
        { details: { [Op.iLike]: term } },
        { countryName: { [Op.iLike]: term } },
        { ispOrg: { [Op.iLike]: term } },
      ],
    });
  }

  if (hasCursor(query)) {
    andConditions.push({ id: { [Op.gt]: Number(query.sinceId) } });
  }

  if (andConditions.length > 0) {
    where[Op.and] = andConditions;
  }

  return where;
}

/** Con cursor se lee en orden ascendente por id para no perder eventos en ráfagas. */
export function buildAccessLogsOrder(
  query: QueryAccessLogsDto,
): Array<[string, string]> {
  if (hasCursor(query)) return [['id', 'ASC']];
  return [
    ['createdAt', 'DESC'],
    ['id', 'DESC'],
  ];
}

export function hasCursor(query: QueryAccessLogsDto): boolean {
  return query.sinceId !== undefined && query.sinceId !== null;
}

export function mapAccessLogRow(row: any) {
  return {
    id: Number(row.id),
    source: row.source,
    eventType: row.eventType,
    ipAddress: row.ipAddress,
    isPrivateIp: Boolean(row.isPrivateIp),
    countryCode: row.countryCode ?? null,
    countryName: row.countryName ?? null,
    region: row.region ?? null,
    city: row.city ?? null,
    ispOrg: row.ispOrg ?? null,
    userAgent: row.userAgent ?? null,
    method: row.method ?? null,
    path: row.path ?? null,
    statusCode:
      row.statusCode !== undefined && row.statusCode !== null
        ? Number(row.statusCode)
        : null,
    usernameAttempted: row.usernameAttempted ?? null,
    details: row.details ?? null,
    createdAt: new Date(row.createdAt || Date.now()).toISOString(),
  };
}
