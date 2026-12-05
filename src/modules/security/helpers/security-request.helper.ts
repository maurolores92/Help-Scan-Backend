import { isIP } from 'net';
import { isCloudflareIp } from './cloudflare-ip-ranges';

const SENSITIVE_KEY_FRAGMENTS = [
  'password',
  'passwd',
  'secret',
  'token',
  'authorization',
  'cookie',
  'apikey',
  'api_key',
  'jwt',
  'creditcard',
];

/**
 * Normaliza direcciones IP (remueve prefijo IPv6-mapped `::ffff:` y puertos).
 */
export function normalizeIpAddress(raw?: string | null): string {
  let value = String(raw || '').trim();
  if (!value) return '127.0.0.1';

  if (value.includes(',')) {
    value = value.split(',')[0].trim();
  }

  if (value.startsWith('::ffff:')) {
    value = value.slice(7);
  }

  if (value === '::1') {
    return '127.0.0.1';
  }

  // IPv6 con corchetes y puerto (ej: [2800:810::1]:54321)
  const ipv6BracketMatch = value.match(/^\[([^\]]+)\](?::\d+)?$/);
  if (ipv6BracketMatch) {
    value = ipv6BracketMatch[1];
    if (value.startsWith('::ffff:')) {
      value = value.slice(7);
    }
  }

  // IPv4 con puerto (ej: 190.18.10.2:54321)
  const ipv4PortMatch = value.match(/^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/);
  if (ipv4PortMatch) {
    value = ipv4PortMatch[1];
  }

  return value.slice(0, 64) || '127.0.0.1';
}

/**
 * Determina si una IP pertenece a un rango local, loopback o privado RFC1918.
 */
export function isPrivateOrLocalIp(rawIp?: string | null): boolean {
  const ip = normalizeIpAddress(rawIp).toLowerCase();
  if (
    ip === '127.0.0.1' ||
    ip.startsWith('127.') ||
    ip === '::1' ||
    ip === 'localhost' ||
    ip === '0.0.0.0'
  ) {
    return true;
  }
  if (
    ip.startsWith('10.') ||
    ip.startsWith('192.168.') ||
    ip.startsWith('169.254.') ||
    ip.startsWith('fc') ||
    ip.startsWith('fd') ||
    ip.startsWith('fe80:')
  ) {
    return true;
  }
  const match172 = ip.match(/^172\.(\d{1,3})\./);
  if (match172) {
    const secondOctet = Number(match172[1]);
    if (secondOctet >= 16 && secondOctet <= 31) {
      return true;
    }
  }
  return false;
}

function splitHeaderValues(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.flatMap((entry) => splitHeaderValues(entry));
  }
  if (typeof raw !== 'string') return [];
  return raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

function parseForwardedHeader(raw: unknown): string[] {
  const entries = splitHeaderValues(raw);
  const ips: string[] = [];
  for (const entry of entries) {
    const match = entry.match(/for=(?:"?\[?([^;\],"]+)\]?"?)/i);
    if (match?.[1]) {
      ips.push(match[1].trim());
    }
  }
  return ips;
}

export interface ResolvedClientIp {
  ip: string;
  /** true solo si el salto público más cercano es Cloudflare (sus headers cf-* son confiables). */
  viaCloudflare: boolean;
}

/**
 * Resuelve la IP real del cliente sin confiar en headers que el propio cliente puede falsificar.
 *
 * Recorre la cadena `X-Forwarded-For` + IP de la conexión desde el final (lo que agregaron
 * nuestros proxies: Traefik, nginx, red Docker) salteando IPs internas. El primer salto público es
 * quien llegó al servidor:
 * - si es Cloudflare → se usa `cf-connecting-ip` (Cloudflare lo reescribe siempre);
 * - si no → ese salto ES el cliente; `cf-connecting-ip` / `x-real-ip` / el inicio de
 *   `X-Forwarded-For` se ignoran porque pueden venir inventados.
 * Sin salto público (tráfico interno de la red Docker) se mantiene el criterio anterior.
 */
export function resolveClientIp(req: any): ResolvedClientIp {
  const headers = req?.headers || {};
  const chain = [
    ...splitHeaderValues(headers['x-forwarded-for']),
    ...(typeof req?.socket?.remoteAddress === 'string'
      ? [req.socket.remoteAddress]
      : []),
  ].map((entry) => normalizeIpAddress(entry));

  for (let i = chain.length - 1; i >= 0; i--) {
    const hop = chain[i];
    if (isIP(hop) === 0 || isPrivateOrLocalIp(hop)) continue;
    if (!isCloudflareIp(hop)) return { ip: hop, viaCloudflare: false };

    const cfIp = splitHeaderValues(headers['cf-connecting-ip'])
      .map((entry) => normalizeIpAddress(entry))
      .find((entry) => isIP(entry) !== 0);
    if (cfIp) return { ip: cfIp, viaCloudflare: true };
    // Sin cf-connecting-ip: Cloudflare agrega al cliente justo antes de su propio salto.
    const previous = chain
      .slice(0, i)
      .reverse()
      .find((entry) => isIP(entry) !== 0 && !isPrivateOrLocalIp(entry));
    return { ip: previous || hop, viaCloudflare: true };
  }

  return { ip: extractClientIpFromHeaders(req), viaCloudflare: false };
}

