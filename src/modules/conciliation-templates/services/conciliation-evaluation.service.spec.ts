import { ConciliationEvaluationService } from './conciliation-evaluation.service';
import {
  ConciliationCounterparty,
  ConciliationDirection,
} from '../conciliation-requirement.types';

const requirement = (key: string, documentType: any) => ({
  key,
  label: key,
  documentType,
  fiscalDirection: ConciliationDirection.ANY,
  counterparty: ConciliationCounterparty.ANY,
  minCount: 1,
});

const buildTemplate = (id: number, circuitScope: 'purchases' | 'sales') => ({
  id,
  name: circuitScope === 'sales' ? 'Venta' : 'Compra',
  circuitScope,
  requirements: [
    requirement('remito', 'remito'),
    requirement('factura', 'factura'),
  ],
});

const doc = (id: number, documentType: string, status: string) => ({
  id,
  documentType,
  fiscalDirection: 'EMITTED',
  status,
  documentDate: '2026-12-01',
  documentNumber: `N-${id}`,
  clientId: null,
  supplierId: null,
});

/** Dos legajos Remito + Factura: el 1-2 sin validar y el 10-11 validado por completo. */
describe('ConciliationEvaluationService', () => {
  const companyId = 9;
  const purchases = buildTemplate(1, 'purchases');
  const sales = buildTemplate(2, 'sales');

  let templatesService: any;
  let service: ConciliationEvaluationService;

  beforeEach(() => {
    templatesService = {
      findByCompany: jest.fn().mockResolvedValue([purchases, sales]),
      resolveForCompany: jest.fn(),
    };
    const graphLoader: any = {
      load: jest.fn().mockResolvedValue({
        docs: [
          doc(1, 'remito', 'VALIDATED'),
          doc(2, 'factura', 'PROCESSED'),
          doc(10, 'remito', 'VALIDATED'),
          doc(11, 'factura', 'VALIDATED'),
        ],
        links: [
          { sourceDocumentId: 2, targetDocumentId: 1, createdAt: '2026-12-02' },
          {
            sourceDocumentId: 11,
            targetDocumentId: 10,
            createdAt: '2026-12-03',
          },
        ],
        carrierClientIds: new Set(),
      }),
    };
    service = new ConciliationEvaluationService(templatesService, graphLoader);
  });

  it('no debe evaluar nada si no se indica una conciliación (no hay una por defecto)', async () => {
    // Arrange
    templatesService.resolveForCompany.mockResolvedValue(null);

    // Act
    const result = await service.evaluate(companyId);

    // Assert
    expect(result.templateId).toBeNull();
    expect(result.groups).toEqual([]);
    expect(result.pendingApprovalKeys.size).toBe(0);
  });

  it('debe dejar "Por Aprobar" los legajos de ventas con documentos sin validar', async () => {
    // Arrange
    templatesService.findByCompany.mockResolvedValue([sales]);

    // Act
    const [summary] = await service.summarize(companyId);

    // Assert
    expect(summary).toEqual(
      expect.objectContaining({
        templateId: 2,
        completeCount: 1,
        pendingApprovalCount: 1,
      }),
    );
  });

  it('no debe pedir aprobación en las conciliaciones de compras', async () => {
    // Arrange
    templatesService.resolveForCompany.mockResolvedValue(purchases);

    // Act
    const evaluation = await service.evaluate(companyId);

    // Assert
    expect(evaluation.groups).toHaveLength(2);
    expect(evaluation.pendingApprovalKeys.size).toBe(0);
  });

  it('debe identificar el legajo de ventas pendiente al evaluar la plantilla', async () => {
    // Arrange
    templatesService.resolveForCompany.mockResolvedValue(sales);

    // Act
    const evaluation = await service.evaluate(companyId, 2);

    // Assert
    const pending = evaluation.groups.filter((g) =>
      evaluation.pendingApprovalKeys.has(g.circuitKey),
    );
    expect(pending.map((g) => [...g.allDocumentIds].sort())).toEqual([[1, 2]]);
  });

  it('debe mostrar solo las conciliaciones del módulo pedido', async () => {
    // Arrange
    const options = { circuitScope: 'sales' as const };

    // Act
    const summaries = await service.summarize(companyId, options);

    // Assert
    expect(summaries.map((s) => s.name)).toEqual(['Venta']);
  });
});
