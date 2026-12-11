import { PassThrough } from 'stream';
import { PDFDocument } from 'pdf-lib';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { DocumentBundleDownloadService } from './document-bundle-download.service';
import { DocumentBundleContextService } from './document-bundle-context.service';
import { DocumentLinkType } from '../models/document-link.model';
import * as storagePathUtil from '../../../common/utils/storage-path.util';
import * as vaultCryptoUtil from '../../../common/utils/vault-crypto.util';

async function createSamplePdfBuffer(pageCount: number): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < pageCount; i += 1) {
    pdf.addPage([400, 600]);
  }
  return Buffer.from(await pdf.save());
}

describe('DocumentBundleDownloadService', () => {
  const companyId = 7;
  let tempDir: string;
  let ocTempPath: string;
  let remTempPath: string;
  let facTempPath: string;
  let documentModel: any;
  let documentLinkModel: any;
  let auditService: any;
  let service: DocumentBundleDownloadService;

  beforeAll(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'helpscan-bundle-test-'));
    ocTempPath = path.join(tempDir, 'oc45.pdf.enc');
    remTempPath = path.join(tempDir, 'rem1234.pdf.enc');
    facTempPath = path.join(tempDir, 'fac44924.pdf.enc');
    fs.writeFileSync(ocTempPath, 'placeholder');
    fs.writeFileSync(remTempPath, 'placeholder');
    fs.writeFileSync(facTempPath, 'placeholder');
  });

  afterAll(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  const ocDoc = {
    id: 10,
    companyId,
    documentType: 'orden_compra',
    documentLetter: null,
    fiscalDirection: 'RECEIVED',
    pointOfSale: null,
    documentNumber: '00045',
    documentDate: '2026-11-28',
    originalName: 'oc45.pdf',
    filePath: 'vault/7/oc45.pdf.enc',
    fileName: 'oc45.pdf.enc',
    supplier: { name: 'Procopias S.R.L.' },
    client: null,
  };

  const remitoDoc = {
    id: 20,
    companyId,
    documentType: 'remito',
    documentLetter: 'R',
    fiscalDirection: 'RECEIVED',
    pointOfSale: '00001',
    documentNumber: '00001234',
    documentDate: '2026-12-01',
    originalName: 'rem1234.pdf',
    filePath: 'vault/7/rem1234.pdf.enc',
    fileName: 'rem1234.pdf.enc',
    supplier: { name: 'Procopias S.R.L.' },
    client: null,
  };

  const facturaDoc = {
    id: 30,
    companyId,
    documentType: 'factura',
    documentLetter: 'A',
    fiscalDirection: 'RECEIVED',
    pointOfSale: '00003',
    documentNumber: '00044924',
    documentDate: '2026-12-02',
    originalName: 'fac44924.pdf',
    filePath: 'vault/7/fac44924.pdf.enc',
    fileName: 'fac44924.pdf.enc',
    supplier: { name: 'Procopias S.R.L.' },
    client: null,
  };

  let conciliationEvaluation: any;

  beforeEach(() => {
    documentModel = {
      findOne: jest.fn(),
      findAll: jest.fn(),
    };
    documentLinkModel = {
      findAll: jest.fn(),
    };
    auditService = {
      log: jest.fn().mockResolvedValue(undefined),
    };
    const completePurchase = [{ status: 'COMPLETE', templateName: 'Conciliación de Compra' }];
    conciliationEvaluation = {
      evaluateMemberships: jest.fn().mockResolvedValue(
        new Map([10, 20, 30].map((id) => [id, completePurchase])),
      ),
    };
    service = new DocumentBundleDownloadService(
      new DocumentBundleContextService(documentModel, documentLinkModel, conciliationEvaluation),
      auditService,
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('traverses 2-hop conciliation chain (Factura <-> Remito <-> OC) and builds preview info', async () => {
    documentModel.findOne.mockResolvedValue(facturaDoc);
    documentLinkModel.findAll.mockResolvedValue([
      {
        sourceDocumentId: 20,
        targetDocumentId: 10,
        linkType: DocumentLinkType.ORDER_FULFILLMENT,
      },
      {
        sourceDocumentId: 30,
        targetDocumentId: 20,
        linkType: DocumentLinkType.BILLING_FROM_DELIVERY,
      },
    ]);
    documentModel.findAll.mockResolvedValue([facturaDoc, remitoDoc, ocDoc]);

    const info = await service.getBundlePreviewInfo(30, companyId);

    expect(info.hasAssociations).toBe(true);
    expect(info.isCompleteConciliation).toBe(true);
    expect(info.completedConciliations).toEqual(['Conciliación de Compra']);
    expect(info.totalDocuments).toBe(3);
    expect(info.singleFileName).toBe(
      'PROCOPIAS-SRL_FAC-A_00003-00044924_2026-12-02.pdf',
    );
    expect(info.mergedFileName).toBe(
      'PROCOPIAS-SRL_CONCILIACION_OC-00045_2026-12-02.pdf',
    );
    expect(info.zipFileName).toBe(
      'PROCOPIAS-SRL_CONCILIACION_OC-00045_2026-12-02.zip',
    );
    expect(info.documents.map((d) => d.id)).toEqual([10, 20, 30]);
    expect(info.documents[2].isCurrent).toBe(true);
  });

  it('merges associated PDFs in canonical order into a single valid PDF', async () => {
    const pdf1 = await createSamplePdfBuffer(1);
    const pdf2 = await createSamplePdfBuffer(2);
    const pdf3 = await createSamplePdfBuffer(1);

    documentModel.findOne.mockResolvedValue(facturaDoc);
    documentLinkModel.findAll.mockResolvedValue([
      {
        sourceDocumentId: 20,
        targetDocumentId: 10,
        linkType: DocumentLinkType.ORDER_FULFILLMENT,
      },
      {
        sourceDocumentId: 30,
        targetDocumentId: 20,
        linkType: DocumentLinkType.BILLING_FROM_DELIVERY,
      },
    ]);
    documentModel.findAll.mockResolvedValue([facturaDoc, ocDoc, remitoDoc]);

    jest
      .spyOn(storagePathUtil, 'resolveSafeStorageFilePath')
      .mockImplementation((filePath) => {
        if (filePath.includes('oc45')) return ocTempPath;
        if (filePath.includes('rem1234')) return remTempPath;
        return facTempPath;
      });
    jest
      .spyOn(vaultCryptoUtil, 'readDecryptedVaultFile')
      .mockImplementation((fullPath) => {
        if (fullPath.includes('oc45')) return pdf1;
        if (fullPath.includes('rem1234')) return pdf2;
        return pdf3;
      });

    const headers: Record<string, string> = {};
    let sentBuffer: Buffer | null = null;
    const mockRes: any = {
      set: jest.fn((h: Record<string, string>) => Object.assign(headers, h)),
      send: jest.fn((buf: Buffer) => {
        sentBuffer = buf;
      }),
    };

    await service.streamAssociatedBundle({
      documentId: 30,
      companyId,
      actorUserId: 99,
      mode: 'merged',
      res: mockRes,
    });

    expect(headers['Content-Type']).toBe('application/pdf');
    expect(headers['Content-Disposition']).toBe(
      'attachment; filename="PROCOPIAS-SRL_CONCILIACION_OC-00045_2026-12-02.pdf"',
    );
    expect(sentBuffer).not.toBeNull();

    const parsed = await PDFDocument.load(sentBuffer!);
    expect(parsed.getPageCount()).toBe(4);
  });

  it('streams a valid ZIP archive with ordered administrative filenames', async () => {
    // Factura + Remito asociados sin cerrar ninguna conciliación: el archivo se llama "ASOCIADOS".
    conciliationEvaluation.evaluateMemberships.mockResolvedValue(new Map());
    const pdf1 = await createSamplePdfBuffer(1);
    const pdf2 = await createSamplePdfBuffer(1);

    documentModel.findOne.mockResolvedValue(facturaDoc);
    documentLinkModel.findAll.mockResolvedValue([
      {
        sourceDocumentId: 30,
        targetDocumentId: 20,
        linkType: DocumentLinkType.BILLING_FROM_DELIVERY,
      },
    ]);
    documentModel.findAll.mockResolvedValue([facturaDoc, remitoDoc]);

    jest
      .spyOn(storagePathUtil, 'resolveSafeStorageFilePath')
      .mockImplementation((filePath) =>
        filePath.includes('rem1234') ? remTempPath : facTempPath,
      );
    jest
      .spyOn(vaultCryptoUtil, 'readDecryptedVaultFile')
      .mockImplementation((fullPath) =>
        fullPath.includes('rem1234') ? pdf1 : pdf2,
      );

    const headers: Record<string, string> = {};
    const passThrough = new PassThrough();
    const appendedEntries: Array<{ name: string; size: number }> = [];
    const fakeArchive = {
      on: jest.fn(),
      pipe: jest.fn(),
      append: jest.fn((buf: Buffer, opts: { name: string }) => {
        appendedEntries.push({ name: opts.name, size: buf.length });
      }),
      finalize: jest.fn().mockResolvedValue(undefined),
    };
    jest
      .spyOn(service as any, 'createZipArchive')
      .mockResolvedValue(fakeArchive);

    const mockRes: any = Object.assign(passThrough, {
      headersSent: false,
      set: jest.fn((h: Record<string, string>) => Object.assign(headers, h)),
      status: jest.fn().mockReturnThis(),
    });

    await service.streamAssociatedBundle({
      documentId: 30,
      companyId,
      actorUserId: 99,
      mode: 'zip',
      res: mockRes,
    });

    expect(headers['Content-Type']).toBe('application/zip');
    expect(headers['Content-Disposition']).toBe(
      'attachment; filename="PROCOPIAS-SRL_ASOCIADOS_FAC-A-00003-00044924_2026-12-02.zip"',
    );
    expect(fakeArchive.pipe).toHaveBeenCalledWith(mockRes);
    expect(appendedEntries.map((e) => e.name)).toEqual([
      '01_PROCOPIAS-SRL_REM_00001-00001234_2026-12-01.pdf',
      '02_PROCOPIAS-SRL_FAC-A_00003-00044924_2026-12-02.pdf',
    ]);
    expect(appendedEntries[0].size).toBe(pdf1.length);
    expect(appendedEntries[1].size).toBe(pdf2.length);
    expect(fakeArchive.finalize).toHaveBeenCalledTimes(1);
  });
});
