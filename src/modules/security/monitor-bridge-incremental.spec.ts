jest.mock('@nestjs/schedule', () => ({
  Cron: () => () => undefined,
  CronExpression: { EVERY_DAY_AT_3AM: '0 3 * * *' },
}));

import { NotFoundException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Op } from 'sequelize';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { IS_PUBLIC_KEY } from '../auth/decorators/public.decorator';
import { QueryAccessLogsDto } from './dto/security-query.dto';
import { MonitorBridgeGuard } from './guards/monitor-bridge.guard';
import {
  buildAccessLogsOrder,
  buildAccessLogsWhere,
} from './helpers/security-access-log-query.helper';
import { sanitizeSecurityDetails } from './helpers/security-request.helper';
import { SecurityIpBlockBridgeController } from './security-ip-block-bridge.controller';
import {
  isMetaCurrent,
  SecurityIpBlockBridgeService,
} from './services/security-ip-block-bridge.service';
import { SecurityMonitorBridgeService } from './services/security-monitor-bridge.service';

describe('Monitor bridge incremental (cursor, rol y bloqueo de IPs)', () => {
  afterEach(() => jest.restoreAllMocks());

  describe('QueryAccessLogsDto', () => {
    it('acepta sinceId y skipSummary opcionales y convierte los tipos del query string', () => {
      // Arrange
      const raw = { sinceId: '120', skipSummary: 'true', pageSize: '100' };

      // Act
      const dto = plainToInstance(QueryAccessLogsDto, raw);
      const errors = validateSync(dto, {
        whitelist: true,
        forbidNonWhitelisted: true,
      });

      // Assert
      expect(errors).toHaveLength(0);
      expect(dto.sinceId).toBe(120);
      expect(dto.skipSummary).toBe(true);
    });

    it('rechaza sinceId negativo', () => {
      // Arrange
      const dto = plainToInstance(QueryAccessLogsDto, { sinceId: '-1' });

      // Act
      const errors = validateSync(dto);

      // Assert
      expect(errors.map((e) => e.property)).toContain('sinceId');
    });
  });

  describe('buildAccessLogsWhere / buildAccessLogsOrder', () => {
    it('sin cursor mantiene el orden legacy por fecha descendente', () => {
      // Arrange
      const query = { statusGroup: '5XX' } as QueryAccessLogsDto;

      // Act
      const where = buildAccessLogsWhere(query);
      const order = buildAccessLogsOrder(query);

      // Assert
      expect(order).toEqual([
        ['createdAt', 'DESC'],
        ['id', 'DESC'],
      ]);
      expect(where[Op.and]).toHaveLength(1);
    });

    it('con cursor filtra id > sinceId y ordena por id ascendente', () => {
      // Arrange
      const query = { sinceId: 50 } as QueryAccessLogsDto;

      // Act
      const where = buildAccessLogsWhere(query);
      const order = buildAccessLogsOrder(query);

      // Assert
      expect(order).toEqual([['id', 'ASC']]);
      expect(where[Op.and]).toEqual([{ id: { [Op.gt]: 50 } }]);
    });
  });

  describe('SecurityMonitorBridgeService.getAccessLogs', () => {
    const makeService = () => {
      const accessLogModel = {
        findAndCountAll: jest.fn().mockResolvedValue({
          rows: [
            {
              id: 51,
              source: 'AUTH',
              eventType: 'LOGIN_SUCCESS',
              createdAt: new Date(),
            },
          ],
          count: 1,
        }),
        count: jest.fn().mockResolvedValue(0),
      };
      const service = new SecurityMonitorBridgeService(
        accessLogModel as any,
        {} as any,
      );
      return { service, accessLogModel };
    };

    it('con skipSummary no calcula el resumen ni lo incluye en la respuesta', async () => {
      // Arrange
      const { service, accessLogModel } = makeService();

      // Act
      const result = await service.getAccessLogs({
        sinceId: 50,
        skipSummary: true,
      } as any);

      // Assert
      expect(accessLogModel.count).not.toHaveBeenCalled();
      expect(result.summary).toBeUndefined();
      expect(result.data[0].id).toBe(51);
      expect(accessLogModel.findAndCountAll).toHaveBeenCalledWith(
        expect.objectContaining({ order: [['id', 'ASC']], offset: 0 }),
      );
    });

    it('sin parámetros nuevos conserva el resumen de 24 h', async () => {
      // Arrange
      const { service, accessLogModel } = makeService();

      // Act
      const result = await service.getAccessLogs({} as any);

      // Assert
      expect(accessLogModel.count).toHaveBeenCalledTimes(7);
      expect(result.summary).toEqual(
        expect.objectContaining({ failedLogins24h: 0, activeDbConnections: 0 }),
      );
    });
  });

  describe('sanitizeSecurityDetails con rol', () => {
    it('agrega el rol sin quitar el mensaje', () => {
      // Arrange / Act
      const details = sanitizeSecurityDetails('LOGIN_SUCCESS', null, {
        role: 'company_admin',
      });

      // Assert
      expect(JSON.parse(details!)).toEqual({
        message: 'LOGIN_SUCCESS',
        role: 'company_admin',
      });
    });

    it('sin rol mantiene el formato anterior', () => {
      // Arrange / Act
      const details = sanitizeSecurityDetails('Contraseña incorrecta');

      // Assert
      expect(JSON.parse(details!)).toEqual({
        message: 'Contraseña incorrecta',
      });
    });
  });

  describe('SecurityIpBlockBridgeController', () => {
    it('es @Public() y está protegido por MonitorBridgeGuard', () => {
      // Arrange / Act
      const isPublic = Reflect.getMetadata(
        IS_PUBLIC_KEY,
        SecurityIpBlockBridgeController,
      );
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        SecurityIpBlockBridgeController,
      );

      // Assert
      expect(isPublic).toBe(true);
      expect(guards).toContain(MonitorBridgeGuard);
    });
  });

  describe('SecurityIpBlockBridgeService', () => {
    const makeService = (record: any = null, metaRows: any[] = []) => {
      const sequelize = { query: jest.fn().mockResolvedValue(metaRows) };
      const ipModel = {
        sequelize,
        findOne: jest.fn().mockResolvedValue(record),
        findAll: jest.fn().mockResolvedValue(record ? [record] : []),
      };
      const securityService = {
        toggleIpBlock: jest.fn().mockResolvedValue({}),
      };
      const service = new SecurityIpBlockBridgeService(
        ipModel as any,
        securityService as any,
      );
      return { service, ipModel, securityService, sequelize };
    };

    it('bloquea reutilizando toggleIpBlock con actor del monitor y guarda el vencimiento', async () => {
      // Arrange
      const blockedAt = new Date();
      const { service, securityService, sequelize } = makeService({
        isBlocked: true,
        blockedAt,
      });

      // Act
      const result = await service.blockIp({
        ipAddress: '203.0.113.9',
        reason: 'Fuerza bruta',
        blockedBy: 'monitor:superadmin',
        durationHours: 24,
      });

      // Assert
      expect(securityService.toggleIpBlock).toHaveBeenCalledWith(
        '203.0.113.9',
        { blocked: true, reason: 'Fuerza bruta' },
        null,
        undefined,
        'monitor:superadmin',
      );
      expect(result.expiresAt).not.toBeNull();
      const insert = sequelize.query.mock.calls.find(([sql]) =>
        String(sql).includes('INSERT'),
      );
      expect(insert?.[1].replacements).toEqual(
        expect.objectContaining({ ip: '203.0.113.9', blockedAt }),
      );
    });

    it('al desbloquear una IP que no está bloqueada responde 404', async () => {
      // Arrange
      const { service, securityService } = makeService({ isBlocked: false });

      // Act / Assert
      await expect(service.unblockIp('203.0.113.9')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(securityService.toggleIpBlock).not.toHaveBeenCalled();
    });

    it('lista bloqueos con el contrato del monitor y vencimiento vigente', async () => {
      // Arrange
      const blockedAt = new Date('2026-12-05T10:00:00Z');
      const expiresAt = new Date('2026-12-06T10:00:00Z');
      const { service } = makeService(
        {
          id: 3,
          ipAddress: '203.0.113.9',
          blockReason: 'Escaneo',
          blockedAt,
          blockedByUserId: null,
        },
        [
          {
            ip_address: '203.0.113.9',
            blocked_by: 'monitor:ops',
            expires_at: expiresAt,
            blocked_at: blockedAt,
          },
        ],
      );

      // Act
      const result = await service.listBlocks();

      // Assert
      expect(result.data[0]).toEqual(
        expect.objectContaining({
          ipAddress: '203.0.113.9',
          reason: 'Escaneo',
          blockedBy: 'monitor:ops',
          expiresAt: expiresAt.toISOString(),
          createdAt: blockedAt.toISOString(),
        }),
      );
    });

    it('no libera un bloqueo vencido si fue rehecho desde HelpScan', async () => {
      // Arrange
      const meta = {
        ip_address: '203.0.113.9',
        blocked_by: 'monitor',
        expires_at: new Date(0),
        blocked_at: new Date('2026-12-01T00:00:00Z'),
      };
      const { service, securityService } = makeService(
        { isBlocked: true, blockedAt: new Date('2026-12-04T00:00:00Z') },
        [meta],
      );

      // Act
      const released = await service.releaseExpiredBlocks();

      // Assert
      expect(released).toBe(0);
      expect(securityService.toggleIpBlock).not.toHaveBeenCalled();
    });

    it('libera un bloqueo temporal vencido creado desde el monitor', async () => {
      // Arrange
      const blockedAt = new Date('2026-12-01T00:00:00Z');
      const meta = {
        ip_address: '203.0.113.9',
        blocked_by: 'monitor',
        expires_at: new Date(0),
        blocked_at: blockedAt,
      };
      const { service, securityService } = makeService(
        { isBlocked: true, blockedAt },
        [meta],
      );

      // Act
      const released = await service.releaseExpiredBlocks();

      // Assert
      expect(released).toBe(1);
      expect(securityService.toggleIpBlock).toHaveBeenCalledWith(
        '203.0.113.9',
        { blocked: false },
        null,
        undefined,
        expect.stringContaining('vencimiento'),
      );
    });

    it('isMetaCurrent compara blockedAt con tolerancia de 1 segundo', () => {
      // Arrange
      const meta: any = { blocked_at: '2026-12-05T10:00:00.000Z' };

      // Act / Assert
      expect(isMetaCurrent(new Date('2026-12-05T10:00:00.400Z'), meta)).toBe(
        true,
      );
      expect(isMetaCurrent(new Date('2026-12-05T10:05:00Z'), meta)).toBe(false);
      expect(isMetaCurrent(null, meta)).toBe(false);
    });
  });
});
