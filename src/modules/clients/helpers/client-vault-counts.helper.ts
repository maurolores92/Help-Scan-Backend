interface ClientVaultEntry {
  normalizedType: string;
  conciliationStatus: 'COMPLETE' | 'INCOMPLETE' | null;
}

/**
 * Conteos de las pestañas de la ficha ("Todos" y por tipo). Los documentos que ya forman
 * una conciliación completa se cuentan aparte, en los botones de cada conciliación.
 */
export const computeClientVaultCounts = (entries: ClientVaultEntry[]) => {
  const byType: Record<string, number> = {};
  let total = 0;
  for (const entry of entries) {
    if (entry.conciliationStatus === 'COMPLETE') continue;
    byType[entry.normalizedType] = (byType[entry.normalizedType] || 0) + 1;
    total++;
  }
  return { byType, total };
};

/** El documento se lista en "Todos" / su tipo solo si no cerró ninguna conciliación. */
export const isVisibleInClientVault = (
  entry: ClientVaultEntry,
  isConciliationTab: boolean,
) => isConciliationTab || entry.conciliationStatus !== 'COMPLETE';
