import { DocumentLinkType } from '../models/document-link.model';
import {
  normalizeVoucherCode,
  resolveLinkDirectionAndType,
  scoreMatchCandidate,
  voucherCodesMatch,
} from './document-matching.helper';

describe('document-matching.helper', () => {
  it('normaliza números de comprobante ARCA removiendo ceros a la izquierda y prefijos', () => {
    expect(normalizeVoucherCode('0001-00004521')).toBe('1-4521');
    expect(normalizeVoucherCode('A 00001-00004521')).toBe('1-4521');
    expect(normalizeVoucherCode('4521', '0001')).toBe('1-4521');
    expect(voucherCodesMatch('1-4521', '1-4521')).toBe('exact');
    expect(voucherCodesMatch('4521', '1-4521')).toBe('suffix');
  });

  it('resuelve dirección canónica y tipo de vínculo según documentos', () => {
    expect(resolveLinkDirectionAndType('recibo', 'factura')).toEqual({
      linkType: DocumentLinkType.PAYMENT_IMPUTATION,
      swapDirection: false,
    });
    expect(resolveLinkDirectionAndType('remito', 'factura')).toEqual({
      linkType: DocumentLinkType.BILLING_FROM_DELIVERY,
      swapDirection: true,
    });
    expect(resolveLinkDirectionAndType('nota_credito', 'factura')).toEqual({
      linkType: DocumentLinkType.CREDIT_NOTE_ADJUSTMENT,
      swapDirection: false,
    });
    expect(
      resolveLinkDirectionAndType('transferencia_pago', 'orden_pago'),
    ).toEqual({
      linkType: DocumentLinkType.PAYMENT_EXECUTION,
      swapDirection: false,
    });
  });

  it('asigna score alto y match exacto cuando un recibo referencia una factura del mismo cliente', () => {
    const scored = scoreMatchCandidate(
      {
        id: 200,
        documentType: 'recibo',
        clientId: 7,
        recipientTaxId: '30-71234567-9',
        totalAmount: 100000,
        formData: {
          appliedVouchers: [
            {
              voucherType: 'Factura A',
              voucherNumber: '0001-00004521',
              appliedAmount: 60000,
            },
          ],
        },
      },
      {
        id: 100,
        documentType: 'factura',
        clientId: 7,
        recipientTaxId: '30-71234567-9',
        documentNumber: '0001-00004521',
        totalAmount: 60000,
      },
      60000,
    );

    expect(scored).not.toBeNull();
    expect(scored?.isExactNumberMatch).toBe(true);
    expect(scored?.linkType).toBe(DocumentLinkType.PAYMENT_IMPUTATION);
    expect(scored?.suggestedAppliedAmount).toBe(60000);
    expect(scored?.score).toBeGreaterThanOrEqual(85);
  });

  it('no sugiere vínculo si no comparten cliente, CUIT ni razón social', () => {
    const scored = scoreMatchCandidate(
      {
        id: 201,
        documentType: 'recibo',
        clientId: 7,
        issuerTaxId: '30-11111111-1',
        totalAmount: 50000,
      },
      {
        id: 101,
        documentType: 'factura',
        clientId: 99,
        issuerTaxId: '30-22222222-2',
        documentNumber: '0001-00009999',
        totalAmount: 50000,
      },
      50000,
    );

    expect(scored).toBeNull();
  });

  it('asocia OC recibida de cliente con Factura emitida por N° de Orden de Compra (circuito Ventas, sin monto imputado)', () => {
    const scored = scoreMatchCandidate(
      {
        id: 301,
        documentType: 'factura',
        fiscalDirection: 'EMITTED',
        clientId: 12,
        recipientTaxId: '30-70999888-1',
        documentNumber: '0004-00001200',
        purchaseOrderNumber: 'OC-0045',
        documentDate: '2026-12-02',
        totalAmount: 150000,
      },
      {
        id: 300,
        documentType: 'orden_compra',
        fiscalDirection: 'RECEIVED',
        clientId: 12,
        issuerTaxId: '30-70999888-1',
        documentNumber: '0045',
        documentDate: '2026-12-01',
        totalAmount: 150000,
      },
    );

    expect(scored).not.toBeNull();
    expect(scored?.isExactNumberMatch).toBe(true);
    expect(scored?.linkType).toBe(DocumentLinkType.ORDER_FULFILLMENT);
    expect(scored?.suggestedAppliedAmount).toBeNull();
    expect(scored?.score).toBeGreaterThanOrEqual(85);
  });

  it('asocia OC emitida a proveedor con Factura recibida por N° de OC (circuito Compras)', () => {
    const scored = scoreMatchCandidate(
      {
        id: 401,
        documentType: 'factura',
        fiscalDirection: 'RECEIVED',
        supplierId: 22,
        issuerTaxId: '30-55555555-7',
        documentNumber: '0002-00008810',
        purchaseOrderNumber: 'OC 2026-119',
        documentDate: '2026-12-02',
      },
      {
        id: 400,
        documentType: 'orden_compra',
        fiscalDirection: 'EMITTED',
        supplierId: 22,
        recipientTaxId: '30-55555555-7',
        documentNumber: 'OC 2026-119',
        documentDate: '2026-11-30',
      },
    );

    expect(scored).not.toBeNull();
    expect(scored?.isExactNumberMatch).toBe(true);
    expect(scored?.linkType).toBe(DocumentLinkType.ORDER_FULFILLMENT);
    expect(scored?.suggestedAppliedAmount).toBeNull();
  });

  it('bloquea asociación automática OC <-> Factura cuando ambas tienen el mismo sentido (EMITTED vs EMITTED)', () => {
    const scored = scoreMatchCandidate(
      {
        id: 501,
        documentType: 'factura',
        fiscalDirection: 'EMITTED',
        clientId: 12,
        purchaseOrderNumber: 'OC-0045',
      },
      {
        id: 500,
        documentType: 'orden_compra',
        fiscalDirection: 'EMITTED',
        clientId: 12,
        documentNumber: 'OC-0045',
      },
    );

    expect(scored).toBeNull();
  });

  it('sugiere asociación OC <-> Factura por ítems coincidentes aunque la factura no cite el N° de OC', () => {
    const scored = scoreMatchCandidate(
      {
        id: 601,
        documentType: 'factura',
        fiscalDirection: 'EMITTED',
        clientId: 15,
        documentDate: '2026-12-02',
        items: [{ codigo: 'TONER-HP-58A', nombre: 'Toner HP 58A Negro' }],
      },
      {
        id: 600,
        documentType: 'orden_compra',
        fiscalDirection: 'RECEIVED',
        clientId: 15,
        documentDate: '2026-11-28',
        documentNumber: 'OC-770',
        items: [{ codigo: 'TONER-HP-58A', nombre: 'Cartucho Toner HP 58A' }],
      },
    );

    expect(scored).not.toBeNull();
    expect(scored?.isExactNumberMatch).toBe(false);
    expect(scored?.linkType).toBe(DocumentLinkType.ORDER_FULFILLMENT);
    expect(scored?.reasons).toContain('Artículos / ítems coincidentes');
  });
});
