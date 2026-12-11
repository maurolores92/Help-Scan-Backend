import { DocumentConciliationsService } from './document-conciliations.service';

describe('DocumentConciliationsService', () => {
  const companyId = 5;
  let documentModel: any;
  let documentLinksService: any;
  let conciliationEvaluation: any;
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

  const leg = (key: string, label: string, documentIds: number[]) => ({
    key,
    label,
    documentIds,
  });

  /** Legajo de compra (OC → Remito → Factura + Recibo) y legajo de venta (OC → Remito → Factura). */
  const purchaseGroup = {
    circuitKey: 'circuit-1',
    coreDocumentIds: [1, 2, 3],
    extraDocumentIds: [4],
    allDocumentIds: [1, 2, 3, 4],
    conciliationDate: '2026-12-02T18:00:00.000Z',
    legs: [
      leg('oc', 'Nº de OC', [1]),
      leg('remito', 'Nº de Remito', [2]),
      leg('factura', 'Nº de Factura', [3]),
    ],
    missingKeys: [],
  };
  const salesGroup = {
    circuitKey: 'circuit-10',
    coreDocumentIds: [10, 11, 12],
    extraDocumentIds: [],
    allDocumentIds: [10, 11, 12],
    conciliationDate: '2026-10-03T10:00:00.000Z',
    legs: [
      leg('oc', 'Nº de OC', [10]),
      leg('remito', 'Nº de Remito', [11]),
      leg('factura', 'Nº de Factura', [12]),
    ],
    missingKeys: [],
  };

  const mockEvaluation = (pendingApprovalKeys: string[] = []) => {
    conciliationEvaluation.evaluate.mockResolvedValue({
      templateId: 1,
      groups: [purchaseGroup, salesGroup],
      documentDateById: new Map(),
      pendingApprovalKeys: new Set(pendingApprovalKeys),
    });
  };

  beforeEach(() => {
    documentModel = {
      findAll: jest.fn(),
    };
    documentLinksService = {
      enrichDocumentsWithBalances: jest.fn(async (_companyId, docs) => docs),
    };
    conciliationEvaluation = {
      evaluate: jest.fn(),
    };
    service = new DocumentConciliationsService(
      documentModel,
      documentLinksService,
      conciliationEvaluation,
    );
  });

  it('pagina por legajo sin partir circuitos y arma las columnas del legajo', async () => {
    // Arrange
    mockEvaluation();
    documentModel.findAll.mockResolvedValueOnce(legajo1Docs);

    // Act
    const res = await service.findCompleteConciliations(companyId, {
      page: 1,
      limit: 1,
    });

    // Assert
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
    expect(
      item.requirementLegs.map((l) => l.documents[0]?.documentNumber),
    ).toEqual(['00045', '00001-00001234', '00003-00044924']);
    expect(item.legs.extras[0].documentType).toBe('recibo');
    expect(item.totalInvoicedAmount).toBe(121000);
    expect(item.validatedCount).toBe(3);
    expect(item.totalCount).toBe(4);
    expect(item.allValidated).toBe(false);
    expect(item.documents.map((d) => d.id)).toEqual([1, 2, 3, 4]);
  });

  it('no muestra en la conciliación los legajos de ventas pendientes de aprobación', async () => {
    // Arrange
    mockEvaluation(['circuit-10']);
    documentModel.findAll.mockResolvedValueOnce(legajo1Docs);

    // Act
    const res = await service.findCompleteConciliations(companyId, {
      page: 1,
      limit: 10,
    });

    // Assert
    expect(res.meta.totalItems).toBe(1);
    expect(res.data.map((item) => item.circuitKey)).toEqual(['circuit-1']);
  });

  it('lista en "Por Aprobar" solo los legajos de ventas sin validación humana', async () => {
    // Arrange
    mockEvaluation(['circuit-10']);
    documentModel.findAll.mockResolvedValueOnce(legajo2Docs);

    // Act
    const res = await service.findCompleteConciliations(companyId, {
      page: 1,
      limit: 10,
      conciliationApproval: 'PENDING',
    });

    // Assert
    expect(res.meta.totalItems).toBe(1);
    expect(res.data.map((item) => item.circuitKey)).toEqual(['circuit-10']);
  });
});
