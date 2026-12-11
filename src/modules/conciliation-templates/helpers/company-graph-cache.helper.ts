interface CacheEntry<T> {
  expiresAt: number;
  value: Promise<T>;
}

/**
 * Caché corto por compañía para el grafo de conciliaciones: un mismo pedido de la Bóveda
 * (listado, contadores, botones) lo evalúa varias veces. Se invalida al cambiar los datos.
 */
export class CompanyGraphCache<T> {
  private readonly entries = new Map<number, CacheEntry<T>>();

  constructor(
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** Devuelve el valor vigente o lo carga una sola vez (las llamadas simultáneas comparten la carga). */
  get(companyId: number, load: () => Promise<T>): Promise<T> {
    const cached = this.entries.get(companyId);
    if (cached && cached.expiresAt > this.now()) return cached.value;

    const value = load();
    this.entries.set(companyId, { expiresAt: this.now() + this.ttlMs, value });
    value.catch(() => this.entries.delete(companyId));
    return value;
  }

  /** Descarta el grafo de una compañía, o el de todas si no se sabe cuál cambió. */
  invalidate(companyId?: number | null): void {
    const parsed = Number(companyId);
    if (Number.isInteger(parsed) && parsed > 0) {
      this.entries.delete(parsed);
      return;
    }
    this.entries.clear();
  }
}
