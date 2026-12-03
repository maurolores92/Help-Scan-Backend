import { DocumentLinkType } from '../models/document-link.model';
import {
  computeCompleteConciliationGroups,
  computePurchaseCircuits,
  resolvePurchaseCircuitRole,
} from './purchase-circuit.helper';

describe('purchase-circuit.helper', () => {
  it('mapea correctamente tipos al rol del circuito 3-vías y excluye documentos no aplicables', () => {
    expect(resolvePurchaseCircuitRole('orden_compra')).toBe('orden_compra');
    expect(resolvePurchaseCircuitRole('remito')).toBe('remito');
    expect(resolvePurchaseCircuitRole('factura')).toBe('factura');
    expect(resolvePurchaseCircuitRole('ticket_fiscal')).toBe('factura');
    expect(resolvePurchaseCircuitRole('recibo')).toBeNull();
    expect(resolvePurchaseCircuitRole('orden_pago')).toBeNull();
    expect(resolvePurchaseCircuitRole('nota_credito')).toBeNull();
  });

  it('marca COMPLETE una cadena de 2 saltos (OC <-> Remito <-> Factura) aunque OC y Factura no tengan arista directa', () => {
    const circuits = computePurchaseCircuits(
      [
        { id: 1, documentType: 'orden_compra', documentNumber: 'OC-100' },
        { id: 2, documentType: 'remito', documentNumber: '0001-00000500' },
        { id: 3, documentType: 'factura', documentNumber: '0001-00000900' },
      ],
      [
        {
          sourceDocumentId: 2,
          targetDocumentId: 1,
          linkType: DocumentLinkType.ORDER_FULFILLMENT,
        },
        {
          sourceDocumentId: 3,
          targetDocumentId: 2,
          linkType: DocumentLinkType.BILLING_FROM_DELIVERY,
        },
      ],
    );

    for (const id of [1, 2, 3]) {
      const c = circuits.get(id)!;
      expect(c.status).toBe('COMPLETE');
      expect(c.hasOrder).toBe(true);
      expect(c.hasDelivery).toBe(true);
      expect(c.hasInvoice).toBe(true);
      expect(c.missing).toEqual([]);
      expect(c.circuitDocs).toHaveLength(3);
    }
  });

  it('marca COMPLETE una estrella desde OC (Remito -> OC y Factura -> OC) y soporta múltiples remitos/facturas 1:N', () => {
    const circuits = computePurchaseCircuits(
      [
        { id: 10, documentType: 'orden_compra', documentNumber: 'OC-200' },
        { id: 11, documentType: 'remito', documentNumber: 'R-1' },
        { id: 12, documentType: 'remito', documentNumber: 'R-2' },
        { id: 13, documentType: 'factura', documentNumber: 'FC-1' },
      ],
      [
        {
          sourceDocumentId: 11,
          targetDocumentId: 10,
          linkType: DocumentLinkType.ORDER_FULFILLMENT,
        },
        {
          sourceDocumentId: 12,
          targetDocumentId: 10,
          linkType: DocumentLinkType.ORDER_FULFILLMENT,
        },
        {
          sourceDocumentId: 13,
          targetDocumentId: 10,
          linkType: DocumentLinkType.ORDER_FULFILLMENT,
        },
      ],
    );

    expect(circuits.get(10)?.status).toBe('COMPLETE');
    expect(circuits.get(13)?.status).toBe('COMPLETE');
    expect(circuits.get(10)?.circuitDocs).toHaveLength(4);
  });

  it('identifica exactamente qué documento falta en circuitos incompletos (Pend. Factura / Pend. Remito / Pend. OC)', () => {
    const circuits = computePurchaseCircuits(
      [
        { id: 1, documentType: 'orden_compra', documentNumber: 'OC-1' },
        { id: 2, documentType: 'remito', documentNumber: 'R-1' },
        { id: 3, documentType: 'orden_compra', documentNumber: 'OC-2' },
        { id: 4, documentType: 'factura', documentNumber: 'FC-2' },
        { id: 5, documentType: 'remito', documentNumber: 'R-3' },
        { id: 6, documentType: 'factura', documentNumber: 'FC-3' },
        { id: 7, documentType: 'factura', documentNumber: 'FC-SUELTA' },
        { id: 8, documentType: 'recibo', documentNumber: 'REC-1' },
      ],
      [
        {
          sourceDocumentId: 2,
          targetDocumentId: 1,
          linkType: DocumentLinkType.ORDER_FULFILLMENT,
        },
        {
          sourceDocumentId: 4,
          targetDocumentId: 3,
          linkType: DocumentLinkType.ORDER_FULFILLMENT,
        },
        {
          sourceDocumentId: 6,
          targetDocumentId: 5,
          linkType: DocumentLinkType.BILLING_FROM_DELIVERY,
        },
      ],
    );

    expect(circuits.get(1)?.missing).toEqual(['factura']);
    expect(circuits.get(2)?.missing).toEqual(['factura']);

    expect(circuits.get(3)?.missing).toEqual(['remito']);
    expect(circuits.get(4)?.missing).toEqual(['remito']);

    expect(circuits.get(5)?.missing).toEqual(['orden_compra']);
    expect(circuits.get(6)?.missing).toEqual(['orden_compra']);

    expect(circuits.get(7)?.status).toBe('INCOMPLETE');
    expect(circuits.get(7)?.missing).toEqual(['orden_compra', 'remito']);

    expect(circuits.get(8)?.status).toBe('NOT_APPLICABLE');
  });

  it('agrupa conciliaciones completas en legajos únicos e incluye extras conciliados solo cuando el circuito 3-vías está completo', () => {
    const groups = computeCompleteConciliationGroups(
      [
        // Legajo completo 1: OC(1) + Remito(2) + Factura(3) + Recibo(4)
        { id: 1, documentType: 'orden_compra', documentNumber: 'OC-1' },
        { id: 2, documentType: 'remito', documentNumber: 'REM-1' },
        { id: 3, documentType: 'factura', documentNumber: 'FAC-1' },
        { id: 4, documentType: 'recibo', documentNumber: 'REC-1' },
        // Incompleto: Factura(10) + Recibo(11) sin OC ni Remito -> NO debe aparecer
        { id: 10, documentType: 'factura', documentNumber: 'FAC-2' },
        { id: 11, documentType: 'recibo', documentNumber: 'REC-2' },
      ],
      [
        {
          sourceDocumentId: 2,
          targetDocumentId: 1,
          linkType: DocumentLinkType.ORDER_FULFILLMENT,
          createdAt: '2026-12-01T10:00:00.000Z',
        },
        {
          sourceDocumentId: 3,
          targetDocumentId: 2,
          linkType: DocumentLinkType.BILLING_FROM_DELIVERY,
          createdAt: '2026-12-02T15:30:00.000Z',
        },
        {
          sourceDocumentId: 4,
          targetDocumentId: 3,
          linkType: DocumentLinkType.PAYMENT_IMPUTATION,
          createdAt: '2026-12-03T09:00:00.000Z',
        },
        {
          sourceDocumentId: 11,
          targetDocumentId: 10,
          linkType: DocumentLinkType.PAYMENT_IMPUTATION,
          createdAt: '2026-12-03T11:00:00.000Z',
        },
      ],
    );

    expect(groups).toHaveLength(1);
    expect(groups[0].circuitKey).toBe('circuit-1');
    expect(groups[0].coreDocumentIds).toEqual([1, 2, 3]);
    expect(groups[0].extraDocumentIds).toEqual([4]);
    expect(groups[0].allDocumentIds).toEqual([1, 2, 3, 4]);
    expect(groups[0].conciliationDate).toBe('2026-12-02T15:30:00.000Z');
  });
});
