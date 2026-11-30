import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Company } from '../company.model';
import {
  CompanyErpSystem,
  CompanyErpSystemLabel,
} from '../company-erp-system.enum';
import { UpdateCompanyErpSystemDto } from '../dto/update-company-erp-system.dto';
import { AuditService } from '../../audit/audit.service';
import { AuditAction } from '../../audit/audit.model';

export interface CompanyErpSettings {
  erpSystem: CompanyErpSystem | null;
}

/**
 * @service CompanyErpSettingsService
 * Configuración del sistema ERP del tenant (Tango, Bejerman, Softland), usado para
 * habilitar la precarga de comprobantes validados en ese ERP.
 */
@Injectable()
export class CompanyErpSettingsService {
  constructor(
    @InjectModel(Company) private readonly companyModel: typeof Company,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Obtiene el ERP configurado para la compañía.
   * @throws NotFoundException si la compañía no existe.
   */
  async getErpSettings(companyId: number): Promise<CompanyErpSettings> {
    const company = await this.findCompany(companyId);

    return { erpSystem: company.erpSystem ?? null };
  }

  /**
   * Actualiza el ERP de la compañía y registra la auditoría del cambio.
   * @throws NotFoundException si la compañía no existe.
   */
  async updateErpSettings(
    companyId: number,
    dto: UpdateCompanyErpSystemDto,
    actorUserId: number,
  ): Promise<CompanyErpSettings> {
    const company = await this.findCompany(companyId);
    const previousErpSystem = company.erpSystem ?? null;
    const nextErpSystem = dto.erpSystem ?? null;

    if (previousErpSystem === nextErpSystem) {
      return { erpSystem: nextErpSystem };
    }

    await company.update({ erpSystem: nextErpSystem });

    await this.auditService.log({
      action: AuditAction.UPDATE,
      entity: 'Company',
      entityId: company.id,
      companyId: company.id,
      userId: actorUserId,
      payload: {
        previous: { erpSystem: previousErpSystem },
        updated: { erpSystem: nextErpSystem },
      },
      description: nextErpSystem
        ? `Configuró el sistema ERP de la empresa '${company.name}' en ${CompanyErpSystemLabel[nextErpSystem]}`
        : `Quitó el sistema ERP configurado de la empresa '${company.name}'`,
    });

    return { erpSystem: nextErpSystem };
  }

  private async findCompany(companyId: number): Promise<Company> {
    const company = await this.companyModel.findByPk(companyId, {
      attributes: ['id', 'name', 'erpSystem'],
    });
    if (!company) {
      throw new NotFoundException(`Compañía #${companyId} no encontrada`);
    }

    return company;
  }
}
