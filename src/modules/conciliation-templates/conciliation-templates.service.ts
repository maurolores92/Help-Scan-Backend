import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op, fn, col, where as sqlWhere } from 'sequelize';
import { AuditService } from '../audit/audit.service';
import { AuditAction } from '../audit/audit.model';
import { NotificationsService } from '../notifications/notifications.service';
import { requireTenantCompanyId } from '../../common/utils/tenant-scope.util';
import { ConciliationTemplate } from './conciliation-template.model';
import {
  ConciliationRequirement,
  DEFAULT_CONCILIATION_REQUIREMENTS,
  DEFAULT_CONCILIATION_TEMPLATE_NAME,
} from './conciliation-requirement.types';
import { ConciliationRequirementDto } from './dto/conciliation-requirement.dto';
import { CreateConciliationTemplateDto } from './dto/create-conciliation-template.dto';
import { UpdateConciliationTemplateDto } from './dto/update-conciliation-template.dto';

const ENTITY = 'ConciliationTemplate';

/** Normaliza requisitos del formulario y les asigna claves estables por posición (`r1`, `r2`, ...). */
const normalizeRequirements = (
  requirements: ConciliationRequirementDto[],
): ConciliationRequirement[] =>
  requirements.map((req, index) => ({
    key: `r${index + 1}`,
    label: req.label.trim(),
    documentType: req.documentType,
    fiscalDirection: req.fiscalDirection,
    counterparty: req.counterparty,
    minCount: Number(req.minCount) || 1,
  }));

/**
 * Plantillas de "Conciliación Completa" por compañía. Cada compañía tiene siempre una
 * plantilla precargada ("Conciliación de Compra") que se crea la primera vez que se consulta.
 */
@Injectable()
export class ConciliationTemplatesService {
  constructor(
    @InjectModel(ConciliationTemplate)
    private readonly templateModel: typeof ConciliationTemplate,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
  ) {}

  findAll(actorUser: any, onlyActive = false) {
    return this.findByCompany(requireTenantCompanyId(actorUser), onlyActive);
  }

  async findByCompany(companyId: number, onlyActive = false) {
    await this.ensureDefaultTemplate(companyId);

    return this.templateModel.findAll({
      where: { companyId, ...(onlyActive ? { isActive: true } : {}) },
      order: [
        ['isDefault', 'DESC'],
        ['name', 'ASC'],
      ],
    });
  }

  /** Plantilla a evaluar en el listado de conciliaciones: la pedida o, si no se indica, la precargada. */
  async resolveForCompany(companyId: number, templateId?: number) {
    const fallback = await this.ensureDefaultTemplate(companyId);
    if (!templateId) return fallback;

    const template = await this.templateModel.findOne({
      where: { id: templateId, companyId },
    });
    if (!template)
      throw new NotFoundException('La conciliación seleccionada no existe');
    return template;
  }

  async create(dto: CreateConciliationTemplateDto, actorUser: any) {
    const companyId = requireTenantCompanyId(actorUser);
    const name = dto.name.trim();
    await this.assertUniqueName(companyId, name);

    const template = await this.templateModel.create({
      companyId,
      name,
      description: dto.description?.trim() || null,
      circuitScope: dto.circuitScope,
      requirements: normalizeRequirements(dto.requirements),
      isActive: dto.isActive ?? true,
      isDefault: false,
      createdByUserId: actorUser?.id ?? null,
      updatedByUserId: actorUser?.id ?? null,
    } as never);

    await this.auditService.log({
      action: AuditAction.CREATE,
      entity: ENTITY,
      entityId: template.id,
      companyId,
      userId: actorUser?.id,
      payload: template.toJSON(),
      description: `Se creó la conciliación '${template.name}' con ${template.requirements.length} requisito(s)`,
    });

    await this.notificationsService
      .dispatch({
        type: 'system.conciliation_template_created',
        title: '🧩 Nueva conciliación configurada',
        body: `Se creó '${template.name}': ${template.requirements.map((r) => r.label).join(' + ')}`,
        companyId,
        actorUser,
        extraData: {
          conciliationTemplateId: template.id,
          link: '/conciliations',
        },
      })
      .catch(() => null);

    return template;
  }

