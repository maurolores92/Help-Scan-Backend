import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { RequireTenantModule } from '../../common/decorators/require-tenant-module.decorator';
import { TenantModuleGuard } from '../../common/guards/tenant-module.guard';
import { requireTenantCompanyId } from '../../common/utils/tenant-scope.util';
import { QueryDocumentDto } from './dto/query-document.dto';
import { QueryConciliationSummaryDto } from './dto/query-conciliation-summary.dto';
import { DocumentConciliationsService } from './services/document-conciliations.service';
import { ConciliationApprovalService } from './services/conciliation-approval.service';
import { ApproveConciliationDto } from './dto/approve-conciliation.dto';
import { ConciliationEvaluationService } from '../conciliation-templates/services/conciliation-evaluation.service';

/**
 * Legajos de conciliación de la vista Documentos. Se registra antes que `DocumentsController`
 * para que `/documents/conciliations` no sea capturado por `/documents/:id`.
 */
@Controller('documents/conciliations')
@UseGuards(AuthGuard('jwt'), PermissionsGuard, TenantModuleGuard)
@RequireTenantModule('documents')
export class DocumentConciliationsController {
  constructor(
    private readonly conciliationsService: DocumentConciliationsService,
    private readonly evaluationService: ConciliationEvaluationService,
    private readonly approvalService: ConciliationApprovalService,
  ) {}

  /** Cantidad de legajos completos por cada conciliación activa (botones con su nombre). */
  @Get('summary')
  @RequirePermission('VIEW_DOCUMENTS')
  summarize(@GetUser() user: any, @Query() query: QueryConciliationSummaryDto) {
    return this.evaluationService.summarize(requireTenantCompanyId(user), {
      circuitScope: query.circuitScope,
    });
  }

  /** Legajos completos de la conciliación elegida (`conciliationTemplateId`), agrupados y paginados. */
  @Get()
  @RequirePermission('VIEW_DOCUMENTS')
  findAll(@GetUser() user: any, @Query() query: QueryDocumentDto) {
    return this.conciliationsService.findCompleteConciliations(
      requireTenantCompanyId(user),
      query,
    );
  }

  /** Aprueba un legajo de Ventas "Por Aprobar": valida todos sus documentos pendientes. */
  @Post('approve')
  @RequirePermission('UPLOAD_DOCUMENT')
  approve(@GetUser() user: any, @Body() dto: ApproveConciliationDto) {
    return this.approvalService.approve(
      requireTenantCompanyId(user),
      user.id,
      dto,
    );
  }
}
