import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import {
  isPlatformSuperAdmin,
  requireTenantCompanyId,
} from '../../common/utils/tenant-scope.util';
import { CompanyErpSettingsService } from './services/company-erp-settings.service';
import { UpdateCompanyErpSystemDto } from './dto/update-company-erp-system.dto';

/**
 * @controller CompanyErpSettingsController
 * Autogestión del sistema ERP del tenant desde "Datos de la Empresa".
 */
@Controller('companies/my-profile/erp')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class CompanyErpSettingsController {
  constructor(private readonly erpSettingsService: CompanyErpSettingsService) {}

  private assertTenantCompany(user: any): number {
    if (isPlatformSuperAdmin(user)) {
      throw new ForbiddenException(
        'El Super Administrador de plataforma no posee perfil operativo de empresa.',
      );
    }

    return requireTenantCompanyId(user);
  }

  /** Devuelve el ERP configurado del tenant. Permisos: VIEW_COMPANY_PROFILE o MANAGE_COMPANY_PROFILE. */
  @Get()
  @RequirePermission('VIEW_COMPANY_PROFILE', 'MANAGE_COMPANY_PROFILE')
  getErpSettings(@GetUser() user: any) {
    return this.erpSettingsService.getErpSettings(
      this.assertTenantCompany(user),
    );
  }

  /** Actualiza el ERP del tenant. Permiso: MANAGE_COMPANY_PROFILE. */
  @Patch()
  @RequirePermission('MANAGE_COMPANY_PROFILE')
  updateErpSettings(
    @Body() dto: UpdateCompanyErpSystemDto,
    @GetUser() user: any,
  ) {
    return this.erpSettingsService.updateErpSettings(
      this.assertTenantCompany(user),
      dto,
      user.id,
    );
  }
}
