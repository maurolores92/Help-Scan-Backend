/** Tipos de comprobante que puede exigir una plantilla de conciliación (buckets normalizados). */
export const CONCILIATION_DOCUMENT_TYPES = [
  'factura',
  'remito',
  'orden_compra',
  'nota_pedido',
  'presupuesto',
  'recibo',
  'orden_pago',
  'transferencia_pago',
  'nota_credito',
  'nota_debito',
  'certificado_retencion',
] as const;

export type ConciliationDocumentType =
  (typeof CONCILIATION_DOCUMENT_TYPES)[number];

/** Dirección fiscal exigida: recibido (me lo emitieron), emitido (lo emití yo) o cualquiera. */
export enum ConciliationDirection {
  ANY = 'ANY',
  RECEIVED = 'RECEIVED',
  EMITTED = 'EMITTED',
}

/** Contraparte exigida: cualquiera, solo transportistas o cualquiera que no sea transportista. */
export enum ConciliationCounterparty {
  ANY = 'ANY',
  CARRIER = 'CARRIER',
  NON_CARRIER = 'NON_CARRIER',
}

/** Un requisito de la plantilla: "al menos `minCount` comprobantes de este tipo, dirección y contraparte". */
export interface ConciliationRequirement {
  key: string;
  label: string;
  documentType: ConciliationDocumentType;
  fiscalDirection: ConciliationDirection;
  counterparty: ConciliationCounterparty;
  minCount: number;
}

export const DEFAULT_CONCILIATION_TEMPLATE_NAME = 'Conciliación de Compra';

/**
 * Plantilla precargada en cada compañía: reproduce la conciliación 3-vías histórica
 * (Orden de Compra + Remito + Factura, sin exigir dirección fiscal).
 */
export const DEFAULT_CONCILIATION_REQUIREMENTS: ConciliationRequirement[] = [
  {
    key: 'r1',
    label: 'Orden de Compra',
    documentType: 'orden_compra',
    fiscalDirection: ConciliationDirection.ANY,
    counterparty: ConciliationCounterparty.ANY,
    minCount: 1,
  },
  {
    key: 'r2',
    label: 'Remito',
    documentType: 'remito',
    fiscalDirection: ConciliationDirection.ANY,
    counterparty: ConciliationCounterparty.ANY,
    minCount: 1,
  },
  {
    key: 'r3',
    label: 'Factura',
    documentType: 'factura',
    fiscalDirection: ConciliationDirection.ANY,
    counterparty: ConciliationCounterparty.ANY,
    minCount: 1,
  },
];

/** Módulo de la conciliación: Compras (se ve en Proveedores) o Ventas (en Clientes, requiere aprobación). */
export const CONCILIATION_CIRCUIT_SCOPES = ['purchases', 'sales'] as const;

export type ConciliationCircuitScope =
  (typeof CONCILIATION_CIRCUIT_SCOPES)[number];
