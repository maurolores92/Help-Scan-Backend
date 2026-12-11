import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Client } from '../client.model';
import { Document } from '../../documents/document.model';
import { evaluateClientRoleInDocument } from '../helpers/client-document-matching.helper';

const ROLE_MATCHING_ATTRIBUTES = [
  'id',
  'clientId',
  'supplierId',
  'issuerName',
  'issuerTaxId',
  'recipientName',
  'recipientTaxId',
  'recipientEmail',
];

/**
 * Determina qué comprobantes de la compañía pertenecen a un cliente/proveedor
 * (como emisor, destinatario o proveedor asignado). Base de las vistas de conciliación por cliente.
 */
@Injectable()
export class ClientDocumentScopeService {
  constructor(
    @InjectModel(Client) private readonly clientModel: typeof Client,
    @InjectModel(Document) private readonly documentModel: typeof Document,
  ) {}

  async findDocumentIds(clientId: number, companyId: number): Promise<Set<number>> {
    const client = await this.clientModel.findOne({ where: { id: clientId, companyId } });
    if (!client) {
      throw new NotFoundException(`Cliente #${clientId} no encontrado en tu compañía`);
    }

    const docs = (await this.documentModel.findAll({
      where: { companyId },
      attributes: ROLE_MATCHING_ATTRIBUTES,
      raw: true,
    })) as unknown as Array<Record<string, any>>;

    const ids = new Set<number>();
    for (const doc of docs) {
      const linkedAsSupplier = Number(doc.supplierId) === Number(client.id);
      if (linkedAsSupplier || evaluateClientRoleInDocument(client, doc as any).matches) {
        ids.add(Number(doc.id));
      }
    }
    return ids;
  }
}
