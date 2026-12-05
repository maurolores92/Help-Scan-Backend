import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  PermissionDenial,
  PermissionsGuard,
} from '../../auth/guards/permissions.guard';
import { extractClientIp } from '../helpers/security-request.helper';
import { SecurityMonitorBridgeService } from './security-monitor-bridge.service';

export const PERMISSION_DENIED_EVENT = 'PERMISSION_DENIED';

/**
 * Registra en `security_access_logs` cada acceso denegado por `PermissionsGuard`
 * como `PERMISSION_DENIED`, para que HelpCopies Monitor detecte ráfagas de
 * usuarios intentando acceder a recursos sin permiso.
 *
 * `statusCode` queda en null a propósito: el 403 ya se registra como
 * `API_REJECTED` y así no se duplica en los contadores de 4xx.
 */
@Injectable()
export class SecurityPermissionDenialRecorder
  implements OnModuleInit, OnModuleDestroy
{
  constructor(private readonly monitorBridge: SecurityMonitorBridgeService) {}

  onModuleInit(): void {
    PermissionsGuard.setDenialRecorder((denial) => this.record(denial));
  }

  onModuleDestroy(): void {
    PermissionsGuard.setDenialRecorder(null);
  }

  record({ request, user, requiredPermissions }: PermissionDenial): void {
    const path = String(request?.originalUrl || request?.url || '').split(
      '?',
    )[0];
    void this.monitorBridge.recordAccessLog({
      source: 'BACKEND',
      eventType: PERMISSION_DENIED_EVENT,
      ipAddress: extractClientIp(request),
      userAgent: request?.headers?.['user-agent'] || null,
      method: request?.method || null,
      path: path || null,
      statusCode: null,
      usernameAttempted: user?.username || user?.email || null,
      message: `Permiso requerido: ${requiredPermissions.join(' | ')}`,
      role:
        typeof user?.role === 'string' ? user.role : user?.role?.slug || null,
    });
  }
}
