import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { DocumentFiscalDirection, DocumentStatus } from '../document.model';
import { CompanyErpSystem } from '../../companies/company-erp-system.enum';
import { AuditAction } from '../../audit/audit.model';
import { DocumentErpExportService } from './document-erp-export.service';

const buildDocument = (overrides: Record<string, any> = {}) => ({
  id: 15,
  companyId: 3,
  originalName: 'factura_proveedor.pdf',
  documentType: 'factura',
  status: DocumentStatus.VALIDATED,
  validatedByUserId: 7,
  fiscalDirection: DocumentFiscalDirection.RECEIVED,
  erpExportedAt: null,
  update: jest.fn().mockResolvedValue(undefined),
  ...overrides,
});

describe('DocumentErpExportService', () => {
  let companyModel: { findByPk: jest.Mock };
  let documentsService: { findById: jest.Mock };
  let auditService: { log: jest.Mock };
  let service: DocumentErpExportService;

  beforeEach(() => {
    companyModel = { findByPk: jest.fn() };
    documentsService = { findById: jest.fn() };
    auditService = { log: jest.fn().mockResolvedValue(undefined) };
    service = new DocumentErpExportService(
      companyModel as any,
      documentsService as any,
      auditService as any,
    );
  });

  it('debe marcar el comprobante como precargado y auditar el envío', async () => {
    // Arrange
    const doc = buildDocument();
    companyModel.findByPk.mockResolvedValue({
      id: 3,
      erpSystem: CompanyErpSystem.SOFTLAND,
    });
    documentsService.findById.mockResolvedValue(doc);

    // Act
    const result = await service.exportToErp(15, 3, 7);

    // Assert
    expect(documentsService.findById).toHaveBeenCalledWith(15, 3);
    expect(doc.update).toHaveBeenCalledWith(
      expect.objectContaining({
        erpExportedSystem: CompanyErpSystem.SOFTLAND,
        erpExportedByUserId: 7,
      }),
    );
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.STATUS_CHANGE,
        entity: 'Document',
        entityId: 15,
        companyId: 3,
      }),
    );
    expect(result).toEqual(
      expect.objectContaining({
        documentId: 15,
        erpSystem: CompanyErpSystem.SOFTLAND,
        demoMode: true,
      }),
    );
  });

  it('debe lanzar una excepción si la empresa no tiene ERP configurado', async () => {
    // Arrange
    companyModel.findByPk.mockResolvedValue({ id: 3, erpSystem: null });

    // Act
    const action = service.exportToErp(15, 3, 7);

    // Assert
    await expect(action).rejects.toBeInstanceOf(BadRequestException);
    expect(documentsService.findById).not.toHaveBeenCalled();
  });

  it('debe lanzar una excepción si la empresa no existe', async () => {
    // Arrange
    companyModel.findByPk.mockResolvedValue(null);

    // Act
    const action = service.exportToErp(15, 3, 7);

    // Assert
    await expect(action).rejects.toBeInstanceOf(NotFoundException);
  });

  it('debe rechazar un comprobante que todavía no fue validado', async () => {
    // Arrange
    const doc = buildDocument({
      status: DocumentStatus.PENDING_APPROVAL,
      validatedByUserId: null,
    });
    companyModel.findByPk.mockResolvedValue({
      id: 3,
      erpSystem: CompanyErpSystem.TANGO,
    });
    documentsService.findById.mockResolvedValue(doc);

    // Act
    const action = service.exportToErp(15, 3, 7);

    // Assert
    await expect(action).rejects.toBeInstanceOf(BadRequestException);
    expect(doc.update).not.toHaveBeenCalled();
    expect(auditService.log).not.toHaveBeenCalled();
  });

  it('debe lanzar un conflicto si el comprobante ya fue precargado', async () => {
    // Arrange
    const doc = buildDocument({
      erpExportedAt: new Date('2026-11-30T10:00:00Z'),
    });
    companyModel.findByPk.mockResolvedValue({
      id: 3,
      erpSystem: CompanyErpSystem.BEJERMAN,
    });
    documentsService.findById.mockResolvedValue(doc);

    // Act
    const action = service.exportToErp(15, 3, 7);

    // Assert
    await expect(action).rejects.toBeInstanceOf(ConflictException);
    expect(doc.update).not.toHaveBeenCalled();
  });
});
