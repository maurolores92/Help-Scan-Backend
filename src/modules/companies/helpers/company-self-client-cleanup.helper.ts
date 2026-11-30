import { Sequelize } from 'sequelize-typescript';
import { AuditService } from '../../audit/audit.service';
import { AuditAction } from '../../audit/audit.model';
import {
  CompanyFiscalIdentity,
  doesPartyMatchCompany,
} from '../../documents/helpers/document-direction.helper';

interface ClientRow {
  id: number;
  name: string;
  tradeName: string | null;
  taxId: string | null;
  update: (values: Record<string, unknown>) => Promise<unknown>;
}

interface ClientModelLike {
  findAll: (options: Record<string, unknown>) => Promise<ClientRow[]>;
}

interface DocumentModelLike {
  update: (
    values: Record<string, unknown>,
    options: Record<string, unknown>,
  ) => Promise<unknown>;
}

/**
 * Indica si un cliente registrado es en realidad la propia empresa.
 * Criterio estricto: CUIT (si ambos lo tienen) o, sin CUIT, Razón Social / Nombre de Fantasía.
 * No usa teléfono, email ni domicilio para evitar desactivar clientes reales que compartan contacto.
 */
export const isClientTheCompanyItself = (
  company: CompanyFiscalIdentity,
  client: Pick<ClientRow, 'name' | 'tradeName' | 'taxId'>,
): boolean =>
  doesPartyMatchCompany(company, { name: client.name, taxId: client.taxId }) ||
  (!client.taxId &&
    Boolean(client.tradeName) &&
    doesPartyMatchCompany(company, { name: client.tradeName }));

/**
 * Desactiva los clientes que corresponden a la propia empresa (creados por error al procesar
 * comprobantes recibidos) y desvincula sus documentos. No borra registros: quedan auditados
 * como inactivos para poder revertirlo.
 * @returns cantidad de clientes desactivados.
 */
export const deactivateClientsMatchingCompany = async (
  sequelize: Sequelize | undefined,
  company: CompanyFiscalIdentity & { id: number },
  auditService: AuditService,
  actorUserId?: number,
): Promise<number> => {
  const clientModel = sequelize?.models?.['Client'] as unknown as
    ClientModelLike | undefined;
  const documentModel = sequelize?.models?.['Document'] as unknown as
    DocumentModelLike | undefined;
  if (!clientModel || typeof clientModel.findAll !== 'function') return 0;

  const clients = await clientModel.findAll({
    where: { companyId: company.id, isActive: true },
    attributes: ['id', 'name', 'tradeName', 'taxId'],
  });

  let deactivatedCount = 0;
  for (const client of clients) {
    if (!isClientTheCompanyItself(company, client)) continue;

    await client.update({ isActive: false });
    if (documentModel && typeof documentModel.update === 'function') {
      await documentModel.update(
        { clientId: null },
        { where: { companyId: company.id, clientId: client.id } },
      );
      await documentModel.update(
        { supplierId: null },
        { where: { companyId: company.id, supplierId: client.id } },
      );
    }
    await auditService.log({
      action: AuditAction.STATUS_CHANGE,
      entity: 'Client',
      entityId: client.id,
      companyId: company.id,
      userId: actorUserId,
      payload: { isActive: false, reason: 'SELF_COMPANY' },
      description: `Desactivó el cliente '${client.name}' por corresponder a la propia empresa`,
    });
    deactivatedCount++;
  }

  return deactivatedCount;
};
