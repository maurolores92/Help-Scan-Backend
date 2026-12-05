import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { QueryTypes } from 'sequelize';
import { SecurityIpIntelligence } from '../models/security-ip-intelligence.model';
import { BlockIpBridgeDto } from '../dto/block-ip-bridge.dto';
import { normalizeIpAddress } from '../helpers/security-request.helper';
import { SecurityService } from './security.service';

const META_TABLE = 'security_ip_block_meta';
const EXPIRY_SWEEP_MS = 5 * 60 * 1000;
const DEFAULT_ACTOR = 'Monitor VPS';

interface BlockMetaRow {
  ip_address: string;
  blocked_by: string | null;
  expires_at: string | Date | null;
  blocked_at: string | Date;
}

const toIso = (value: unknown): string | null => {
  if (!value) return null;
  const date = new Date(value as string);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

/**
 * La metadata (vencimiento/autor) solo aplica si el bloqueo no fue rehecho después
 * desde el panel de HelpScan: se compara contra `blockedAt` del registro.
 */
export const isMetaCurrent = (
  blockedAt: Date | string | null | undefined,
  meta: BlockMetaRow | undefined,
): boolean => {
  if (!meta || !blockedAt) return false;
  const diff = Math.abs(
    new Date(blockedAt).getTime() - new Date(meta.blocked_at).getTime(),
  );
  return Number.isFinite(diff) && diff < 1000;
};

/**
 * Puente de bloqueo de IPs para HelpCopies Monitor (`/security/ip-blocks`).
 * Reutiliza el bloqueo existente de `security_ip_intelligence` (misma caché,
 * auditoría y notificaciones) y guarda el vencimiento opcional en una tabla aparte.
 */
@Injectable()
export class SecurityIpBlockBridgeService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(SecurityIpBlockBridgeService.name);
  private sweepTimer: NodeJS.Timeout | null = null;
  private metaTableReady = false;

  constructor(
    @InjectModel(SecurityIpIntelligence)
    private readonly ipModel: typeof SecurityIpIntelligence,
    private readonly securityService: SecurityService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (process.env.NODE_ENV === 'test') return;
    await this.ensureMetaTable();
    this.sweepTimer = setInterval(() => {
      void this.releaseExpiredBlocks();
    }, EXPIRY_SWEEP_MS);
    this.sweepTimer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.sweepTimer) clearInterval(this.sweepTimer);
  }

  async listBlocks() {
    const rows = await this.ipModel.findAll({
      where: { isBlocked: true },
      order: [['blockedAt', 'DESC']],
      limit: 500,
      raw: true,
    });
    const metaByIp = await this.loadMeta();

    return {
      data: rows.map((row: any) => {
        const meta = metaByIp.get(row.ipAddress);
        const current = isMetaCurrent(row.blockedAt, meta);
        return {
          id: Number(row.id),
          ipAddress: row.ipAddress,
          reason: row.blockReason ?? null,
          blockedBy: current
            ? (meta?.blocked_by ?? null)
            : row.blockedByUserId
              ? `usuario #${row.blockedByUserId}`
              : null,
          expiresAt: current ? toIso(meta?.expires_at) : null,
          createdAt: toIso(row.blockedAt),
          countryCode: row.countryCode ?? null,
          countryName: row.countryName ?? null,
        };
      }),
    };
  }

  async blockIp(dto: BlockIpBridgeDto) {
    const ip = normalizeIpAddress(dto.ipAddress);
    const actor = dto.blockedBy?.trim() || DEFAULT_ACTOR;
    await this.securityService.toggleIpBlock(
      ip,
      {
        blocked: true,
        reason: dto.reason?.trim() || 'Bloqueada desde Monitor VPS.',
      },
      null,
      undefined,
      actor,
    );

    const record = await this.ipModel.findOne({ where: { ipAddress: ip } });
    const expiresAt = dto.durationHours
      ? new Date(Date.now() + dto.durationHours * 60 * 60 * 1000)
      : null;
    await this.saveMeta(ip, actor, expiresAt, record?.blockedAt ?? new Date());

    return { ok: true, ipAddress: ip, expiresAt: toIso(expiresAt) };
  }

  async unblockIp(rawIp: string) {
    const ip = normalizeIpAddress(rawIp);
    const record = await this.ipModel.findOne({ where: { ipAddress: ip } });
    if (!record || !record.isBlocked) {
      throw new NotFoundException(`La IP ${ip} no está bloqueada.`);
    }
    await this.securityService.toggleIpBlock(
      ip,
      { blocked: false },
      null,
      undefined,
      DEFAULT_ACTOR,
    );
    await this.deleteMeta(ip);
    return { ok: true, ipAddress: ip };
  }

  /** Libera los bloqueos temporales vencidos que no fueron modificados desde HelpScan. */
  async releaseExpiredBlocks(): Promise<number> {
    if (!(await this.ensureMetaTable())) return 0;
    let released = 0;
    try {
      const expired = (await this.ipModel.sequelize!.query(
        `SELECT ip_address, blocked_by, expires_at, blocked_at FROM ${META_TABLE}
         WHERE expires_at IS NOT NULL AND expires_at <= NOW()`,
        { type: QueryTypes.SELECT },
      )) as BlockMetaRow[];

      for (const meta of expired) {
        const record = await this.ipModel.findOne({
          where: { ipAddress: meta.ip_address },
        });
        if (record?.isBlocked && isMetaCurrent(record.blockedAt, meta)) {
          await this.securityService.toggleIpBlock(
            meta.ip_address,
            { blocked: false },
            null,
            undefined,
            `${DEFAULT_ACTOR} (vencimiento)`,
          );
          released += 1;
        }
        await this.deleteMeta(meta.ip_address);
      }
    } catch (err: any) {
      this.logger.warn(
        `No se pudieron liberar bloqueos vencidos: ${err?.message}`,
      );
    }
    return released;
  }

  private async ensureMetaTable(): Promise<boolean> {
    if (this.metaTableReady) return true;
    const db = this.ipModel.sequelize;
    if (!db) return false;
    try {
      await db.query(
        `CREATE TABLE IF NOT EXISTS ${META_TABLE} (
          ip_address VARCHAR(64) PRIMARY KEY,
          blocked_by VARCHAR(120),
          expires_at TIMESTAMPTZ NULL,
          blocked_at TIMESTAMPTZ NOT NULL
        )`,
      );
      this.metaTableReady = true;
    } catch (err: any) {
      this.logger.warn(`No se pudo preparar ${META_TABLE}: ${err?.message}`);
    }
    return this.metaTableReady;
  }

  private async loadMeta(): Promise<Map<string, BlockMetaRow>> {
    if (!(await this.ensureMetaTable())) return new Map();
    try {
      const rows = (await this.ipModel.sequelize!.query(
        `SELECT ip_address, blocked_by, expires_at, blocked_at FROM ${META_TABLE}`,
        { type: QueryTypes.SELECT },
      )) as BlockMetaRow[];
      return new Map(rows.map((r) => [r.ip_address, r]));
    } catch {
      return new Map();
    }
  }

  private async saveMeta(
    ip: string,
    actor: string,
    expiresAt: Date | null,
    blockedAt: Date,
  ) {
    if (!(await this.ensureMetaTable())) return;
    try {
      await this.ipModel.sequelize!.query(
        `INSERT INTO ${META_TABLE} (ip_address, blocked_by, expires_at, blocked_at)
         VALUES (:ip, :actor, :expiresAt, :blockedAt)
         ON CONFLICT (ip_address) DO UPDATE SET
           blocked_by = EXCLUDED.blocked_by,
           expires_at = EXCLUDED.expires_at,
           blocked_at = EXCLUDED.blocked_at`,
        {
          replacements: {
            ip,
            actor: actor.slice(0, 120),
            expiresAt,
            blockedAt,
          },
        },
      );
    } catch (err: any) {
      this.logger.warn(
        `No se pudo guardar el vencimiento del bloqueo de ${ip}: ${err?.message}`,
      );
    }
  }

  private async deleteMeta(ip: string) {
    if (!(await this.ensureMetaTable())) return;
    try {
      await this.ipModel.sequelize!.query(
        `DELETE FROM ${META_TABLE} WHERE ip_address = :ip`,
        {
          replacements: { ip },
        },
      );
    } catch (err: any) {
      this.logger.warn(
        `No se pudo limpiar la metadata de ${ip}: ${err?.message}`,
      );
    }
  }
}
