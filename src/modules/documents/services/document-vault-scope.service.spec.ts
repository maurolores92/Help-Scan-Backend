import { Op } from 'sequelize';
import { DocumentVaultScopeService } from './document-vault-scope.service';

describe('DocumentVaultScopeService', () => {
  it('debe excluir los documentos que forman una conciliación completa', async () => {
    // Arrange
    const evaluation: any = {
      findDocumentIdsByStatus: jest.fn().mockResolvedValue(new Set([3, 8])),
    };
    const service = new DocumentVaultScopeService(evaluation);

    // Act
    const exclusion = await service.buildCompleteConciliationExclusion(5);

    // Assert
    expect(evaluation.findDocumentIdsByStatus).toHaveBeenCalledWith(
      5,
      'COMPLETE',
    );
    expect(exclusion).toEqual({ id: { [Op.notIn]: [3, 8] } });
  });

  it('no debe filtrar nada si no hay conciliaciones completas', async () => {
    // Arrange
    const evaluation: any = {
      findDocumentIdsByStatus: jest.fn().mockResolvedValue(new Set()),
    };
    const service = new DocumentVaultScopeService(evaluation);

    // Act
    const exclusion = await service.buildCompleteConciliationExclusion(5);

    // Assert
    expect(exclusion).toBeNull();
  });

  it('no debe romper el listado si la evaluación falla', async () => {
    // Arrange
    const evaluation: any = {
      findDocumentIdsByStatus: jest.fn().mockRejectedValue(new Error('boom')),
    };
    const service = new DocumentVaultScopeService(evaluation);

    // Act
    const exclusion = await service.buildCompleteConciliationExclusion(5);

    // Assert
    expect(exclusion).toBeNull();
  });
});
