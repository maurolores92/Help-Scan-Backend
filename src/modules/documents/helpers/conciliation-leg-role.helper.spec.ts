import { resolveConciliationLegRole } from './conciliation-leg-role.helper';

describe('resolveConciliationLegRole', () => {
  it('debe mapear OC, remito y factura (y ticket fiscal como factura) a su columna', () => {
    // Arrange
    const types = ['orden_compra', 'remito', 'factura', 'ticket_fiscal'];

    // Act
    const roles = types.map(resolveConciliationLegRole);

    // Assert
    expect(roles).toEqual(['orden_compra', 'remito', 'factura', 'factura']);
  });

  it('debe dejar fuera de las columnas clásicas a recibos, órdenes de pago y notas de crédito', () => {
    // Arrange
    const types = ['recibo', 'orden_pago', 'nota_credito', null];

    // Act
    const roles = types.map(resolveConciliationLegRole);

    // Assert
    expect(roles).toEqual([null, null, null, null]);
  });
});
