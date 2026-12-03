import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Delete,
  Param,
  Query,
  UseInterceptors,
  UploadedFile,
  UploadedFiles,
  UseGuards,
  ParseIntPipe,
  Res,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { DocumentsService } from './documents.service';
import { DocumentExportService } from './services/document-export.service';
import { DocumentBundleDownloadService } from './services/document-bundle-download.service';
import { DocumentConciliationsService } from './services/document-conciliations.service';
import { DocumentFormsService } from './services/document-forms.service';
import { buildAdministrativeDocumentFilename } from './helpers/document-filename.helper';
import { QueryDocumentDto } from './dto/query-document.dto';
import { ExportDocumentsQueryDto } from './dto/export-documents-query.dto';
import { ValidateDocumentDto } from './dto/validate-document.dto';
import { RejectDocumentDto } from './dto/reject-document.dto';
import { UpdatePaymentStatusDto } from './dto/update-payment-status.dto';
import { BulkDeleteDocumentsDto } from './dto/bulk-delete-documents.dto';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { RequireTenantModule } from '../../common/decorators/require-tenant-module.decorator';
import { TenantModuleGuard } from '../../common/guards/tenant-module.guard';
import {
  isPlatformSuperAdmin,
  requireTenantCompanyId,
} from '../../common/utils/tenant-scope.util';

/**
 * @controller DocumentsController
 * Ingesta manual desde el portal, recepción automática vía FTP/SFTP,
 * búsqueda universal de comprobantes, visor de PDF y extracción de datos mediante OCR.
 */
@Controller('documents')
@UseGuards(AuthGuard('jwt'), PermissionsGuard, TenantModuleGuard)
@RequireTenantModule('documents')
export class DocumentsController {
  constructor(
    private readonly documentsService: DocumentsService,
    private readonly documentExportService: DocumentExportService,
    private readonly documentBundleDownloadService: DocumentBundleDownloadService,
    private readonly documentConciliationsService: DocumentConciliationsService,
    private readonly documentFormsService: DocumentFormsService,
  ) {}

  private assertTenantCompany(user: any): number {
    if (isPlatformSuperAdmin(user)) {
      throw new ForbiddenException(
        'El Super Administrador de plataforma no sube ni accede a documentos de compañías.',
      );
    }
    return requireTenantCompanyId(user);
  }

