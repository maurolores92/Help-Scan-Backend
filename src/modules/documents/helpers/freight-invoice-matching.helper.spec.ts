import { MatchableDocumentCandidate } from './document-matching.helper';
import {
  extractFreightReferences,
  findFreightLinkMatches,
} from './freight-invoice-matching.helper';

const freightInvoice = (overrides: Partial<MatchableDocumentCandidate> = {}): MatchableDocumentCandidate => ({
  id: 100,
  documentType: 'factura',
  documentNumber: '0005-00000900',
  supplierId: 50,
  ...overrides,
});

const doc = (id: number, documentType: string, documentNumber: string): MatchableDocumentCandidate => ({
  id,
  documentType,
  documentNumber,
  supplierId: 7,
});

describe('extractFreightReferences', () => {
  it('debe tomar los remitos que la IA devolvió en remitos_referenciados', () => {
    const invoice = freightInvoice({
      extractedAttributes: { remitos_referenciados: ['0001-00001234', '0001-00001235'] },
    });

    const refs = extractFreightReferences(invoice);

    expect(refs.map((r) => r.normalizedCode)).toEqual(['1-1234', '1-1235']);
  });

  it('debe detectar menciones explícitas de remito en la descripción de los ítems', () => {
    const invoice = freightInvoice({
      items: [{ description: 'Flete Rosario - CABA s/ Remito N° 0002-00004567' }],
    });

    const refs = extractFreightReferences(invoice);

    expect(refs.map((r) => r.normalizedCode)).toContain('2-4567');
  });

  it('no debe tomar como referencia el propio número de la factura ni la orden de compra', () => {
    const invoice = freightInvoice({
      purchaseOrderNumber: '4500',
      extractedAttributes: { remitos_referenciados: ['0005-00000900'] },
    });

    const refs = extractFreightReferences(invoice);

    expect(refs).toEqual([]);
  });
});

describe('findFreightLinkMatches', () => {
  it('debe vincular la factura de transporte con el remito que cita de forma exacta', () => {
    const invoice = freightInvoice({ extractedAttributes: { remitos_referenciados: ['0001-00001234'] } });
    const candidates = [doc(1, 'remito', '0001-00001234'), doc(2, 'remito', '0001-00009999')];

    const matches = findFreightLinkMatches(invoice, candidates);

    expect(matches).toEqual([
      { freightInvoiceId: 100, targetDocumentId: 1, reference: '0001-00001234', matchKind: 'exact' },
    ]);
  });

  it('debe vincular también con una factura de mercadería citada', () => {
    const invoice = freightInvoice({ extractedAttributes: { facturas_referenciadas: ['0003-00000077'] } });
    const candidates = [doc(3, 'factura', '0003-00000077')];

    const matches = findFreightLinkMatches(invoice, candidates);

    expect(matches.map((m) => m.targetDocumentId)).toEqual([3]);
  });

  it('no debe vincular si el número citado coincide con más de un comprobante', () => {
    const invoice = freightInvoice({ extractedAttributes: { remitos_referenciados: ['1234'] } });
    const candidates = [doc(1, 'remito', '0001-00001234'), doc(2, 'remito', '0002-00001234')];

    const matches = findFreightLinkMatches(invoice, candidates);

    expect(matches).toEqual([]);
  });

  it('debe aceptar coincidencia sin punto de venta solo cuando es única', () => {
    const invoice = freightInvoice({ extractedAttributes: { remitos_referenciados: ['1234'] } });
    const candidates = [doc(1, 'remito', '0001-00001234')];

    const matches = findFreightLinkMatches(invoice, candidates);

    expect(matches).toEqual([
      { freightInvoiceId: 100, targetDocumentId: 1, reference: '1234', matchKind: 'suffix' },
    ]);
  });

  it('no debe vincular cuando la factura no menciona ningún comprobante', () => {
    const invoice = freightInvoice();
    const candidates = [doc(1, 'remito', '0001-00001234')];

    const matches = findFreightLinkMatches(invoice, candidates);

    expect(matches).toEqual([]);
  });

  it('debe ignorar comprobantes que no son remito ni factura', () => {
    const invoice = freightInvoice({ extractedAttributes: { remitos_referenciados: ['0001-00001234'] } });
    const candidates = [doc(1, 'orden_compra', '0001-00001234')];

    const matches = findFreightLinkMatches(invoice, candidates);

    expect(matches).toEqual([]);
  });
});
