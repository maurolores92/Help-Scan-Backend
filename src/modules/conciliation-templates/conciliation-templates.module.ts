import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { AuditModule } from '../audit/audit.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { Client } from '../clients/client.model';
import { Document } from '../documents/document.model';
import { DocumentLink } from '../documents/models/document-link.model';
import { ConciliationTemplate } from './conciliation-template.model';
import { ConciliationTemplatesController } from './conciliation-templates.controller';
import { ConciliationTemplatesService } from './conciliation-templates.service';
import { ConciliationEvaluationService } from './services/conciliation-evaluation.service';
import { ConciliationGraphLoaderService } from './services/conciliation-graph-loader.service';

@Module({
  imports: [
    SequelizeModule.forFeature([
      ConciliationTemplate,
      Document,
      DocumentLink,
      Client,
    ]),
    AuditModule,
    NotificationsModule,
  ],
  controllers: [ConciliationTemplatesController],
  providers: [
    ConciliationTemplatesService,
    ConciliationGraphLoaderService,
    ConciliationEvaluationService,
  ],
  exports: [ConciliationTemplatesService, ConciliationEvaluationService],
})
export class ConciliationTemplatesModule {}
