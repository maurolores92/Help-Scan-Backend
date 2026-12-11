import {
  ConciliationCounterparty,
  ConciliationDirection,
  ConciliationRequirement,
  DEFAULT_CONCILIATION_REQUIREMENTS,
} from '../../conciliation-templates/conciliation-requirement.types';
import {
  computeTemplateConciliationGroups,
  computeTemplateMemberships,
} from './conciliation-template-engine.helper';

const CARRIER_ID = 900;
const SUPPLIER_ID = 100;

const requirement = (
  key: string,
  documentType: ConciliationRequirement['documentType'],
  overrides: Partial<ConciliationRequirement> = {},
): ConciliationRequirement => ({
  key,
  label: key,
  documentType,
  fiscalDirection: ConciliationDirection.ANY,
  counterparty: ConciliationCounterparty.ANY,
  minCount: 1,
  ...overrides,
});

/** Logística: factura de compra (no transportista) + remito + factura de transporte. */
const LOGISTICS: ConciliationRequirement[] = [
  requirement('purchase', 'factura', {
    fiscalDirection: ConciliationDirection.RECEIVED,
    counterparty: ConciliationCounterparty.NON_CARRIER,
  }),
  requirement('delivery', 'remito'),
  requirement('freight', 'factura', {
    fiscalDirection: ConciliationDirection.RECEIVED,
    counterparty: ConciliationCounterparty.CARRIER,
  }),
];

const link = (sourceDocumentId: number, targetDocumentId: number) => ({
  sourceDocumentId,
  targetDocumentId,
  createdAt: '2026-12-01T10:00:00.000Z',
});

const carriers = new Set([CARRIER_ID]);

describe('computeTemplateConciliationGroups', () => {
  const purchaseInvoice = { id: 1, documentType: 'Factura A', fiscalDirection: 'RECEIVED', supplierId: SUPPLIER_ID };
  const deliveryNote = { id: 2, documentType: 'Remito', fiscalDirection: 'RECEIVED', supplierId: SUPPLIER_ID };
  const freightInvoice = { id: 3, documentType: 'Factura B', fiscalDirection: 'RECEIVED', supplierId: CARRIER_ID };

  it('completa la conciliación de logística con factura de compra, remito y factura de transporte', () => {
    const groups = computeTemplateConciliationGroups(
      LOGISTICS,
      [purchaseInvoice, deliveryNote, freightInvoice],
      [link(1, 2), link(3, 2)],
      carriers,
    );

    expect(groups).toHaveLength(1);
    expect(groups[0].legs.map((leg) => leg.documentIds)).toEqual([[1], [2], [3]]);
  });

  it('no la completa si falta la factura del transportista', () => {
    const groups = computeTemplateConciliationGroups(
      LOGISTICS,
      [purchaseInvoice, deliveryNote],
      [link(1, 2)],
      carriers,
    );

    expect(groups).toHaveLength(0);
  });

  it('no cuenta dos veces el mismo documento para dos requisitos', () => {
    const anyInvoiceTwice = [requirement('a', 'factura'), requirement('b', 'factura')];
    const groups = computeTemplateConciliationGroups(
      anyInvoiceTwice,
      [purchaseInvoice, deliveryNote],
      [link(1, 2)],
      carriers,
    );

    expect(groups).toHaveLength(0);
  });

  it('une el circuito a través de una OC aunque la plantilla no la exija, y la suma como extra', () => {
    const order = { id: 4, documentType: 'orden_compra', fiscalDirection: 'EMITTED' };
    const groups = computeTemplateConciliationGroups(
      LOGISTICS,
      [purchaseInvoice, deliveryNote, freightInvoice, order],
      [link(4, 1), link(4, 2), link(3, 2)],
      carriers,
    );

    expect(groups).toHaveLength(1);
    expect(groups[0].extraDocumentIds).toEqual([4]);
  });

  it('la plantilla precargada reproduce el circuito OC + Remito + Factura y suma recibos como extras', () => {
    const order = { id: 4, documentType: 'orden_compra', fiscalDirection: 'EMITTED' };
    const receipt = { id: 5, documentType: 'Recibo', fiscalDirection: 'RECEIVED' };
    const groups = computeTemplateConciliationGroups(
      DEFAULT_CONCILIATION_REQUIREMENTS,
      [order, deliveryNote, purchaseInvoice, receipt],
      [link(4, 2), link(2, 1), { ...link(5, 1), createdAt: '2026-12-05T10:00:00.000Z' }],
      new Set(),
    );

    expect(groups).toHaveLength(1);
    expect(groups[0].coreDocumentIds).toEqual([1, 2, 4]);
    expect(groups[0].extraDocumentIds).toEqual([5]);
  });

  it('un recibo compartido no une dos circuitos distintos', () => {
    const otherInvoice = { id: 6, documentType: 'Factura A', fiscalDirection: 'RECEIVED', supplierId: SUPPLIER_ID };
    const otherDelivery = { id: 7, documentType: 'Remito', fiscalDirection: 'RECEIVED', supplierId: SUPPLIER_ID };
    const receipt = { id: 8, documentType: 'Recibo' };
    const twoSteps = [requirement('delivery', 'remito'), requirement('invoice', 'factura')];
    const groups = computeTemplateConciliationGroups(
      twoSteps,
      [purchaseInvoice, deliveryNote, otherInvoice, otherDelivery, receipt],
      [link(1, 2), link(6, 7), link(8, 1), link(8, 6)],
      new Set(),
    );

    expect(groups).toHaveLength(2);
  });
});

