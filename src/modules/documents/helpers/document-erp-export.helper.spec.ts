import { DocumentFiscalDirection, DocumentStatus } from '../document.model';
import {
  ErpExportCandidate,
  ErpExportDocumentKind,
  getErpExportIneligibilityReason,
  resolveErpExportKind,
} from './document-erp-export.helper';

const buildCandidate = (
  overrides: Partial<ErpExportCandidate> = {},
): ErpExportCandidate => ({
  documentType: 'factura',
  status: DocumentStatus.VALIDATED,
  validatedByUserId: 7,
  fiscalDirection: DocumentFiscalDirection.RECEIVED,
  erpExportedAt: null,
  ...overrides,
});

describe('resolveErpExportKind', () => {
  it.each([
    ['factura', ErpExportDocumentKind.SUPPLIER_INVOICE],
    ['nota_credito', ErpExportDocumentKind.SUPPLIER_CREDIT_NOTE],
    ['nota_debito', ErpExportDocumentKind.SUPPLIER_DEBIT_NOTE],
    ['ticket_fiscal', ErpExportDocumentKind.EXPENSE_TICKET],
    ['certificado_retencion', ErpExportDocumentKind.WITHHOLDING_CERTIFICATE],
    ['remito', ErpExportDocumentKind.SUPPLIER_DELIVERY_NOTE],
  ])(
    'debe mapear el tipo %s a su categoría de precarga',
    (documentType, expected) => {
      // Arrange
      const input = documentType;

      // Act
      const result = resolveErpExportKind(input);

      // Assert
      expect(result).toBe(expected);
    },
  );

  it.each(['presupuesto', 'orden_pago', 'contrato', '', null])(
    'debe devolver null para el tipo no soportado %p',
    (documentType) => {
      // Arrange
      const input = documentType;

      // Act
      const result = resolveErpExportKind(input);

      // Assert
      expect(result).toBeNull();
    },
  );
});

describe('getErpExportIneligibilityReason', () => {
  it('debe considerar elegible una factura recibida y validada sin precarga previa', () => {
    // Arrange
    const doc = buildCandidate();

    // Act
    const result = getErpExportIneligibilityReason(doc);

    // Assert
    expect(result).toBeNull();
  });

  it('debe rechazar un comprobante pendiente de aprobación', () => {
    // Arrange
    const doc = buildCandidate({
      status: DocumentStatus.PENDING_APPROVAL,
      validatedByUserId: null,
    });

    // Act
    const result = getErpExportIneligibilityReason(doc);

    // Assert
    expect(result).toBe('NOT_VALIDATED');
  });

  it('debe rechazar un comprobante rechazado aunque tenga usuario validador', () => {
    // Arrange
    const doc = buildCandidate({
      status: DocumentStatus.REJECTED,
      validatedByUserId: 7,
    });

    // Act
    const result = getErpExportIneligibilityReason(doc);

    // Assert
    expect(result).toBe('NOT_VALIDATED');
  });

  it('debe rechazar un comprobante emitido por la propia empresa', () => {
    // Arrange
    const doc = buildCandidate({
      fiscalDirection: DocumentFiscalDirection.EMITTED,
    });

    // Act
    const result = getErpExportIneligibilityReason(doc);

    // Assert
    expect(result).toBe('NOT_RECEIVED');
  });

  it('debe indicar que el comprobante ya fue precargado', () => {
    // Arrange
    const doc = buildCandidate({
      erpExportedAt: new Date('2026-11-30T10:00:00Z'),
    });

    // Act
    const result = getErpExportIneligibilityReason(doc);

    // Assert
    expect(result).toBe('ALREADY_EXPORTED');
  });

  it('debe rechazar un tipo de comprobante no soportado', () => {
    // Arrange
    const doc = buildCandidate({ documentType: 'presupuesto' });

    // Act
    const result = getErpExportIneligibilityReason(doc);

    // Assert
    expect(result).toBe('UNSUPPORTED_TYPE');
  });
});
