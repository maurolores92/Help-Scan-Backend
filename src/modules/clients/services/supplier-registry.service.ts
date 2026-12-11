import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { Client } from '../client.model';
import { formatTaxIdDisplay, inferTaxIdType } from '../clients.service';
import { AuditService } from '../../audit/audit.service';
import { AuditAction, AuditActorType } from '../../audit/audit.model';
import {
  CompanyFiscalIdentity,
  doesPartyMatchCompany,
  usablePartyTaxIdDigits,
} from '../../documents/helpers/document-direction.helper';
import {
  resolveSupplierPartyForDocument,
  SupplierParty,
  SupplierPartyInput,
} from '../../documents/helpers/document-supplier-party.helper';

export interface SupplierResolutionContext {
  companyProfile?: CompanyFiscalIdentity | null;
  actorUserId?: number | null;
  sourceDocumentName?: string | null;
}

const PLACEHOLDER_NAMES = new Set([
  'no detectado',
  's/d',
  'n/a',
  'desconocido',
  'sin especificar',
  'consumidor final',
]);

const MIN_NAME_LENGTH = 3;

const clip = (value: string | null, max: number): string | null =>
  value ? value.slice(0, max) : null;

const validEmailOrNull = (email: string | null): string | null =>
  email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ? email.slice(0, 120)
    : null;

/**
 * @service SupplierRegistryService
 * Registro automático de proveedores a partir de comprobantes recibidos (y OC emitidas).
 * Los proveedores comparten la tabla `clients` con la marca `isSupplier`; una misma
 * contraparte puede ser cliente y proveedor a la vez.
 */
@Injectable()
export class SupplierRegistryService {
  constructor(
    @InjectModel(Client) private readonly clientModel: typeof Client,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Devuelve el id del proveedor del comprobante (buscándolo o creándolo), o `null` si el
   * comprobante no tiene proveedor (ventas, sin determinar) o la contraparte es la propia empresa.
   */
  async resolveSupplierIdForDocument(
    companyId: number,
    input: SupplierPartyInput,
    context: SupplierResolutionContext = {},
  ): Promise<number | null> {
    const party = resolveSupplierPartyForDocument(input);
    if (!party) return null;

    if (
      context.companyProfile &&
      doesPartyMatchCompany(context.companyProfile, {
        name: party.name,
        taxId: party.taxId,
      })
    ) {
      return null;
    }

    const supplier = await this.resolveOrCreateSupplier(
      companyId,
      party,
      context,
    );

    return supplier?.id ?? null;
  }

  /**
   * Busca la contraparte por CUIT (o por nombre si el comprobante no trae CUIT legible) y la
   * marca como proveedor; si no existe, la crea. Contrapartes inactivas no se reutilizan ni recrean.
   */
  async resolveOrCreateSupplier(
    companyId: number,
    party: SupplierParty,
    context: SupplierResolutionContext = {},
  ): Promise<Client | null> {
    if (!companyId || companyId <= 0) return null;

    const digits = usablePartyTaxIdDigits(party.taxId);
    const validDigits =
      digits.length >= 7 && digits.length <= 15 ? digits : null;
    const name = party.name?.trim() || null;
    const hasUsableName =
      Boolean(name) &&
      name!.length >= MIN_NAME_LENGTH &&
      !PLACEHOLDER_NAMES.has(name!.toLowerCase());

    const existing = await this.findExistingCounterparty(
      companyId,
      validDigits,
      hasUsableName ? name : null,
    );
    if (existing) {
      if (!existing.isActive) return null;
      await this.markAsSupplier(existing, party, context);

      return existing;
    }

    if (!hasUsableName) return null;

    return this.createSupplier(companyId, name!, validDigits, party, context);
  }

  private async findExistingCounterparty(
    companyId: number,
    validDigits: string | null,
    name: string | null,
  ): Promise<Client | null> {
    if (validDigits) {
      return this.clientModel.findOne({
        where: { companyId, normalizedTaxId: validDigits },
      });
    }
    if (!name) return null;

    const likeOp = Op.iLike ? Op.iLike : Op.like;

    return this.clientModel.findOne({
      where: { companyId, normalizedTaxId: null, name: { [likeOp]: name } },
    });
  }

  /** Marca una contraparte existente como proveedor y completa datos fiscales vacíos. */
  private async markAsSupplier(
    client: Client,
    party: SupplierParty,
    context: SupplierResolutionContext,
  ): Promise<void> {
    const patch: Record<string, unknown> = {};
    if (!client.isSupplier) patch.isSupplier = true;
    if (!client.taxCondition && party.taxCondition)
      patch.taxCondition = clip(party.taxCondition, 60);
    if (!client.iibbNumber && party.iibbNumber)
      patch.iibbNumber = clip(party.iibbNumber, 40);
    if (!client.email && validEmailOrNull(party.email))
      patch.email = validEmailOrNull(party.email);
    if (!client.phone && party.phone) patch.phone = clip(party.phone, 50);
    if (!client.address && party.address)
      patch.address = clip(party.address, 255);
    if (Object.keys(patch).length === 0) return;

    await client.update(patch);
    if (!patch.isSupplier) return;

    await this.auditService.log({
      action: AuditAction.UPDATE,
      actorType: AuditActorType.AI,
      entity: 'Client',
      entityId: client.id,
      companyId: client.companyId,
      userId: context.actorUserId ?? undefined,
      payload: { isSupplier: true },
      description: `Marcó a '${client.name}' como proveedor (detectado en comprobante recibido)`,
    });
  }

  private async createSupplier(
    companyId: number,
    name: string,
    validDigits: string | null,
    party: SupplierParty,
    context: SupplierResolutionContext,
  ): Promise<Client | null> {
    const payload = {
      companyId,
      name: name.slice(0, 200),
      taxIdType: validDigits ? inferTaxIdType(validDigits) : null,
      taxId: validDigits ? formatTaxIdDisplay(validDigits).slice(0, 30) : null,
      normalizedTaxId: validDigits,
      taxCondition: clip(party.taxCondition, 60),
      iibbNumber: clip(party.iibbNumber, 40),
      email: validEmailOrNull(party.email),
      phone: clip(party.phone, 50),
      address: clip(party.address, 255),
      notes: context.sourceDocumentName
        ? `Proveedor registrado automáticamente desde comprobante '${context.sourceDocumentName}'`
        : 'Proveedor registrado automáticamente desde un comprobante recibido',
      isActive: true,
      isCustomer: false,
      isSupplier: true,
    };

    let created: Client;
    try {
      created = await this.clientModel.create(payload as any);
    } catch (error: unknown) {
      const errorName = (error as { name?: string } | null)?.name;
      if (errorName === 'SequelizeUniqueConstraintError' && validDigits) {
        const concurrent = await this.clientModel.findOne({
          where: { companyId, normalizedTaxId: validDigits },
        });

        return concurrent?.isActive ? concurrent : null;
      }
      throw error;
    }

    await this.auditService.log({
      action: AuditAction.CREATE,
      actorType: AuditActorType.AI,
      entity: 'Client',
      entityId: created.id,
      companyId,
      userId: context.actorUserId ?? undefined,
      payload: { name: created.name, taxId: created.taxId, isSupplier: true },
      description: `Registró automáticamente al proveedor '${created.name}'${created.taxId ? ` (${created.taxId})` : ''}`,
    });

    return created;
  }
}