describe('computeTemplateMemberships', () => {
  const purchaseInvoice = { id: 1, documentType: 'factura', fiscalDirection: 'RECEIVED', supplierId: SUPPLIER_ID };
  const deliveryNote = { id: 2, documentType: 'remito', fiscalDirection: 'RECEIVED', supplierId: SUPPLIER_ID };
  const freightInvoice = { id: 3, documentType: 'factura', fiscalDirection: 'RECEIVED', supplierId: CARRIER_ID };

  it('marca como completa la conciliación de cada documento que ocupa un requisito', () => {
    const memberships = computeTemplateMemberships(
      LOGISTICS,
      [purchaseInvoice, deliveryNote, freightInvoice],
      [link(1, 2), link(3, 2)],
      carriers,
    );

    expect([1, 2, 3].map((id) => memberships.get(id)?.status)).toEqual(['COMPLETE', 'COMPLETE', 'COMPLETE']);
  });

  it('informa qué requisito falta cuando la conciliación está incompleta', () => {
    const memberships = computeTemplateMemberships(
      LOGISTICS,
      [purchaseInvoice, deliveryNote],
      [link(1, 2)],
      carriers,
    );

    expect(memberships.get(1)).toMatchObject({
      status: 'INCOMPLETE',
      missing: [{ key: 'freight', label: 'freight' }],
    });
  });

  it('no asigna conciliación a un documento suelto sin vínculos', () => {
    const memberships = computeTemplateMemberships(LOGISTICS, [purchaseInvoice], [], carriers);

    expect(memberships.size).toBe(0);
  });
});

describe('computeTemplateConciliationGroups con estado', () => {
  const purchaseInvoice = { id: 1, documentType: 'factura', fiscalDirection: 'RECEIVED', supplierId: SUPPLIER_ID };
  const deliveryNote = { id: 2, documentType: 'remito', fiscalDirection: 'RECEIVED', supplierId: SUPPLIER_ID };
  const lonelyInvoice = { id: 7, documentType: 'factura', fiscalDirection: 'RECEIVED', supplierId: SUPPLIER_ID };

  it('debe devolver los circuitos en curso con el requisito que falta', () => {
    const groups = computeTemplateConciliationGroups(
      LOGISTICS,
      [purchaseInvoice, deliveryNote, lonelyInvoice],
      [link(1, 2)],
      carriers,
      'INCOMPLETE',
    );

    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ coreDocumentIds: [1, 2], missingKeys: ['freight'] });
  });

  it('no debe incluir comprobantes sueltos entre los incompletos', () => {
    const groups = computeTemplateConciliationGroups(LOGISTICS, [lonelyInvoice], [], carriers, 'INCOMPLETE');

    expect(groups).toEqual([]);
  });
});
