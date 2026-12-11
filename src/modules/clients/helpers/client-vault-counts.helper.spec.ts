import {
  computeClientVaultCounts,
  isVisibleInClientVault,
} from './client-vault-counts.helper';

describe('computeClientVaultCounts', () => {
  it('no cuenta en las pestañas los documentos con conciliación completa', () => {
    // Arrange
    const entries = [
      { normalizedType: 'factura', conciliationStatus: 'COMPLETE' as const },
      { normalizedType: 'factura', conciliationStatus: 'INCOMPLETE' as const },
      { normalizedType: 'remito', conciliationStatus: null },
    ];

    // Act
    const result = computeClientVaultCounts(entries);

    // Assert
    expect(result).toEqual({ byType: { factura: 1, remito: 1 }, total: 2 });
  });
});

describe('isVisibleInClientVault', () => {
  it('oculta de "Todos" un documento conciliado pero lo muestra en la pestaña de conciliación', () => {
    // Arrange
    const entry = {
      normalizedType: 'factura',
      conciliationStatus: 'COMPLETE' as const,
    };

    // Act
    const inAll = isVisibleInClientVault(entry, false);
    const inConciliation = isVisibleInClientVault(entry, true);

    // Assert
    expect(inAll).toBe(false);
    expect(inConciliation).toBe(true);
  });
});
