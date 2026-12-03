import {
  buildAdministrativeBundleFilename,
  buildAdministrativeDocumentFilename,
  buildOrderedZipEntryNames,
  resolveCounterpartyNameForFilename,
  sortDocumentsForAdministrativeBundle,
} from './document-filename.helper';

describe('document-filename.helper', () => {
  it('generates administrative filename with counterparty first for received invoice', () => {
    const name = buildAdministrativeDocumentFilename({
      id: 42,
      documentType: 'factura',
      documentLetter: 'A',
      fiscalDirection: 'RECEIVED',
      pointOfSale: '00003',
      documentNumber: '00044924',
      documentDate: '2026-12-02',
      issuerName: 'Procopias S.R.L.',
      recipientName: 'Mi Empresa S.A.',
    });

    expect(name).toBe('PROCOPIAS-SRL_FAC-A_00003-00044924_2026-12-02.pdf');
  });

  it('never picks the tenant own company name on a received customer Purchase Order', () => {
    const name = buildAdministrativeDocumentFilename({
      id: 99,
      documentType: 'orden_compra',
      fiscalDirection: 'RECEIVED',
      documentNumber: '90388-0002-105502',
      documentDate: '2026-09-01',
      issuerName: 'COARCO S.A.',
      recipientName: 'HELP COPIES S.R.L.',
      company: {
        id: 1,
        name: 'Help Copies S.R.L.',
        legalName: 'HELP COPIES S.R.L.',
        taxId: '30-70987654-3',
      },
    });

    expect(name).toBe('COARCO-SA_OC_90388-0002-105502_2026-09-01.pdf');
  });

  it('picks supplier/recipient as counterparty for emitted Purchase Order in purchases circuit', () => {
    const counterparty = resolveCounterpartyNameForFilename({
      documentType: 'orden_compra',
      fiscalDirection: 'RECEIVED',
      issuerName: 'Mi Empresa S.A.',
      recipientName: 'Distribuidora del Norte S.A.',
    });

    expect(counterparty).toBe('DISTRIBUIDORA-DEL-NORTE-SA');
  });

  it('picks client as counterparty for emitted sales invoice', () => {
    const name = buildAdministrativeDocumentFilename({
      id: 18,
      documentType: 'factura',
      documentLetter: 'B',
      fiscalDirection: 'EMITTED',
      documentNumber: '00005-00001234',
      documentDate: '2026-11-30',
      issuerName: 'Mi Empresa S.A.',
      recipientName: 'Clínica Cardiovascular Córdoba S.A.',
      client: { name: 'Clínica Cardiovascular Córdoba S.A.' },
    });

    expect(name).toBe('CLINICA-CARDIOVASCULAR-CORDOBA-SA_FAC-B_00005-00001234_2026-11-30.pdf');
  });

  it('sorts documents in canonical administrative bundle order (OC -> Remito -> Factura -> NC -> Recibo)', () => {
    const docs = [
      { id: 10, documentType: 'recibo', documentDate: '2026-12-03' },
      { id: 11, documentType: 'factura', documentDate: '2026-12-02' },
      { id: 12, documentType: 'orden_compra', documentDate: '2026-11-28' },
      { id: 13, documentType: 'nota_credito', documentDate: '2026-12-02' },
      { id: 14, documentType: 'remito', documentDate: '2026-12-01' },
    ];

    const sorted = sortDocumentsForAdministrativeBundle(docs);
    expect(sorted.map((d) => d.documentType)).toEqual([
      'orden_compra',
      'remito',
      'factura',
      'nota_credito',
      'recibo',
    ]);
  });

  it('builds complete conciliation bundle filename using OC as anchor and latest date', () => {
    const docs = [
      {
        id: 1,
        documentType: 'orden_compra',
        fiscalDirection: 'RECEIVED',
        documentNumber: '00045',
        documentDate: '2026-11-28',
        supplier: { name: 'Procopias S.R.L.' },
      },
      {
        id: 2,
        documentType: 'remito',
        fiscalDirection: 'RECEIVED',
        documentNumber: '00001-00001234',
        documentDate: '2026-12-01',
        supplier: { name: 'Procopias S.R.L.' },
      },
      {
        id: 3,
        documentType: 'factura',
        documentLetter: 'A',
        fiscalDirection: 'RECEIVED',
        documentNumber: '00003-00044924',
        documentDate: '2026-12-02',
        supplier: { name: 'Procopias S.R.L.' },
      },
    ];

    expect(
      buildAdministrativeBundleFilename({
        docs,
        primaryDoc: docs[2],
        format: 'pdf',
        isCompleteConciliation: true,
      }),
    ).toBe('PROCOPIAS-SRL_CONCILIACION_OC-00045_2026-12-02.pdf');

    expect(
      buildAdministrativeBundleFilename({
        docs: [docs[1], docs[2]],
        primaryDoc: docs[2],
        format: 'zip',
        isCompleteConciliation: false,
      }),
    ).toBe('PROCOPIAS-SRL_ASOCIADOS_FAC-A-00003-00044924_2026-12-02.zip');
  });

  it('generates ordered and collision-free ZIP entry names', () => {
    const docs = [
      {
        id: 1,
        documentType: 'orden_compra',
        fiscalDirection: 'RECEIVED',
        documentNumber: '00045',
        documentDate: '2026-11-28',
        supplier: { name: 'Procopias S.R.L.' },
      },
      {
        id: 2,
        documentType: 'remito',
        fiscalDirection: 'RECEIVED',
        documentNumber: '00001-00001234',
        documentDate: '2026-12-01',
        supplier: { name: 'Procopias S.R.L.' },
      },
      {
        id: 3,
        documentType: 'factura',
        documentLetter: 'A',
        fiscalDirection: 'RECEIVED',
        documentNumber: '00003-00044924',
        documentDate: '2026-12-02',
        supplier: { name: 'Procopias S.R.L.' },
      },
    ];

    expect(buildOrderedZipEntryNames(docs)).toEqual([
      '01_PROCOPIAS-SRL_OC_00045_2026-11-28.pdf',
      '02_PROCOPIAS-SRL_REM_00001-00001234_2026-12-01.pdf',
      '03_PROCOPIAS-SRL_FAC-A_00003-00044924_2026-12-02.pdf',
    ]);
  });
});
