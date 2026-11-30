import { NotFoundException } from '@nestjs/common';
import { CompanyErpSystem } from '../company-erp-system.enum';
import { AuditAction } from '../../audit/audit.model';
import { CompanyErpSettingsService } from './company-erp-settings.service';

describe('CompanyErpSettingsService', () => {
  let companyModel: { findByPk: jest.Mock };
  let auditService: { log: jest.Mock };
  let service: CompanyErpSettingsService;

  beforeEach(() => {
    companyModel = { findByPk: jest.fn() };
    auditService = { log: jest.fn().mockResolvedValue(undefined) };
    service = new CompanyErpSettingsService(
      companyModel as any,
      auditService as any,
    );
  });

  it('debe devolver el ERP configurado de la empresa', async () => {
    // Arrange
    companyModel.findByPk.mockResolvedValue({
      id: 3,
      name: 'Acme',
      erpSystem: CompanyErpSystem.TANGO,
    });

    // Act
    const result = await service.getErpSettings(3);

    // Assert
    expect(result).toEqual({ erpSystem: CompanyErpSystem.TANGO });
  });

  it('debe actualizar el ERP y registrar la auditoría con el tenant', async () => {
    // Arrange
    const company = {
      id: 3,
      name: 'Acme',
      erpSystem: null,
      update: jest.fn().mockResolvedValue(undefined),
    };
    companyModel.findByPk.mockResolvedValue(company);

    // Act
    const result = await service.updateErpSettings(
      3,
      { erpSystem: CompanyErpSystem.SOFTLAND },
      9,
    );

    // Assert
    expect(company.update).toHaveBeenCalledWith({
      erpSystem: CompanyErpSystem.SOFTLAND,
    });
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.UPDATE,
        entity: 'Company',
        companyId: 3,
        userId: 9,
      }),
    );
    expect(result).toEqual({ erpSystem: CompanyErpSystem.SOFTLAND });
  });

  it('debe permitir quitar el ERP configurado', async () => {
    // Arrange
    const company = {
      id: 3,
      name: 'Acme',
      erpSystem: CompanyErpSystem.BEJERMAN,
      update: jest.fn(),
    };
    companyModel.findByPk.mockResolvedValue(company);

    // Act
    const result = await service.updateErpSettings(3, { erpSystem: null }, 9);

    // Assert
    expect(company.update).toHaveBeenCalledWith({ erpSystem: null });
    expect(result).toEqual({ erpSystem: null });
  });

  it('no debe escribir ni auditar si el ERP no cambia', async () => {
    // Arrange
    const company = {
      id: 3,
      name: 'Acme',
      erpSystem: CompanyErpSystem.TANGO,
      update: jest.fn(),
    };
    companyModel.findByPk.mockResolvedValue(company);

    // Act
    await service.updateErpSettings(
      3,
      { erpSystem: CompanyErpSystem.TANGO },
      9,
    );

    // Assert
    expect(company.update).not.toHaveBeenCalled();
    expect(auditService.log).not.toHaveBeenCalled();
  });

  it('debe lanzar una excepción si la empresa no existe', async () => {
    // Arrange
    companyModel.findByPk.mockResolvedValue(null);

    // Act
    const action = service.getErpSettings(3);

    // Assert
    await expect(action).rejects.toBeInstanceOf(NotFoundException);
  });
});
