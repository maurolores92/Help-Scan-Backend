import { Logger } from '@nestjs/common';
import { readEnv } from '../../config/env-resolver';

type OriginCallback = (error: Error | null, allow?: boolean) => void;

const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/** "https://App.Example.com/" -> "https://app.example.com" (o null si no es una URL). */
export const normalizeOrigin = (value: string): string | null => {
  try {
    const { origin } = new URL(value.trim());
    return origin === 'null' ? null : origin.toLowerCase();
  } catch {
    return null;
  }
};

/** Orígenes permitidos: `CORS_ORIGINS` (separados por coma) más `FRONTEND_URL`. */
export const resolveAllowedOrigins = (): string[] => {
  const configured = [readEnv('CORS_ORIGINS'), readEnv('FRONTEND_URL')]
    .filter(Boolean)
    .join(',')
    .split(',')
    .map(normalizeOrigin)
    .filter((origin): origin is string => Boolean(origin));
  return [...new Set(configured)];
};

let cachedOrigins: string[] | null = null;
const allowedOrigins = (): string[] =>
  (cachedOrigins ??= resolveAllowedOrigins());

/**
 * Un navegador solo puede llamar a la API desde los dominios propios. Los pedidos sin `Origin`
 * (servidor a servidor: webhooks, Monitor, SFTPGo) no pasan por CORS. Fuera de producción también
 * se acepta localhost. Si no hay orígenes configurados se mantiene abierto (se avisa al iniciar)
 * para no dejar sin servicio a un despliegue que todavía no cargó la variable.
 */
export const isOriginAllowed = (
  origin: string | undefined,
  allowed: string[] = allowedOrigins(),
  production = readEnv('NODE_ENV') === 'production',
): boolean => {
  if (!origin || !allowed.length) return true;
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;
  if (allowed.includes(normalized)) return true;
  return !production && LOCAL_ORIGIN.test(normalized);
};

/** Para `enableCors` y los gateways de socket.io. */
export const corsOriginPolicy = (
  origin: string | undefined,
  callback: OriginCallback,
): void => callback(null, isOriginAllowed(origin));

export const logCorsPolicy = (logger = new Logger('CORS')): void => {
  const origins = allowedOrigins();
  if (!origins.length) {
    logger.error(
      'CORS abierto a cualquier origen: configurá CORS_ORIGINS (y/o FRONTEND_URL) con los dominios del frontend.',
    );
    return;
  }
  logger.log(`CORS permitido para: ${origins.join(', ')}`);
};
