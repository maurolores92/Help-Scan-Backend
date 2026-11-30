import { DocumentFiscalDirection } from '../../documents/document.model';
import {
  LinkableCounterparty,
  LinkableDocument,
  selectDocumentsToLink,
} from './counterparty-document-linking.helper';

const OWN_CUIT = '30-71234567-1';
const PARTNER_CUIT = '30-50001091-2';
const PARTNER_DIGITS = '30500010912';

const buildCounterparty = (
  overrides: Partial<LinkableCounterparty> = {},
): LinkableCounterparty => ({
  name: 'Distribuidora Norte SA',
  normalizedTaxId: PARTNER_DIGITS,
  isCustomer: true,
  isSupplier: true,
  ...overrides,
});

const saleToPartner: LinkableDocument = {
  id: 1,
  documentType: 'factura',
  fiscalDirection: DocumentFiscalDirection.EMITTED,
  issuerTaxId: OWN_CUIT,
  recipientTaxId: PARTNER_CUIT,
};

const purchaseFromPartner: LinkableDocument = {
  id: 2,
  documentType: 'factura',
  fiscalDirection: DocumentFiscalDirection.RECEIVED,
  issuerTaxId: PARTNER_CUIT,
  recipientTaxId: OWN_CUIT,
};

const unclassifiedWithPartner: LinkableDocument = {
  id: 3,
  documentType: 'factura',
  fiscalDirection: DocumentFiscalDirection.UNKNOWN,
  issuerTaxId: PARTNER_CUIT,
  recipientTaxId: OWN_CUIT,
};

describe('selectDocumentsToLink', () => {
  it('debe vincular ventas como cliente y compras como proveedor', () => {
    // Arrange
    const counterparty = buildCounterparty();

    // Act
    const result = selectDocumentsToLink(counterparty, [
      saleToPartner,
      purchaseFromPartner,
    ]);

    // Assert
    expect(result.customerDocumentIds).toEqual([1]);
    expect(result.supplierDocumentIds).toEqual([2]);
  });

  it('no debe vincular comprobantes sin determinar', () => {
    // Arrange
    const counterparty = buildCounterparty();

    // Act
    const result = selectDocumentsToLink(counterparty, [
      unclassifiedWithPartner,
    ]);

    // Assert
    expect(result.customerDocumentIds).toEqual([]);
    expect(result.supplierDocumentIds).toEqual([]);
  });

  it('no debe vincular compras a una contraparte que solo es cliente', () => {
    // Arrange
    const counterparty = buildCounterparty({ isSupplier: false });

    // Act
    const result = selectDocumentsToLink(counterparty, [purchaseFromPartner]);

    // Assert
    expect(result.supplierDocumentIds).toEqual([]);
    expect(result.customerDocumentIds).toEqual([]);
  });

  it('no debe vincular como proveedor por un CUIT que solo aparece en el texto del PDF', () => {
    // Arrange
    const counterparty = buildCounterparty();
    const purchaseFromOther: LinkableDocument = {
      ...purchaseFromPartner,
      id: 4,
      issuerTaxId: '30-11111111-8',
      rawText: `Factura ... CUIT ${PARTNER_CUIT} ...`,
    };

    // Act
    const result = selectDocumentsToLink(counterparty, [purchaseFromOther]);

    // Assert
    expect(result.supplierDocumentIds).toEqual([]);
  });

  it('no debe volver a vincular documentos que ya tienen contraparte', () => {
    // Arrange
    const counterparty = buildCounterparty();
    const alreadyLinked = [
      { ...saleToPartner, clientId: 99 },
      { ...purchaseFromPartner, supplierId: 98 },
    ];

    // Act
    const result = selectDocumentsToLink(counterparty, alreadyLinked);

    // Assert
    expect(result.customerDocumentIds).toEqual([]);
    expect(result.supplierDocumentIds).toEqual([]);
  });

  it('debe vincular como proveedor al destinatario de una orden de compra emitida', () => {
    // Arrange
    const counterparty = buildCounterparty({ isCustomer: false });
    const emittedPurchaseOrder: LinkableDocument = {
      id: 5,
      documentType: 'orden_compra',
      fiscalDirection: DocumentFiscalDirection.EMITTED,
      issuerTaxId: OWN_CUIT,
      recipientTaxId: PARTNER_CUIT,
    };

    // Act
    const result = selectDocumentsToLink(counterparty, [emittedPurchaseOrder]);

    // Assert
    expect(result.supplierDocumentIds).toEqual([5]);
  });
});
