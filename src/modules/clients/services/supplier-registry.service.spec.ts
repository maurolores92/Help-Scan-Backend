import { DocumentFiscalDirection } from '../../documents/document.model';
import { AuditAction, AuditActorType } from '../../audit/audit.model';
import { SupplierRegistryService } from './supplier-registry.service';

const company = {
  id: 4,
  name: 'helpcopies',
  legalName: 'helpcopies soluciones digitales srl',
  taxId: '30-71234567-1',
};

const receivedInvoice = {
  documentType: 'factura',
  fiscalDirection: DocumentFiscalDirection.RECEIVED,
  issuerName: 'PROVEEDOR PAPELERO SA',
  issuerTaxId: '30-50001091-2',
  recipientName: 'HELPCOPIES SOLUCIONES DIGITALES SRL',
  recipientTaxId: '30-71234567-1',
};

describe('SupplierRegistryService', () => {
  let clientModel: { findOne: jest.Mock; create: jest.Mock };
  let auditService: { log: jest.Mock };
  let service: SupplierRegistryService;

  beforeEach(() => {
    clientModel = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn(),
    };
    auditService = { log: jest.fn().mockResolvedValue(undefined) };
    service = new SupplierRegistryService(
      clientModel as any,
      auditService as any,
    );
  });

  it('debe crear al proveedor desde una factura recibida y auditarlo', async () => {
    // Arrange
    clientModel.create.mockResolvedValue({
      id: 50,
      name: 'PROVEEDOR PAPELERO SA',
      taxId: '30-50001091-2',
    });

    // Act
    const result = await service.resolveSupplierIdForDocument(
      4,
      receivedInvoice,
      {
        companyProfile: company,
        actorUserId: 7,
        sourceDocumentName: 'factura.pdf',
      },
    );

    // Assert
    expect(result).toBe(50);
    expect(clientModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: 4,
        name: 'PROVEEDOR PAPELERO SA',
        normalizedTaxId: '30500010912',
        isSupplier: true,
        isCustomer: false,
      }),
    );
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.CREATE,
        actorType: AuditActorType.AI,
        entity: 'Client',
        companyId: 4,
        userId: 7,
      }),
    );
  });

  it('debe marcar como proveedor a un cliente existente con el mismo CUIT', async () => {
    // Arrange
    const existing = {
      id: 12,
      companyId: 4,
      name: 'Proveedor Papelero SA',
      isActive: true,
      isSupplier: false,
      update: jest.fn().mockResolvedValue(undefined),
    };
    clientModel.findOne.mockResolvedValue(existing);

    // Act
    const result = await service.resolveSupplierIdForDocument(
      4,
      receivedInvoice,
      { companyProfile: company },
    );

    // Assert
    expect(result).toBe(12);
    expect(existing.update).toHaveBeenCalledWith(
      expect.objectContaining({ isSupplier: true }),
    );
    expect(clientModel.create).not.toHaveBeenCalled();
  });

  it('no debe registrar a la propia empresa como proveedor', async () => {
    // Arrange
    const selfIssued = {
      ...receivedInvoice,
      issuerName: 'HELPCOPIES SOLUCIONES DIGITALES S.R.L.',
      issuerTaxId: '30-71234567-1',
    };

    // Act
    const result = await service.resolveSupplierIdForDocument(4, selfIssued, {
      companyProfile: company,
    });

    // Assert
    expect(result).toBeNull();
    expect(clientModel.findOne).not.toHaveBeenCalled();
    expect(clientModel.create).not.toHaveBeenCalled();
  });

  it('no debe registrar proveedor para una venta', async () => {
    // Arrange
    const sale = {
      ...receivedInvoice,
      fiscalDirection: DocumentFiscalDirection.EMITTED,
    };

    // Act
    const result = await service.resolveSupplierIdForDocument(4, sale, {
      companyProfile: company,
    });

    // Assert
    expect(result).toBeNull();
    expect(clientModel.create).not.toHaveBeenCalled();
  });

  it('no debe reutilizar una contraparte desactivada', async () => {
    // Arrange
    clientModel.findOne.mockResolvedValue({
      id: 13,
      isActive: false,
      isSupplier: true,
      update: jest.fn(),
    });

    // Act
    const result = await service.resolveSupplierIdForDocument(
      4,
      receivedInvoice,
      { companyProfile: company },
    );

    // Assert
    expect(result).toBeNull();
    expect(clientModel.create).not.toHaveBeenCalled();
  });

  it('no debe crear un proveedor sin nombre utilizable', async () => {
    // Arrange
    const anonymous = {
      ...receivedInvoice,
      issuerName: 'Consumidor Final',
      issuerTaxId: null,
    };

    // Act
    const result = await service.resolveSupplierIdForDocument(4, anonymous, {
      companyProfile: company,
    });

    // Assert
    expect(result).toBeNull();
    expect(clientModel.create).not.toHaveBeenCalled();
  });
});
