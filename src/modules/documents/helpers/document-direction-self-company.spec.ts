import { DocumentFiscalDirection } from '../document.model';
import {
  classifyDocumentFiscalDirection,
  CompanyFiscalIdentity,
  doesPartyMatchCompany,
  resolveClientPartyForDocument,
  usablePartyTaxIdDigits,
} from './document-direction.helper';

// CUIT válido (dígito verificador AFIP correcto) y una lectura OCR con un dígito errado.
const COMPANY_CUIT = '30-71234567-1';
const OCR_MISREAD_CUIT = '30-71234561-1';

const company: CompanyFiscalIdentity = {
  id: 1,
  name: 'helpcopies',
  legalName: 'helpcopies soluciones digitales srl',
  taxId: COMPANY_CUIT,
};

describe('usablePartyTaxIdDigits', () => {
  it('debe conservar un CUIT con dígito verificador válido', () => {
    // Arrange
    const taxId = COMPANY_CUIT;

    // Act
    const result = usablePartyTaxIdDigits(taxId);

    // Assert
    expect(result).toBe('30712345671');
  });

  it('debe descartar un CUIT que no pasa el dígito verificador (lectura errónea del OCR)', () => {
    // Arrange
    const taxId = OCR_MISREAD_CUIT;

    // Act
    const result = usablePartyTaxIdDigits(taxId);

    // Assert
    expect(result).toBe('');
  });

  it('debe conservar un DNI de 8 dígitos', () => {
    // Arrange
    const taxId = '12345678';

    // Act
    const result = usablePartyTaxIdDigits(taxId);

    // Assert
    expect(result).toBe('12345678');
  });
});

describe('clasificación con CUIT mal leído por el OCR', () => {
  it('debe clasificar como RECIBIDO por nombre cuando el CUIT del receptor está mal leído', () => {
    // Arrange
    const doc = {
      issuerName: 'PROVEEDOR PAPELERO SA',
      issuerTaxId: '30-50001091-2',
      recipientName: 'HELPCOPIES SOLUCIONES DIGITALES S.R.L.',
      recipientTaxId: OCR_MISREAD_CUIT,
    };

    // Act
    const result = classifyDocumentFiscalDirection(company, doc);

    // Assert
    expect(result).toBe(DocumentFiscalDirection.RECEIVED);
  });

  it('debe reconocer a la propia empresa por nombre aunque su CUIT esté mal leído', () => {
    // Arrange
    const party = {
      name: 'HELPCOPIES SOLUCIONES DIGITALES SRL',
      taxId: OCR_MISREAD_CUIT,
    };

    // Act
    const result = doesPartyMatchCompany(company, party);

    // Assert
    expect(result).toBe(true);
  });

  it('no debe reconocer a la propia empresa si el CUIT es válido y distinto aunque el nombre coincida', () => {
    // Arrange
    const party = { name: 'HELPCOPIES', taxId: '30-50001091-2' };

    // Act
    const result = doesPartyMatchCompany(company, party);

    // Assert
    expect(result).toBe(false);
  });
});

describe('resolveClientPartyForDocument con comprobantes sin determinar', () => {
  it('no debe crear cliente para un comprobante sin determinar', () => {
    // Arrange
    const params = {
      documentType: 'factura',
      fiscalDirection: DocumentFiscalDirection.UNKNOWN,
      recipientName: 'HELPCOPIES SRL',
    };

    // Act
    const result = resolveClientPartyForDocument(params);

    // Assert
    expect(result.shouldLinkClient).toBe(false);
  });

  it('debe crear cliente con el receptor de un comprobante emitido', () => {
    // Arrange
    const params = {
      documentType: 'factura',
      fiscalDirection: DocumentFiscalDirection.EMITTED,
      recipientName: 'CLIENTE DEMO SA',
    };

    // Act
    const result = resolveClientPartyForDocument(params);

    // Assert
    expect(result.shouldLinkClient).toBe(true);
    expect(result.party?.recipientName).toBe('CLIENTE DEMO SA');
  });
});