/** IP real del cliente (ver `resolveClientIp`). */
export function extractClientIp(req: any): string {
  return resolveClientIp(req).ip;
}

/**
 * Criterio anterior (primer IP pública entre headers de proxy). Solo se usa cuando ningún salto
 * de la conexión es público, es decir, tráfico interno que no pasó por Traefik.
 */
function extractClientIpFromHeaders(req: any): string {
  const headers = req?.headers || {};
  const candidates: string[] = [
    ...splitHeaderValues(headers['cf-connecting-ip']),
    ...splitHeaderValues(headers['true-client-ip']),
    ...splitHeaderValues(headers['x-client-ip']),
    ...splitHeaderValues(headers['x-real-ip']),
    ...splitHeaderValues(headers['x-forwarded-for']),
    ...parseForwardedHeader(headers['forwarded']),
    ...(Array.isArray(req?.ips) ? req.ips : []),
    ...(typeof req?.ip === 'string' ? [req.ip] : []),
    ...(typeof req?.socket?.remoteAddress === 'string'
      ? [req.socket.remoteAddress]
      : []),
    ...(typeof req?.connection?.remoteAddress === 'string'
      ? [req.connection.remoteAddress]
      : []),
  ];

  for (const cand of candidates) {
    if (typeof cand === 'string' && cand.trim()) {
      const normalized = normalizeIpAddress(cand);
      if (!isPrivateOrLocalIp(normalized)) {
        return normalized;
      }
    }
  }

  const fallback = candidates.find((c) => typeof c === 'string' && c.trim());
  return normalizeIpAddress(fallback || '127.0.0.1');
}

/**
 * Extrae navegador, sistema operativo y tipo de dispositivo de un User-Agent sin dependencias externas.
 */
export function parseUserAgentSummary(userAgent?: string | null): {
  browser: string;
  os: string;
  deviceType: string;
} {
  const ua = String(userAgent || '').trim();
  if (!ua) {
    return {
      browser: 'Desconocido',
      os: 'Desconocido',
      deviceType: 'Desconocido',
    };
  }

  let browser = 'Otro';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';
  else if (/PostmanRuntime/i.test(ua)) browser = 'Postman';
  else if (/curl\//i.test(ua)) browser = 'cURL';
  else if (/node|axios|undici|python/i.test(ua))
    browser = 'Cliente API / Script';

  let os = 'Otro';
  if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let deviceType = 'Desktop';
  if (/PostmanRuntime|curl|axios|node|python|bot|crawler/i.test(ua)) {
    deviceType = 'API / Bot';
  } else if (/iPad|Tablet/i.test(ua)) {
    deviceType = 'Tablet';
  } else if (/Mobile|Android|iPhone/i.test(ua)) {
    deviceType = 'Mobile';
  }

  return { browser, os, deviceType };
}

/**
 * Enmascara recursivamente claves sensibles antes de persistir payloads de error.
 */
export function sanitizeSecurityPayload(value: any, depth = 0): any {
  if (value === null || value === undefined) return null;
  if (depth > 4) return '[TRUNCADO]';

  if (typeof value === 'string') {
    return value.length > 500 ? `${value.slice(0, 500)}...` : value;
  }

  if (typeof value !== 'object') {
    return value;
  }

  if (Array.isArray(value)) {
    return value
      .slice(0, 20)
      .map((item) => sanitizeSecurityPayload(item, depth + 1));
  }

  const output: Record<string, any> = {};
  for (const [k, v] of Object.entries(value).slice(0, 30)) {
    const lowerKey = k.toLowerCase();
    if (SENSITIVE_KEY_FRAGMENTS.some((frag) => lowerKey.includes(frag))) {
      output[k] = '[OCULTO]';
    } else {
      output[k] = sanitizeSecurityPayload(v, depth + 1);
    }
  }
  return output;
}

const SENSITIVE_TEXT_PATTERNS: RegExp[] = [
  /(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi,
  /((?:password|passwd|secret|token|authorization|cookie|api_key|apikey|x-monitor-key|x-api-key)\s*[:=]\s*["']?)([^\s,"'}\]]+)/gi,
];

/**
 * Serializa y sanitiza el detalle técnico de un evento en formato JSON string
 * `{"message":"...","stack":"..."}` removiendo credenciales, tokens y headers sensibles.
 */
export function sanitizeSecurityDetails(
  message?: string | null,
  stack?: string | null,
  extra?: { role?: string | null },
): string | null {
  const cleanText = (
    input?: string | null,
    maxLen = 2000,
  ): string | undefined => {
    if (!input) return undefined;
    let text = String(input).trim();
    if (!text) return undefined;
    for (const pattern of SENSITIVE_TEXT_PATTERNS) {
      text = text.replace(pattern, '$1[OCULTO]');
    }
    return text.slice(0, maxLen);
  };

  const safeMessage = cleanText(message, 2000);
  const safeStack = cleanText(stack, 6000);
  if (!safeMessage && !safeStack) return null;

  const safeRole = cleanText(extra?.role, 50);
  return JSON.stringify({
    message: safeMessage || '',
    ...(safeStack ? { stack: safeStack } : {}),
    ...(safeRole ? { role: safeRole } : {}),
  });
}
