import { DocumentFiscalDirection } from '../document.model';
import {
  classifyDocumentFiscalDirection,
  CompanyFiscalIdentity,
  doesPartyMatchCompany,
  resolveClientPartyForDocument,
} from './document-direction.helper';

describe('document-direction.helper', () => {
  const companyProfile: CompanyFiscalIdentity = {
    id: 1,
    name: 'HelpCopies S.A.',
    legalName: 'HELPCOPIES SOLUCIONES DIGITALES S.R.L.',
    tradeName: 'HelpScan',
    taxId: '30-71234567-9',
    phone: '+54 11 4000-5555',
    email: 'facturacion@helpcopies.com',
    address: 'Av. Corrientes 1234, CABA',
  };

  it('clasifica como EMITTED cuando el CUIT del emisor coincide con la empresa', () => {
    const dir = classifyDocumentFiscalDirection(companyProfile, {
      issuerName: 'HELPCOPIES S.A.',
      issuerTaxId: '30712345679',
      recipientName: 'Cliente Demo SRL',
      recipientTaxId: '30-99887766-1',
    });

    expect(dir).toBe(DocumentFiscalDirection.EMITTED);
  });

  it('clasifica como RECEIVED cuando el CUIT del receptor coincide con la empresa', () => {
    const dir = classifyDocumentFiscalDirection(companyProfile, {
      issuerName: 'Proveedor Papelero S.A.',
      issuerTaxId: '30-55443322-1',
      recipientName: 'HELPCOPIES SOLUCIONES DIGITALES SRL',
      recipientTaxId: '30-71234567-9',
    });

    expect(dir).toBe(DocumentFiscalDirection.RECEIVED);
  });

  it('clasifica por Razón Social / Nombre Comercial o teléfono/dirección cuando falta el CUIT', () => {
    expect(
      classifyDocumentFiscalDirection(companyProfile, {
        issuerName: 'HelpScan',
        recipientName: 'Estudio Contable Perez',
      }),
    ).toBe(DocumentFiscalDirection.EMITTED);

    expect(
      classifyDocumentFiscalDirection(companyProfile, {
        issuerName: 'Servicios Internet S.A.',
        recipientName: 'Consumidor Final',
        recipientPhone: '11-4000-5555',
        deliveryAddress: 'Av. Corrientes 1234',
      }),
    ).toBe(DocumentFiscalDirection.RECEIVED);
  });

  it('retorna UNKNOWN cuando ningún CUIT/nombre/dato coincide con la empresa', () => {
    const dir = classifyDocumentFiscalDirection(companyProfile, {
      issuerName: 'Empresa Ajena S.A.',
      issuerTaxId: '30-11111111-1',
      recipientName: 'Otro Tercero SRL',
      recipientTaxId: '30-22222222-2',
    });

    expect(dir).toBe(DocumentFiscalDirection.UNKNOWN);
  });

  it('detecta correctamente si una contraparte es la propia empresa para evitar auto-crearla como Cliente', () => {
    expect(
      doesPartyMatchCompany(companyProfile, {
        name: 'HelpCopies S.A.',
        taxId: '30-71234567-9',
      }),
    ).toBe(true);

    expect(
      doesPartyMatchCompany(companyProfile, {
        name: 'Cliente Externo S.A.',
        taxId: '30-99887766-1',
      }),
    ).toBe(false);
  });

  it('en Órdenes de Compra recibidas de un cliente vincula al Emisor como Cliente y no al Destinatario proveedor en OC emitidas', () => {
    const receivedPo = resolveClientPartyForDocument({
      documentType: 'orden_compra',
      fiscalDirection: DocumentFiscalDirection.RECEIVED,
      issuerName: 'Cliente Corporativo S.A.',
      issuerTaxId: '30-99887766-1',
      recipientName: 'HelpCopies S.A.',
      recipientTaxId: '30-71234567-9',
    });

    expect(receivedPo.shouldLinkClient).toBe(true);
    expect(receivedPo.targetSide).toBe('issuer');
    expect(receivedPo.allowPurchaseOrderClient).toBe(true);
    expect(receivedPo.party?.recipientName).toBe('Cliente Corporativo S.A.');
    expect(receivedPo.party?.recipientTaxId).toBe('30-99887766-1');

    const emittedPo = resolveClientPartyForDocument({
      documentType: 'orden_compra',
      fiscalDirection: DocumentFiscalDirection.EMITTED,
      issuerName: 'HelpCopies S.A.',
      issuerTaxId: '30-71234567-9',
      recipientName: 'Proveedor Insumos SRL',
      recipientTaxId: '30-55443322-1',
    });

    expect(emittedPo.shouldLinkClient).toBe(false);
    expect(emittedPo.targetSide).toBeNull();
  });
});
