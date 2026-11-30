/**
 * Sistemas ERP con los que una compañía puede integrar la precarga de comprobantes.
 */
export enum CompanyErpSystem {
  TANGO = 'TANGO',
  BEJERMAN = 'BEJERMAN',
  SOFTLAND = 'SOFTLAND',
}

export const CompanyErpSystemLabel: Record<CompanyErpSystem, string> = {
  [CompanyErpSystem.TANGO]: 'Tango',
  [CompanyErpSystem.BEJERMAN]: 'Bejerman',
  [CompanyErpSystem.SOFTLAND]: 'Softland',
};
