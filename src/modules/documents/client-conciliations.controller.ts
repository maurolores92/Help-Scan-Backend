import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { RequireTenantModule } from '../../common/decorators/require-tenant-module.decorator';
import { TenantModuleGuard } from '../../common/guards/tenant-module.guard';
import { requireTenantCompanyId } from '../../common/utils/tenant-scope.util';
import { ClientDocumentScopeService } from '../clients/services/client-document-scope.service';
import { ConciliationEvaluationService } from '../conciliation-templates/services/conciliation-evaluation.service';
import { QueryDocumentDto } from './dto/query-document.dto';
import { QueryConciliationSummaryDto } from './dto/query-conciliation-summary.dto';
import { DocumentConciliationsService } from './services/document-conciliations.service';

/**
 * Legajos de conciliación de un cliente/proveedor (ficha de detalle). Vive en el módulo de
 * documentos porque reutiliza su evaluación de legajos; el módulo de clientes no puede importarlo.
 */
@Controller('clients/:id/conciliations')
@UseGuards(AuthGuard('jwt'), PermissionsGuard, TenantModuleGuard)
@RequireTenantModule('documents')
export class ClientConciliationsController {
  constructor(
    private readonly clientDocumentScope: ClientDocumentScopeService,
    private readonly conciliationsService: DocumentConciliationsService,
    private readonly evaluationService: ConciliationEvaluationService,
  ) {}

  /**
   * Legajos del cliente por cada conciliación activa. `circuitScope` limita al módulo de la ficha:
   * Ventas en Clientes y Compras en Proveedores.
   */
  @Get('summary')
  @RequirePermission('VIEW_CLIENTS')
  async summarize(
    @Param('id', ParseIntPipe) id: number,
    @GetUser() user: any,
    @Query() query: QueryConciliationSummaryDto,
  ) {
    const companyId = requireTenantCompanyId(user);
    const documentIds = await this.clientDocumentScope.findDocumentIds(
      id,
      companyId,
    );
    return this.evaluationService.summarize(companyId, {
      documentIds,
      circuitScope: query.circuitScope,
    });
  }

  /** Legajos completos del cliente para la conciliación elegida (`conciliationTemplateId`). */
  @Get()
  @RequirePermission('VIEW_CLIENTS')
  async findAll(
    @Param('id', ParseIntPipe) id: number,
    @Query() query: QueryDocumentDto,
    @GetUser() user: any,
  ) {
    const companyId = requireTenantCompanyId(user);
    const documentIds = await this.clientDocumentScope.findDocumentIds(
      id,
      companyId,
    );
    return this.conciliationsService.findCompleteConciliations(
      companyId,
      query,
      documentIds,
    );
  }
}
