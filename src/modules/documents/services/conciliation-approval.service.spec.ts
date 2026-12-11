import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ConciliationApprovalService } from './conciliation-approval.service';
import { DocumentStatus } from '../document.model';

describe('ConciliationApprovalService', () => {
  const companyId = 7;
  const userId = 42;
  const dto = { conciliationTemplateId: 3, circuitKey: 'circuit-10' };
  const group = {
    circuitKey: 'circuit-10',
    coreDocumentIds: [10, 11, 12],
    extraDocumentIds: [],
    allDocumentIds: [10, 11, 12],
    conciliationDate: null,
    legs: [],
    missingKeys: [],
  };

  let documentModel: any;
  let sequelize: any;
  let conciliationEvaluation: any;
  let auditService: any;
  let service: ConciliationApprovalService;

  beforeEach(() => {
    documentModel = {
      findAll: jest.fn(),
      update: jest.fn().mockResolvedValue([2]),
    };
    sequelize = {
      transaction: jest.fn((work: (t: unknown) => unknown) => work('tx')),
    };
    conciliationEvaluation = {
      evaluate: jest.fn().mockResolvedValue({
        templateId: 3,
        groups: [group],
        documentDateById: new Map(),
        pendingApprovalKeys: new Set(['circuit-10']),
      }),
    };
    auditService = { log: jest.fn().mockResolvedValue(undefined) };
    service = new ConciliationApprovalService(
      documentModel,
      sequelize,
      conciliationEvaluation,
      auditService,
    );
  });

  it('debe validar a nombre del usuario los documentos pendientes del legajo y auditar cada uno', async () => {
    // Arrange
    documentModel.findAll.mockResolvedValue([
      {
        id: 11,
        status: DocumentStatus.PROCESSED,
        originalName: 'remito.pdf',
        documentNumber: 'R-1',
      },
      {
        id: 12,
        status: DocumentStatus.PENDING_APPROVAL,
        originalName: 'factura.pdf',
        documentNumber: 'A-1',
      },
    ]);

    // Act
    const result = await service.approve(companyId, userId, dto);

    // Assert
    expect(result.approvedDocumentIds).toEqual([11, 12]);
    expect(documentModel.update).toHaveBeenCalledWith(
      expect.objectContaining({
        status: DocumentStatus.VALIDATED,
        validatedByUserId: userId,
      }),
      expect.objectContaining({
        where: expect.objectContaining({ companyId }),
        transaction: 'tx',
      }),
    );
    expect(auditService.log).toHaveBeenCalledTimes(2);
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({ companyId, userId, entityId: 11 }),
    );
  });

  it('debe rechazar la aprobación si algún documento está rechazado o sin procesar', async () => {
    // Arrange
    documentModel.findAll.mockResolvedValue([
      {
        id: 11,
        status: DocumentStatus.REJECTED,
        originalName: 'remito.pdf',
        documentNumber: 'R-1',
      },
    ]);

    // Act
    const action = service.approve(companyId, userId, dto);

    // Assert
    await expect(action).rejects.toBeInstanceOf(BadRequestException);
    expect(documentModel.update).not.toHaveBeenCalled();
  });

  it('debe avisar si el legajo ya fue aprobado', async () => {
    // Arrange
    conciliationEvaluation.evaluate.mockResolvedValue({
      templateId: 3,
      groups: [group],
      documentDateById: new Map(),
      pendingApprovalKeys: new Set(),
    });

    // Act
    const action = service.approve(companyId, userId, dto);

    // Assert
    await expect(action).rejects.toBeInstanceOf(BadRequestException);
  });

  it('debe avisar si el legajo ya no está completo', async () => {
    // Arrange
    const unknownCircuit = { ...dto, circuitKey: 'circuit-99' };

    // Act
    const action = service.approve(companyId, userId, unknownCircuit);

    // Assert
    await expect(action).rejects.toBeInstanceOf(NotFoundException);
  });
});
