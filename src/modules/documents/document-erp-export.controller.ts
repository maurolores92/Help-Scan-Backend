import {
  Controller,
  ForbiddenException,
  Param,
  ParseIntPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { RequireTenantModule } from '../../common/decorators/require-tenant-module.decorator';
import { TenantModuleGuard } from '../../common/guards/tenant-module.guard';
import {
  isPlatformSuperAdmin,
  requireTenantCompanyId,
} from '../../common/utils/tenant-scope.util';
import { DocumentErpExportService } from './services/document-erp-export.service';

/**
 * @controller DocumentErpExportController
 * Precarga de comprobantes validados en el ERP del tenant (Tango, Bejerman, Softland).
 */
@Controller('documents')
@UseGuards(AuthGuard('jwt'), PermissionsGuard, TenantModuleGuard)
@RequireTenantModule('documents')
export class DocumentErpExportController {
  constructor(private readonly erpExportService: DocumentErpExportService) {}

  /** Precarga el comprobante en el ERP de la compañía. Permiso: EXPORT_DOCUMENT_ERP. */
  @Post(':id/erp-export')
  @RequirePermission('EXPORT_DOCUMENT_ERP')
  exportToErp(@Param('id', ParseIntPipe) id: number, @GetUser() user: any) {
    if (isPlatformSuperAdmin(user)) {
      throw new ForbiddenException(
        'El Super Administrador de plataforma no accede a documentos de compañías.',
      );
    }

    return this.erpExportService.exportToErp(
      id,
      requireTenantCompanyId(user),
      user.id,
    );
  }
}
