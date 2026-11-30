import { DocumentFiscalDirection } from '../document.model';
import { resolveSupplierPartyForDocument } from './document-supplier-party.helper';

const baseInput = {
  issuerName: 'PROVEEDOR PAPELERO SA',
  issuerTaxId: '30-50001091-2',
  recipientName: 'HELPCOPIES SRL',
  recipientTaxId: '30-71234567-1',
};

describe('resolveSupplierPartyForDocument', () => {
  it('debe tomar al emisor como proveedor en una factura recibida', () => {
    // Arrange
    const input = {
      ...baseInput,
      documentType: 'factura',
      fiscalDirection: DocumentFiscalDirection.RECEIVED,
      formData: { issuerTaxCondition: 'Responsable Inscripto' },
    };

    // Act
    const result = resolveSupplierPartyForDocument(input);

    // Assert
    expect(result).toEqual(
      expect.objectContaining({
        name: 'PROVEEDOR PAPELERO SA',
        taxId: '30-50001091-2',
        taxCondition: 'Responsable Inscripto',
      }),
    );
  });

  it('debe tomar al destinatario como proveedor en una orden de compra emitida', () => {
    // Arrange
    const input = {
      documentType: 'orden_compra',
      fiscalDirection: DocumentFiscalDirection.EMITTED,
      issuerName: 'HELPCOPIES SRL',
      recipientName: 'DISTRIBUIDORA NORTE SA',
      recipientTaxId: '30-50001091-2',
    };

    // Act
    const result = resolveSupplierPartyForDocument(input);

    // Assert
    expect(result?.name).toBe('DISTRIBUIDORA NORTE SA');
    expect(result?.taxId).toBe('30-50001091-2');
  });

  it.each([
    ['una factura emitida (venta)', 'factura', DocumentFiscalDirection.EMITTED],
    [
      'una orden de compra recibida de un cliente',
      'orden_compra',
      DocumentFiscalDirection.RECEIVED,
    ],
    [
      'un comprobante sin determinar',
      'factura',
      DocumentFiscalDirection.UNKNOWN,
    ],
  ])(
    'no debe resolver proveedor para %s',
    (_caseName, documentType, fiscalDirection) => {
      // Arrange
      const input = { ...baseInput, documentType, fiscalDirection };

      // Act
      const result = resolveSupplierPartyForDocument(input);

      // Assert
      expect(result).toBeNull();
    },
  );

  it('debe usar los atributos extraídos por la IA si faltan los datos del emisor', () => {
    // Arrange
    const input = {
      documentType: 'ticket_fiscal',
      fiscalDirection: DocumentFiscalDirection.RECEIVED,
      extractedData: {
        attributes: {
          razon_social_emisor: 'ESTACION DE SERVICIO SUR',
          cuit_emisor: '30-50001091-2',
        },
      },
    };

    // Act
    const result = resolveSupplierPartyForDocument(input);

    // Assert
    expect(result?.name).toBe('ESTACION DE SERVICIO SUR');
    expect(result?.taxId).toBe('30-50001091-2');
  });
});
