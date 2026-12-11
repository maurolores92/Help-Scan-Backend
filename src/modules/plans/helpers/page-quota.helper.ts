export interface PageQuotaCheck {
  allowed: boolean;
  reason?: string;
}

const formatPages = (count: number): string =>
  `${count.toLocaleString('es-AR')} ${count === 1 ? 'hoja' : 'hojas'}`;

/**
 * Evalúa el cupo mensual de hojas del plan: se bloquea la carga si las hojas del archivo
 * entrante superan lo que queda disponible en el período. `maxPages = null` es ilimitado.
 */
export const evaluateMonthlyPageQuota = (params: {
  usedPages: number;
  incomingPages: number;
  maxPages: number | null;
  period: string;
}): PageQuotaCheck => {
  const { usedPages, incomingPages, maxPages, period } = params;
  if (maxPages === null || incomingPages <= 0) return { allowed: true };
  if (usedPages + incomingPages <= maxPages) return { allowed: true };

  const remaining = Math.max(0, maxPages - usedPages);
  if (remaining === 0) {
    return {
      allowed: false,
      reason: `Se alcanzó el límite mensual de hojas de su plan (${formatPages(maxPages)} en ${period}). Actualice su plan o espere al próximo mes para cargar más archivos.`,
    };
  }

  return {
    allowed: false,
    reason: `El archivo tiene ${formatPages(incomingPages)} y a su plan le quedan ${formatPages(remaining)} disponibles este mes (${formatPages(usedPages)} usadas de ${formatPages(maxPages)}). Actualice su plan o espere al próximo mes.`,
  };
};
