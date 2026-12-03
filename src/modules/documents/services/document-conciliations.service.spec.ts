import { DocumentConciliationsService } from './document-conciliations.service';
import { DocumentLinkType } from '../models/document-link.model';

describe('DocumentConciliationsService', () => {
  const companyId = 5;
  let documentModel: any;
  let documentLinkModel: any;
  let documentLinksService: any;
  let service: DocumentConciliationsService;

  const legajo1Docs = [
    {
      id: 1,
      companyId,
      documentType: 'orden_compra',
      documentLetter: null,
      fiscalDirection: 'EMITTED',
      documentNumber: '00045',
      documentDate: '2026-11-28',
      issuerName: 'HELP COPIES S.R.L.',
      recipientName: 'PROCOPIAS S.R.L.',
      source: 'APP_UPLOAD',
      status: 'VALIDATED',
      validatedByUserId: 10,
      validatedAt: '2026-11-29T10:00:00.000Z',
      totalAmount: 100000,
      currency: 'ARS',
      user: { id: 10, name: 'Ana', lastName: 'Gomez' },
    },
    {
      id: 2,
      companyId,
      documentType: 'remito',
      documentLetter: 'R',
      fiscalDirection: 'RECEIVED',
      documentNumber: '00001-00001234',
      documentDate: '2026-12-01',
      issuerName: 'PROCOPIAS S.R.L.',
      issuerTaxId: '30-71111111-2',
      recipientName: 'HELP COPIES S.R.L.',
      source: 'FTP',
      ftpDeviceName: 'Escáner Oficina',
      status: 'VALIDATED',
      validatedByUserId: 10,
      validatedAt: '2026-12-01T14:00:00.000Z',
    },
    {
      id: 3,
      companyId,
      documentType: 'factura',
      documentLetter: 'A',
      fiscalDirection: 'RECEIVED',
      documentNumber: '00003-00044924',
      documentDate: '2026-12-02',
      issuerName: 'PROCOPIAS S.R.L.',
      issuerTaxId: '30-71111111-2',
      recipientName: 'HELP COPIES S.R.L.',
      recipientTaxId: '30-70987654-3',
      source: 'EMAIL',
      status: 'VALIDATED',
      validatedByUserId: 10,
      validatedAt: '2026-12-02T16:00:00.000Z',
      totalAmount: 121000,
      currency: 'ARS',
    },
    {
      id: 4,
      companyId,
      documentType: 'recibo',
      documentLetter: 'X',
      fiscalDirection: 'RECEIVED',
      documentNumber: '00001-00000088',
      documentDate: '2026-12-03',
      issuerName: 'PROCOPIAS S.R.L.',
      recipientName: 'HELP COPIES S.R.L.',
      source: 'APP_UPLOAD',
      status: 'PENDING_APPROVAL',
      totalAmount: 121000,
      currency: 'ARS',
    },
  ];

  const legajo2Docs = [
    {
      id: 10,
      companyId,
      documentType: 'orden_compra',
      fiscalDirection: 'RECEIVED',
      documentNumber: 'OC-900',
      documentDate: '2026-10-01',
      issuerName: 'COARCO S.A.',
      recipientName: 'HELP COPIES S.R.L.',
      source: 'EMAIL',
      status: 'VALIDATED',
    },
    {
      id: 11,
      companyId,
      documentType: 'remito',
      fiscalDirection: 'EMITTED',
      documentNumber: '00002-00000100',
      documentDate: '2026-10-02',
      issuerName: 'HELP COPIES S.R.L.',
      recipientName: 'COARCO S.A.',
      source: 'APP_UPLOAD',
      status: 'VALIDATED',
    },
    {
      id: 12,
      companyId,
      documentType: 'factura',
      documentLetter: 'A',
      fiscalDirection: 'EMITTED',
      documentNumber: '00008-00041818',
      documentDate: '2026-10-03',
      issuerName: 'HELP COPIES S.R.L.',
      recipientName: 'COARCO S.A.',
      source: 'APP_UPLOAD',
      status: 'VALIDATED',
      totalAmount: 250000,
      currency: 'ARS',
    },
  ];

  beforeEach(() => {
    documentModel = {
      findAll: jest.fn(),
    };
    documentLinkModel = {
      findAll: jest.fn(),
    };
    documentLinksService = {
      enrichDocumentsWithBalances: jest.fn(async (_companyId, docs) => docs),
    };
    service = new DocumentConciliationsService(
      documentModel,
      documentLinkModel,
      documentLinksService,
    );
  });

  it('paginates by legajo without splitting circuits and builds exact columns (Emisor, Receptor, OC, Remito, Factura, Extras, Validado)', async () => {
    const allDocs = [...legajo1Docs, ...legajo2Docs];
    documentModel.findAll
      .mockResolvedValueOnce(allDocs) // lightweight company docs
      .mockResolvedValueOnce(legajo1Docs); // hydrated page 1 docs

    documentLinkModel.findAll.mockResolvedValue([
      {
        sourceDocumentId: 2,
        targetDocumentId: 1,
        linkType: DocumentLinkType.ORDER_FULFILLMENT,
        createdAt: '2026-12-01T12:00:00.000Z',
      },
      {
        sourceDocumentId: 3,
        targetDocumentId: 2,
        linkType: DocumentLinkType.BILLING_FROM_DELIVERY,
        createdAt: '2026-12-02T18:00:00.000Z',
      },
      {
        sourceDocumentId: 4,
        targetDocumentId: 3,
        linkType: DocumentLinkType.PAYMENT_IMPUTATION,
        createdAt: '2026-12-03T10:00:00.000Z',
      },
      {
        sourceDocumentId: 11,
        targetDocumentId: 10,
        linkType: DocumentLinkType.ORDER_FULFILLMENT,
        createdAt: '2026-10-02T10:00:00.000Z',
      },
      {
        sourceDocumentId: 12,
        targetDocumentId: 11,
        linkType: DocumentLinkType.BILLING_FROM_DELIVERY,
        createdAt: '2026-10-03T10:00:00.000Z',
      },
    ]);

    const res = await service.findCompleteConciliations(companyId, {
      page: 1,
      limit: 1,
    });

    expect(res.meta).toEqual({
      totalItems: 2,
      totalPages: 2,
      currentPage: 1,
      itemsPerPage: 1,
    });
    expect(res.data).toHaveLength(1);

    const item = res.data[0];
    expect(item.circuitKey).toBe('circuit-1');
    expect(item.primaryDocumentId).toBe(3);
    expect(item.conciliationDate).toBe('2026-12-02T18:00:00.000Z');
    expect(item.issuerName).toBe('PROCOPIAS S.R.L.');
    expect(item.recipientName).toBe('HELP COPIES S.R.L.');
    expect(item.legs.orders[0].documentNumber).toBe('00045');
    expect(item.legs.deliveries[0].documentNumber).toBe('00001-00001234');
    expect(item.legs.invoices[0].documentNumber).toBe('00003-00044924');
    expect(item.legs.extras).toHaveLength(1);
    expect(item.legs.extras[0].documentType).toBe('recibo');
    expect(item.totalInvoicedAmount).toBe(121000);
    expect(item.validatedCount).toBe(3);
    expect(item.totalCount).toBe(4);
    expect(item.allValidated).toBe(false);
    expect(item.documents.map((d) => d.id)).toEqual([1, 2, 3, 4]);
  });
});
