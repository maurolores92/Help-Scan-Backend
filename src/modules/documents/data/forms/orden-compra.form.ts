import {
  CURRENCY_OPTIONS,
  DefaultDocumentFormSeed,
  TAX_CONDITIONS,
} from './form-shared.constants';

export const ORDEN_COMPRA_FORM_SEED: DefaultDocumentFormSeed = {
  code: 'orden_compra',
  label: 'Orden de Compra',
  description:
    'Orden de Compra recibida de un cliente (para precargar Pedido de Venta) o emitida a un proveedor, con ítems, cantidades y condiciones comerciales.',
  icon: 'tabler:shopping-cart',
  displayOrder: 4,
  version: 3,
  matchAliases: ['orden_compra', 'orden_de_compra', 'purchase_order', 'oc'],
  aiExtractionGuide:
    'En una Orden de Compra (OC), el EMISOR (issuer) es quien emite la OC (empresa compradora) y el DESTINATARIO (recipient) es el proveedor al que va dirigida. Extraer N° de OC, fecha de emisión, fecha esperada de entrega, lugar de entrega, solicitante, aprobador, condición IVA, descuentos e ítems/cantidades solicitadas.',
  sectionsSchema: [
    {
      id: 'oc_header',
      title: '1. Datos de la Orden de Compra',
      icon: 'tabler:shopping-cart',
      fields: [
        {
          key: 'orderScope',
          target: 'custom',
          label: 'Sentido de la OC',
          fieldType: 'select',
          colSpan: 4,
          options: [
            'OC Recibida de Cliente (Pedido de Venta)',
            'OC Emitida a Proveedor (Compra)',
          ],
          aiAttrKeys: ['tipo_orden_compra', 'alcance_oc'],
        },
        { key: 'documentNumber', target: 'core', label: 'N° de Orden de Compra', fieldType: 'text', colSpan: 4, required: true },
        { key: 'documentDate', target: 'core', label: 'Fecha de Emisión', fieldType: 'date', colSpan: 4, required: true },
        { key: 'dueDate', target: 'core', label: 'Fecha de Entrega Requerida', fieldType: 'date', colSpan: 4 },
        { key: 'department', target: 'core', label: 'Sector / Centro de Costos', fieldType: 'text', colSpan: 4 },
        { key: 'branch', target: 'core', label: 'Sucursal / Depósito', fieldType: 'text', colSpan: 4 },
        { key: 'approvedBy', target: 'custom', label: 'Autorizado / Aprobado por', fieldType: 'text', colSpan: 12, aiAttrKeys: ['aprobado_por', 'autorizado_por'] },
      ],
    },
    {
      id: 'oc_parties',
      title: '2. Emisor de la OC (Comprador) y Destinatario (Proveedor)',
      icon: 'tabler:building-store',
      fields: [
        { key: 'issuerName', target: 'core', label: 'Emisor OC (Empresa Compradora)', fieldType: 'text', colSpan: 7, required: true },
        { key: 'issuerTaxId', target: 'core', label: 'CUIT Emisor OC', fieldType: 'cuit', colSpan: 5 },
        { key: 'recipientName', target: 'core', label: 'Destinatario OC (Proveedor)', fieldType: 'text', colSpan: 7 },
        { key: 'recipientTaxId', target: 'core', label: 'CUIT Destinatario / Proveedor', fieldType: 'cuit', colSpan: 5 },
        { key: 'taxCondition', target: 'core', label: 'Condición IVA Comprador', fieldType: 'select', colSpan: 4, options: TAX_CONDITIONS },
        { key: 'responsiblePerson', target: 'core', label: 'Solicitante / Contacto Compras', fieldType: 'text', colSpan: 4 },
        { key: 'recipientEmail', target: 'core', label: 'Email Notificación', fieldType: 'text', colSpan: 4 },
        { key: 'deliveryAddress', target: 'core', label: 'Dirección de Entrega Pactada', fieldType: 'text', colSpan: 12 },
      ],
    },
    {
      id: 'oc_financial',
      title: '3. Condiciones e Importes',
      icon: 'tabler:cash',
      fields: [
        { key: 'currency', target: 'core', label: 'Moneda', fieldType: 'select', colSpan: 3, defaultValue: 'ARS', options: CURRENCY_OPTIONS },
        { key: 'grossSubtotal', target: 'custom', label: 'Subtotal Bruto', fieldType: 'currency', colSpan: 3, aiAttrKeys: ['subtotal_bruto'] },
        { key: 'discountAmount', target: 'custom', label: 'Descuento ($)', fieldType: 'currency', colSpan: 3, aiAttrKeys: ['descuento', 'bonificacion'] },
        { key: 'discountPercent', target: 'custom', label: '% Descuento', fieldType: 'number', colSpan: 3, aiAttrKeys: ['descuento_porcentaje', 'bonificacion_porcentaje'] },
        { key: 'netAmount', target: 'core', label: 'Subtotal Neto', fieldType: 'currency', colSpan: 4 },
        { key: 'taxAmount', target: 'core', label: 'IVA Estimado', fieldType: 'currency', colSpan: 4 },
        { key: 'totalAmount', target: 'core', label: 'Total Autorizado', fieldType: 'currency', colSpan: 4 },
        { key: 'paymentTerms', target: 'core', label: 'Condición de Pago Pactada', fieldType: 'text', colSpan: 6 },
        { key: 'paymentMethod', target: 'core', label: 'Medio de Pago', fieldType: 'text', colSpan: 6 },
      ],
    },
    {
      id: 'oc_items',
      title: '4. Artículos / Servicios Solicitados',
      icon: 'tabler:list-details',
      fields: [
        { key: 'items', target: 'core', label: 'Ítems de Compra', fieldType: 'items_table', colSpan: 12 },
        { key: 'summary', target: 'core', label: 'Resumen / Condiciones', fieldType: 'textarea', colSpan: 6 },
        { key: 'validationNotes', target: 'core', label: 'Notas Internas', fieldType: 'textarea', colSpan: 6 },
      ],
    },
  ],
};
