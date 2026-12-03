import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { Document } from './document.model';
import { DocumentLink } from './models/document-link.model';
import { DocumentTypeForm } from './models/document-type-form.model';
import { DocumentFormRecord } from './models/document-form-record.model';
import { Company } from '../companies/company.model';
import { FtpDevice } from '../ftp-devices/ftp-device.model';
import { DocumentsService } from './documents.service';
import { DocumentLinksController } from './document-links.controller';
import { DocumentsController } from './documents.controller';
import { DocumentErpExportController } from './document-erp-export.controller';
import { DocumentErpExportService } from './services/document-erp-export.service';
import { DocumentAiExtractorService } from './services/document-ai-extractor.service';
import { DocumentDueAlertsService } from './services/document-due-alerts.service';
import { DocumentExportService } from './services/document-export.service';
import { DocumentBundleDownloadService } from './services/document-bundle-download.service';
import { DocumentConciliationsService } from './services/document-conciliations.service';
import { DocumentFiscalChecksService } from './services/document-fiscal-checks.service';
import { DocumentFormsService } from './services/document-forms.service';
import { DocumentLinksService } from './services/document-links.service';
import { DocumentProcessingQueueService } from './services/document-processing-queue.service';
import { DocumentUploadQueueService } from './services/document-upload-queue.service';
import { TenantInboxWatcherService } from './services/tenant-inbox-watcher.service';
import { AuditModule } from '../audit/audit.module';
import { ClientsModule } from '../clients/clients.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PlansModule } from '../plans/plans.module';

@Module({
  imports: [
    SequelizeModule.forFeature([
      Document,
      DocumentLink,
      DocumentTypeForm,
      DocumentFormRecord,
      Company,
      FtpDevice,
    ]),
    AuditModule,
    ClientsModule,
    NotificationsModule,
    PlansModule,
  ],
  controllers: [DocumentLinksController, DocumentErpExportController, DocumentsController],
  providers: [
    DocumentErpExportService,
    DocumentAiExtractorService,
    DocumentFiscalChecksService,
    DocumentFormsService,
    DocumentLinksService,
    DocumentDueAlertsService,
    DocumentExportService,
    DocumentBundleDownloadService,
    DocumentConciliationsService,
    DocumentProcessingQueueService,
    DocumentUploadQueueService,
    TenantInboxWatcherService,
    DocumentsService,
  ],
  exports: [
    DocumentsService,
    DocumentFiscalChecksService,
    DocumentFormsService,
    DocumentLinksService,
    DocumentConciliationsService,
    TenantInboxWatcherService,
    DocumentProcessingQueueService,
    DocumentUploadQueueService,
    SequelizeModule,
  ],
})
export class DocumentsModule {}