  async update(id: number, dto: UpdateConciliationTemplateDto, actorUser: any) {
    const companyId = requireTenantCompanyId(actorUser);
    const template = await this.findOwnedOrFail(id, companyId);

    const patch: Partial<ConciliationTemplate> = {
      updatedByUserId: actorUser?.id ?? null,
    };
    if (dto.name !== undefined) {
      const name = dto.name.trim();
      await this.assertUniqueName(companyId, name, template.id);
      patch.name = name;
    }
    if (dto.description !== undefined)
      patch.description = dto.description?.trim() || null;
    if (dto.requirements !== undefined)
      patch.requirements = normalizeRequirements(dto.requirements);
    if (dto.circuitScope !== undefined) patch.circuitScope = dto.circuitScope;
    if (dto.isActive !== undefined) {
      if (template.isDefault && dto.isActive === false) {
        throw new BadRequestException(
          'La conciliación precargada no se puede desactivar',
        );
      }
      patch.isActive = dto.isActive;
    }

    const previous = template.toJSON();
    await template.update(patch);

    await this.auditService.log({
      action: AuditAction.UPDATE,
      entity: ENTITY,
      entityId: template.id,
      companyId,
      userId: actorUser?.id,
      payload: { before: previous, after: template.toJSON() },
      description: `Se actualizó la conciliación '${template.name}'`,
    });

    return template;
  }

  async remove(id: number, actorUser: any) {
    const companyId = requireTenantCompanyId(actorUser);
    const template = await this.findOwnedOrFail(id, companyId);
    if (template.isDefault) {
      throw new BadRequestException(
        'La conciliación precargada no se puede eliminar',
      );
    }

    const snapshot = template.toJSON();
    await template.destroy();

    await this.auditService.log({
      action: AuditAction.DELETE,
      entity: ENTITY,
      entityId: id,
      companyId,
      userId: actorUser?.id,
      payload: snapshot,
      description: `Se eliminó la conciliación '${snapshot.name}'`,
    });

    await this.notificationsService
      .dispatch({
        type: 'system.conciliation_template_deleted',
        title: '🗑️ Conciliación eliminada',
        body: `Se eliminó la conciliación '${snapshot.name}'`,
        companyId,
        actorUser,
        extraData: { link: '/conciliations' },
      })
      .catch(() => null);

    return {
      success: true,
      message: `Conciliación '${snapshot.name}' eliminada correctamente`,
    };
  }

  /** Crea la plantilla precargada de la compañía si todavía no existe (idempotente ante concurrencia). */
  private async ensureDefaultTemplate(companyId: number) {
    const [template] = await this.templateModel.findOrCreate({
      where: { companyId, isDefault: true },
      defaults: {
        companyId,
        isDefault: true,
        isActive: true,
        name: DEFAULT_CONCILIATION_TEMPLATE_NAME,
        circuitScope: 'purchases',
        description: 'Orden de Compra + Remito + Factura vinculados entre sí',
        requirements: DEFAULT_CONCILIATION_REQUIREMENTS,
      } as never,
    });
    return template;
  }

  private async findOwnedOrFail(id: number, companyId: number) {
    const template = await this.templateModel.findOne({
      where: { id, companyId },
    });
    if (!template)
      throw new NotFoundException(`Conciliación #${id} no encontrada`);
    return template;
  }

  private async assertUniqueName(
    companyId: number,
    name: string,
    excludeId?: number,
  ) {
    const duplicate = await this.templateModel.findOne({
      where: {
        companyId,
        ...(excludeId ? { id: { [Op.ne]: excludeId } } : {}),
        [Op.and]: [sqlWhere(fn('LOWER', col('name')), name.toLowerCase())],
      },
    });
    if (duplicate) {
      throw new ConflictException(
        `Ya existe una conciliación llamada '${name}'`,
      );
    }
  }
}
