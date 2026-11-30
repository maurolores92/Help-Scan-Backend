import { AuditAction } from '../../audit/audit.model';
import {
  deactivateClientsMatchingCompany,
  isClientTheCompanyItself,
} from './company-self-client-cleanup.helper';

const company = {
  id: 4,
  name: 'helpcopies',
  legalName: 'helpcopies soluciones digitales srl',
  tradeName: 'helpscan',
  taxId: '30-71234567-1',
};

const buildClient = (overrides: Record<string, unknown>) => ({
  id: 10,
  name: 'Cliente Demo SA',
  tradeName: null,
  taxId: null,
  update: jest.fn().mockResolvedValue(undefined),
  ...overrides,
});

describe('isClientTheCompanyItself', () => {
  it('debe detectar a la empresa por CUIT', () => {
    // Arrange
    const client = buildClient({ name: 'Otro Nombre', taxId: '30712345671' });

    // Act
    const result = isClientTheCompanyItself(company, client);

    // Assert
    expect(result).toBe(true);
  });

  it('debe detectar a la empresa por razón social cuando el cliente no tiene CUIT', () => {
    // Arrange
    const client = buildClient({
      name: 'HELPCOPIES SOLUCIONES DIGITALES S.R.L.',
    });

    // Act
    const result = isClientTheCompanyItself(company, client);

    // Assert
    expect(result).toBe(true);
  });

  it('no debe marcar a un cliente real con CUIT válido distinto', () => {
    // Arrange
    const client = buildClient({
      name: 'Cliente Demo SA',
      taxId: '30-50001091-2',
    });

    // Act
    const result = isClientTheCompanyItself(company, client);

    // Assert
    expect(result).toBe(false);
  });
});

describe('deactivateClientsMatchingCompany', () => {
  it('debe desactivar solo los clientes que son la propia empresa, desvincular documentos y auditar', async () => {
    // Arrange
    const selfClient = buildClient({
      id: 11,
      name: 'HELPCOPIES SOLUCIONES DIGITALES SRL',
    });
    const realClient = buildClient({
      id: 12,
      name: 'Cliente Demo SA',
      taxId: '30-50001091-2',
    });
    const clientModel = {
      findAll: jest.fn().mockResolvedValue([selfClient, realClient]),
    };
    const documentModel = { update: jest.fn().mockResolvedValue([1]) };
    const sequelize = {
      models: { Client: clientModel, Document: documentModel },
    } as any;
    const auditService = { log: jest.fn().mockResolvedValue(undefined) } as any;

    // Act
    const result = await deactivateClientsMatchingCompany(
      sequelize,
      company,
      auditService,
      7,
    );

    // Assert
    expect(result).toBe(1);
    expect(clientModel.findAll).toHaveBeenCalledWith(
      expect.objectContaining({ where: { companyId: 4, isActive: true } }),
    );
    expect(selfClient.update).toHaveBeenCalledWith({ isActive: false });
    expect(realClient.update).not.toHaveBeenCalled();
    expect(documentModel.update).toHaveBeenCalledWith(
      { clientId: null },
      { where: { companyId: 4, clientId: 11 } },
    );
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.STATUS_CHANGE,
        entity: 'Client',
        entityId: 11,
        companyId: 4,
        userId: 7,
      }),
    );
  });

  it('debe devolver 0 si el modelo de clientes no está disponible', async () => {
    // Arrange
    const auditService = { log: jest.fn() } as any;

    // Act
    const result = await deactivateClientsMatchingCompany(
      undefined,
      company,
      auditService,
    );

    // Assert
    expect(result).toBe(0);
    expect(auditService.log).not.toHaveBeenCalled();
  });
});