  @Post('upload')
  @RequirePermission('UPLOAD_DOCUMENT')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 25 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        if (!file.originalname.toLowerCase().endsWith('.pdf')) {
          return cb(new BadRequestException('Solo se permiten archivos en formato PDF'), false);
        }
        cb(null, true);
      },
    }),
  )
  uploadFile(@UploadedFile() file: Express.Multer.File, @GetUser() user: any) {
    const tenantCompanyId = this.assertTenantCompany(user);
    return this.documentsService.uploadFromApp(file, { ...user, companyId: tenantCompanyId });
  }

  @Post('upload-multiple')
  @RequirePermission('UPLOAD_DOCUMENT')
  @UseInterceptors(
    FilesInterceptor('files', 50, {
      limits: { fileSize: 25 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        if (!file.originalname.toLowerCase().endsWith('.pdf')) {
          return cb(new BadRequestException(`El archivo '${file.originalname}' no es un PDF`), false);
        }
        cb(null, true);
      },
    }),
  )
  uploadMultipleFiles(
    @UploadedFiles() files: Express.Multer.File[],
    @GetUser() user: any,
  ) {
    const tenantCompanyId = this.assertTenantCompany(user);
    return this.documentsService.uploadMultipleFromApp(files, { ...user, companyId: tenantCompanyId });
  }

  @Post('sync-ftp')
  @RequireTenantModule('sftp')
  @RequirePermission('UPLOAD_DOCUMENT')
  syncFtp(@GetUser() user: any) {
    const tenantCompanyId = this.assertTenantCompany(user);
    return this.documentsService.scanFtpFolder(tenantCompanyId, user.id);
  }

  @Get('queue-status')
  @RequirePermission('VIEW_DOCUMENTS')
  getQueueStatus(@GetUser() user: any) {
    const tenantCompanyId = this.assertTenantCompany(user);
    return this.documentsService.getCompanyQueueStatus(tenantCompanyId);
  }

  @Get('facets')
  @RequirePermission('VIEW_DOCUMENTS')
  getFacets(
    @GetUser() user: any,
    @Query('circuitScope') circuitScope?: 'purchases' | 'sales',
  ) {
    const tenantCompanyId = this.assertTenantCompany(user);
    const validScope =
      circuitScope === 'purchases' || circuitScope === 'sales'
        ? circuitScope
        : undefined;
    return this.documentsService.getFacets(tenantCompanyId, validScope);
  }

  @Get('uploaders')
  @RequirePermission('VIEW_DOCUMENTS')
  getUploaders(@GetUser() user: any) {
    const tenantCompanyId = this.assertTenantCompany(user);
    return this.documentsService.listUploaders(tenantCompanyId);
  }

  @Get('forms')
  @RequirePermission('VIEW_DOCUMENTS')
  getAvailableForms(@GetUser() user: any) {
    const tenantCompanyId = this.assertTenantCompany(user);
    return this.documentFormsService.listAvailableForms(tenantCompanyId);
  }

  @Get('forms/:documentType')
  @RequirePermission('VIEW_DOCUMENTS')
  resolveFormByType(
    @Param('documentType') documentType: string,
    @GetUser() user: any,
  ) {
    const tenantCompanyId = this.assertTenantCompany(user);
    return this.documentFormsService.resolveFormByDocumentType(tenantCompanyId, documentType);
  }

  @Get('export')
  @RequirePermission('VIEW_DOCUMENTS')
  async exportDocuments(
    @GetUser() user: any,
    @Query() query: ExportDocumentsQueryDto,
    @Res() res: Response,
  ) {
    const tenantCompanyId = this.assertTenantCompany(user);
    return this.documentExportService.exportDocuments(
      tenantCompanyId,
      user.id,
      query,
      res,
    );
  }

  /**
   * Lista legajos completos de Conciliación Completa agrupados y paginados (`1 fila = 1 circuito 3-vías`).
   * Incluye los comprobantes extra conciliados (Recibos, NC/ND, OP) cuando el circuito 3-vías está completo.
   * @permissions ['VIEW_DOCUMENTS']
   */
  @Get('conciliations')
  @RequirePermission('VIEW_DOCUMENTS')
  findConciliations(@GetUser() user: any, @Query() query: QueryDocumentDto) {
    const tenantCompanyId = this.assertTenantCompany(user);
    return this.documentConciliationsService.findCompleteConciliations(
      tenantCompanyId,
      query,
    );
  }

  @Get()
  @RequirePermission('VIEW_DOCUMENTS')
  findAll(@GetUser() user: any, @Query() query: QueryDocumentDto) {
    const tenantCompanyId = this.assertTenantCompany(user);
    return this.documentsService.findAll(tenantCompanyId, query);
  }

  @Get(':id')
  @RequirePermission('VIEW_DOCUMENTS')
  findOne(@Param('id', ParseIntPipe) id: number, @GetUser() user: any) {
    const tenantCompanyId = this.assertTenantCompany(user);
    return this.documentsService.findById(id, tenantCompanyId);
  }

  @Post(':id/reprocess')
  @RequirePermission('UPLOAD_DOCUMENT')
  reprocess(@Param('id', ParseIntPipe) id: number, @GetUser() user: any) {
    const tenantCompanyId = this.assertTenantCompany(user);
    return this.documentsService.reprocessDocument(id, tenantCompanyId, user.id);
  }

  @Patch(':id/validate')
  @RequirePermission('UPLOAD_DOCUMENT')
  validate(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ValidateDocumentDto,
    @GetUser() user: any,
  ) {
    const tenantCompanyId = this.assertTenantCompany(user);
    return this.documentsService.validateDocument(id, tenantCompanyId, user.id, dto);
  }

  @Patch(':id/reject')
  @RequirePermission('UPLOAD_DOCUMENT')
  reject(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RejectDocumentDto,
    @GetUser() user: any,
  ) {
    const tenantCompanyId = this.assertTenantCompany(user);
    return this.documentsService.rejectDocument(id, tenantCompanyId, user.id, dto);
  }

  @Patch(':id/payment-status')
  @RequirePermission('UPLOAD_DOCUMENT')
  updatePaymentStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePaymentStatusDto,
    @GetUser() user: any,
  ) {
    const tenantCompanyId = this.assertTenantCompany(user);
    return this.documentsService.updatePaymentStatus(id, tenantCompanyId, user.id, dto);
  }

  @Get(':id/file')
  @RequirePermission('VIEW_DOCUMENTS')
  async getFile(
    @Param('id', ParseIntPipe) id: number,
    @Query('download') download: string | undefined,
    @GetUser() user: any,
    @Res() res: Response,
  ) {
    const tenantCompanyId = this.assertTenantCompany(user);
    const { stream, plainSize, document } = await this.documentsService.getFileStream(id, tenantCompanyId);
    const administrativeFileName = buildAdministrativeDocumentFilename(document);
    const disposition =
      download === '1' || download === 'true' ? 'attachment' : 'inline';

    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${disposition}; filename="${administrativeFileName}"`,
      'Content-Length': String(plainSize ?? document.fileSize),
    });

    stream.pipe(res);
  }

  /**
   * Devuelve información del legajo asociado (documentos vinculados y nombres administrativos)
   * para el diálogo de descarga del visor PDF.
   */
  @Get(':id/download-bundle/info')
  @RequirePermission('VIEW_DOCUMENTS')
  getDownloadBundleInfo(
    @Param('id', ParseIntPipe) id: number,
    @GetUser() user: any,
  ) {
    const tenantCompanyId = this.assertTenantCompany(user);
    return this.documentBundleDownloadService.getBundlePreviewInfo(
      id,
      tenantCompanyId,
    );
  }

  /**
   * Descarga los documentos asociados en un solo PDF unificado (`mode=merged`)
   * o en archivos separados dentro de un paquete ZIP (`mode=zip`).
   */
  @Get(':id/download-bundle')
  @RequirePermission('VIEW_DOCUMENTS')
  downloadBundle(
    @Param('id', ParseIntPipe) id: number,
    @Query('mode') mode: string | undefined,
    @GetUser() user: any,
    @Res() res: Response,
  ) {
    const tenantCompanyId = this.assertTenantCompany(user);
    return this.documentBundleDownloadService.streamAssociatedBundle({
      documentId: id,
      companyId: tenantCompanyId,
      actorUserId: user.id,
      mode: mode || 'merged',
      res,
    });
  }

  @Post('bulk-delete')
  @RequirePermission('DELETE_DOCUMENT')
  bulkRemove(@Body() dto: BulkDeleteDocumentsDto, @GetUser() user: any) {
    const tenantCompanyId = this.assertTenantCompany(user);
    return this.documentsService.bulkRemove(dto.ids, tenantCompanyId, user.id);
  }

  @Delete(':id')
  @RequirePermission('DELETE_DOCUMENT')
  remove(@Param('id', ParseIntPipe) id: number, @GetUser() user: any) {
    const tenantCompanyId = this.assertTenantCompany(user);
    return this.documentsService.remove(id, tenantCompanyId, user.id);
  }
}
