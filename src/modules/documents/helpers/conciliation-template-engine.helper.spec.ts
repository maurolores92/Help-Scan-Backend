import {
  ConciliationCounterparty,
  ConciliationDirection,
  ConciliationRequirement,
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

/** Circuito 3-vías clásico: Orden de Compra + Remito + Factura, sin exigir dirección ni contraparte. */
const THREE_WAY_REQUIREMENTS: ConciliationRequirement[] = [
  requirement('r1', 'orden_compra'),
  requirement('r2', 'remito'),
  requirement('r3', 'factura'),
];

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

  it('una plantilla OC + Remito + Factura reproduce el circuito 3-vías y suma recibos como extras', () => {
    const order = { id: 4, documentType: 'orden_compra', fiscalDirection: 'EMITTED' };
    const receipt = { id: 5, documentType: 'Recibo', fiscalDirection: 'RECEIVED' };
    const groups = computeTemplateConciliationGroups(
      THREE_WAY_REQUIREMENTS,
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

describe('un mismo comprobante en conciliaciones de tipos distintos', () => {
  /** Logística por envío: factura y remito del proveedor + remito del transportista. */
  const SHIPMENT_LOGISTICS: ConciliationRequirement[] = [
    requirement('supplierInvoice', 'factura', { counterparty: ConciliationCounterparty.NON_CARRIER }),
    requirement('supplierDelivery', 'remito', { counterparty: ConciliationCounterparty.NON_CARRIER }),
    requirement('carrierDelivery', 'remito', { counterparty: ConciliationCounterparty.CARRIER }),
  ];

  /** Pago mensual al transportista: su factura + todos los remitos de transporte que cubre. */
  const CARRIER_PAYMENT: ConciliationRequirement[] = [
    requirement('carrierInvoice', 'factura', { counterparty: ConciliationCounterparty.CARRIER }),
    requirement('carrierDeliveries', 'remito', { counterparty: ConciliationCounterparty.CARRIER }),
  ];

  const supplierDoc = (id: number, documentType: string) => ({
    id,
    documentType,
    fiscalDirection: 'RECEIVED',
    supplierId: SUPPLIER_ID,
  });
  const carrierDoc = (id: number, documentType: string) => ({
    id,
    documentType,
    fiscalDirection: 'RECEIVED',
    supplierId: CARRIER_ID,
  });

  // Envío 1: 11, 12, 13 · Envío 2: 21, 22, 23 · Factura mensual del transportista: 30
  const docs = [
    supplierDoc(11, 'Factura A'),
    supplierDoc(12, 'Remito'),
    carrierDoc(13, 'Remito'),
    supplierDoc(21, 'Factura A'),
    supplierDoc(22, 'Remito'),
    carrierDoc(23, 'Remito'),
    carrierDoc(30, 'Factura A'),
  ];
  const edges = [link(11, 12), link(13, 12), link(21, 22), link(23, 22), link(30, 13), link(30, 23)];

  it('arma una conciliación de logística por envío aunque la factura mensual del transportista los vincule', () => {
    // Arrange / Act
    const groups = computeTemplateConciliationGroups(SHIPMENT_LOGISTICS, docs, edges, carriers);

    // Assert
    expect(groups.map((group) => group.allDocumentIds)).toEqual([
      [11, 12, 13],
      [21, 22, 23],
    ]);
  });

  it('arma la conciliación del transportista con los mismos remitos de transporte usados en logística', () => {
    // Arrange / Act
    const groups = computeTemplateConciliationGroups(CARRIER_PAYMENT, docs, edges, carriers);

    // Assert
    expect(groups).toHaveLength(1);
    expect(groups[0].coreDocumentIds).toEqual([13, 23, 30]);
    expect(groups[0].extraDocumentIds).toEqual([]);
  });

  it('informa que el remito de transporte participa en las dos conciliaciones', () => {
    // Arrange / Act
    const logistics = computeTemplateMemberships(SHIPMENT_LOGISTICS, docs, edges, carriers);
    const payment = computeTemplateMemberships(CARRIER_PAYMENT, docs, edges, carriers);

    // Assert
    expect(logistics.get(13)?.status).toBe('COMPLETE');
    expect(payment.get(13)?.status).toBe('COMPLETE');
    expect(logistics.get(13)?.circuitKey).not.toBe(logistics.get(23)?.circuitKey);
  });
});
