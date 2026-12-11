import { isGroupPendingApproval } from './conciliation-approval.helper';

describe('isGroupPendingApproval', () => {
  const group = { allDocumentIds: [1, 2, 3] };

  it('marca Por Aprobar un legajo de ventas con algún documento sin validar', () => {
    // Arrange
    const statusById = new Map<number, string | null>([
      [1, 'VALIDATED'],
      [2, 'PROCESSED'],
      [3, 'VALIDATED'],
    ]);

    // Act
    const result = isGroupPendingApproval(group, true, statusById);

    // Assert
    expect(result).toBe(true);
  });

  it('considera aprobado un legajo de ventas con todos sus documentos validados', () => {
    // Arrange
    const statusById = new Map<number, string | null>([
      [1, 'VALIDATED'],
      [2, 'VALIDATED'],
      [3, 'VALIDATED'],
    ]);

    // Act
    const result = isGroupPendingApproval(group, true, statusById);

    // Assert
    expect(result).toBe(false);
  });

  it('exige validar también los comprobantes extra del legajo', () => {
    // Arrange
    const statusById = new Map<number, string | null>([
      [1, 'VALIDATED'],
      [2, 'VALIDATED'],
      [3, 'PENDING_APPROVAL'],
    ]);

    // Act
    const result = isGroupPendingApproval(group, true, statusById);

    // Assert
    expect(result).toBe(true);
  });

  it('no pide aprobación a las conciliaciones de compras', () => {
    // Arrange
    const statusById = new Map<number, string | null>([[1, 'PROCESSED']]);

    // Act
    const result = isGroupPendingApproval(group, false, statusById);

    // Assert
    expect(result).toBe(false);
  });
});
