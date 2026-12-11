import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { Client } from './client.model';
import { Document } from '../documents/document.model';
import { DocumentLink } from '../documents/models/document-link.model';
import { ClientsService } from './clients.service';
import { ClientsController } from './clients.controller';
import { SupplierRegistryService } from './services/supplier-registry.service';
import { ClientDocumentScopeService } from './services/client-document-scope.service';
import { AuditModule } from '../audit/audit.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ConciliationTemplatesModule } from '../conciliation-templates/conciliation-templates.module';

@Module({
  imports: [
    SequelizeModule.forFeature([Client, Document, DocumentLink]),
    AuditModule,
    NotificationsModule,
    ConciliationTemplatesModule,
  ],
  controllers: [ClientsController],
  providers: [ClientsService, SupplierRegistryService, ClientDocumentScopeService],
  exports: [SequelizeModule, ClientsService, SupplierRegistryService, ClientDocumentScopeService],
})
export class ClientsModule {}
