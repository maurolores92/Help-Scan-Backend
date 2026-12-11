import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { APP_GUARD } from '@nestjs/core';
import { CacheModule } from '@nestjs/cache-manager';

import { DatabaseModule } from '../database/database.module';
import { DBConfig } from '../config/env.config';

import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { RoleModule } from './role/role.module';
import { PermissionsModule } from './permissions/permissions.module';
import { SeedModule } from './seeders/seeders.module';
import { AuditModule } from './audit/audit.module';
import { NotificationsModule } from './notifications/notifications.module';
import { UploadsModule } from './uploads/uploads.module';
import { CompaniesModule } from './companies/companies.module';
import { PlansModule } from './plans/plans.module';
import { ConciliationTemplatesModule } from './conciliation-templates/conciliation-templates.module';
import { DocumentsModule } from './documents/documents.module';
import { FtpDevicesModule } from './ftp-devices/ftp-devices.module';
import { ChannelsModule } from './channels/channels.module';
import { ClientsModule } from './clients/clients.module';
import { DemoRequestsModule } from './demo-requests/demo-requests.module';
import { SecurityModule } from './security/security.module';
import { SecurityTrafficMiddleware } from './security/middleware/security-traffic.middleware';

@Module({
  imports: [
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
    ScheduleModule.forRoot(),
    ConfigModule.forRoot({ load: [DBConfig] }),
    CacheModule.register({
      isGlobal: true,
    }),
    DatabaseModule,
    AuditModule,
    NotificationsModule,
    SecurityModule,
    PermissionsModule,
    RoleModule,
    PlansModule,
    CompaniesModule,
    UsersModule,
    ClientsModule,
    ConciliationTemplatesModule,
    DocumentsModule,
    FtpDevicesModule,
    ChannelsModule,
    DemoRequestsModule,
    AuthModule,
    SeedModule,
    UploadsModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(SecurityTrafficMiddleware).forRoutes('*');
  }
}
