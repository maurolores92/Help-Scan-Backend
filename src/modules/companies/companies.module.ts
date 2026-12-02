import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { Company } from './company.model';
import { CompaniesService } from './companies.service';
import { CompaniesController } from './companies.controller';
import { CompanyTrialService } from './services/company-trial.service';
import { CompanyErpSettingsService } from './services/company-erp-settings.service';
import { CompanyErpSettingsController } from './company-erp-settings.controller';
import { AuditModule } from '../audit/audit.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PlansModule } from '../plans/plans.module';
import { UsersModule } from '../users/users.module';
import { FtpDevicesModule } from '../ftp-devices/ftp-devices.module';
import { ClientsModule } from '../clients/clients.module';
import { DocumentsModule } from '../documents/documents.module';

@Module({
  imports: [
    SequelizeModule.forFeature([Company]),
    AuditModule,
    NotificationsModule,
    PlansModule,
    UsersModule,
    FtpDevicesModule,
    ClientsModule,
    DocumentsModule,
  ],
  controllers: [CompanyErpSettingsController, CompaniesController],
  providers: [CompaniesService, CompanyTrialService, CompanyErpSettingsService],
  exports: [CompaniesService, CompanyTrialService, SequelizeModule],
})
export class CompaniesModule {}
