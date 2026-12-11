import { CompanyGraphCache } from './company-graph-cache.helper';

describe('CompanyGraphCache', () => {
  let clock: number;
  let cache: CompanyGraphCache<string>;

  beforeEach(() => {
    clock = 1000;
    cache = new CompanyGraphCache<string>(5000, () => clock);
  });

  it('debe reutilizar el grafo cargado mientras esté vigente', async () => {
    // Arrange
    const load = jest.fn().mockResolvedValue('grafo');

    // Act
    await cache.get(1, load);
    clock += 4000;
    const value = await cache.get(1, load);

    // Assert
    expect(value).toBe('grafo');
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('debe volver a cargar cuando vence', async () => {
    // Arrange
    const load = jest.fn().mockResolvedValue('grafo');
    await cache.get(1, load);

    // Act
    clock += 5001;
    await cache.get(1, load);

    // Assert
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('debe recargar solo la compañía invalidada', async () => {
    // Arrange
    const load = jest.fn().mockResolvedValue('grafo');
    await cache.get(1, load);
    await cache.get(2, load);

    // Act
    cache.invalidate(1);
    await cache.get(1, load);
    await cache.get(2, load);

    // Assert
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('debe vaciar todo si no se sabe qué compañía cambió', async () => {
    // Arrange
    const load = jest.fn().mockResolvedValue('grafo');
    await cache.get(1, load);
    await cache.get(2, load);

    // Act
    cache.invalidate(undefined);
    await cache.get(1, load);
    await cache.get(2, load);

    // Assert
    expect(load).toHaveBeenCalledTimes(4);
  });

  it('no debe guardar una carga fallida', async () => {
    // Arrange
    const failing = jest.fn().mockRejectedValue(new Error('db caída'));
    const ok = jest.fn().mockResolvedValue('grafo');
    await expect(cache.get(1, failing)).rejects.toThrow('db caída');

    // Act
    const value = await cache.get(1, ok);

    // Assert
    expect(value).toBe('grafo');
  });
});
