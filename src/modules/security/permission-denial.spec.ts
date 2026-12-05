jest.mock('@nestjs/schedule', () => ({
  Cron: () => () => undefined,
  CronExpression: { EVERY_DAY_AT_3AM: '0 3 * * *' },
}));

import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import {
  PERMISSION_DENIED_EVENT,
  SecurityPermissionDenialRecorder,
} from './services/security-permission-denial.recorder';

describe('Registro de accesos sin permiso (PERMISSION_DENIED)', () => {
  const buildContext = (user: any, request: any = {}) => {
    const req = { user, ...request };
    return {
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => req }),
    } as any;
  };

  const buildGuard = (required: string[] = ['documents.delete']) => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(required),
    } as unknown as Reflector;
    return new PermissionsGuard(reflector);
  };

  afterEach(() => PermissionsGuard.setDenialRecorder(null));

  describe('PermissionsGuard', () => {
    it('sin recorder registrado deniega igual que antes', () => {
      // Arrange
      const guard = buildGuard();
      const context = buildContext({ role: 'operator', permissions: [] });

      // Act / Assert
      expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
    });

    it('notifica al recorder y luego deniega con 403', () => {
      // Arrange
      const guard = buildGuard();
      const recorder = jest.fn();
      PermissionsGuard.setDenialRecorder(recorder);
      const user = { username: 'lucia', role: 'operator', permissions: [] };

      // Act / Assert
      expect(() => guard.canActivate(buildContext(user))).toThrow(
        ForbiddenException,
      );
      expect(recorder).toHaveBeenCalledWith(
        expect.objectContaining({
          user,
          requiredPermissions: ['documents.delete'],
        }),
      );
    });

    it('si el recorder falla, la respuesta sigue siendo 403', () => {
      // Arrange
      const guard = buildGuard();
      PermissionsGuard.setDenialRecorder(() => {
        throw new Error('db caída');
      });

      // Act / Assert
      expect(() =>
        guard.canActivate(buildContext({ role: 'operator', permissions: [] })),
      ).toThrow(ForbiddenException);
    });

    it('no registra nada cuando el usuario tiene el permiso', () => {
      // Arrange
      const guard = buildGuard();
      const recorder = jest.fn();
      PermissionsGuard.setDenialRecorder(recorder);
      const context = buildContext({
        role: 'operator',
        permissions: ['documents.delete'],
      });

      // Act
      const allowed = guard.canActivate(context);

      // Assert
      expect(allowed).toBe(true);
      expect(recorder).not.toHaveBeenCalled();
    });
  });

  describe('SecurityPermissionDenialRecorder', () => {
    it('registra PERMISSION_DENIED en el access log sin statusCode ni query string', () => {
      // Arrange
      const monitorBridge = {
        recordAccessLog: jest.fn().mockResolvedValue(undefined),
      };
      const recorder = new SecurityPermissionDenialRecorder(
        monitorBridge as any,
      );
      const request = {
        method: 'DELETE',
        originalUrl: '/api/documents/9?token=abc',
        headers: { 'user-agent': 'jest', 'x-forwarded-for': '203.0.113.7' },
        socket: { remoteAddress: '10.0.0.1' },
      };

      // Act
      recorder.record({
        request,
        user: { username: 'lucia', role: 'operator' },
        requiredPermissions: ['documents.delete'],
      });

      // Assert
      expect(monitorBridge.recordAccessLog).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: PERMISSION_DENIED_EVENT,
          method: 'DELETE',
          path: '/api/documents/9',
          statusCode: null,
          usernameAttempted: 'lucia',
          role: 'operator',
        }),
      );
    });

    it('se registra en el guard al iniciar el módulo y se quita al destruirlo', () => {
      // Arrange
      const monitorBridge = {
        recordAccessLog: jest.fn().mockResolvedValue(undefined),
      };
      const recorder = new SecurityPermissionDenialRecorder(
        monitorBridge as any,
      );
      const guard = buildGuard();
      const context = buildContext(
        { username: 'x', permissions: [] },
        { headers: {} },
      );

      // Act
      recorder.onModuleInit();
      expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
      recorder.onModuleDestroy();
      expect(() => guard.canActivate(context)).toThrow(ForbiddenException);

      // Assert
      expect(monitorBridge.recordAccessLog).toHaveBeenCalledTimes(1);
    });
  });
});
