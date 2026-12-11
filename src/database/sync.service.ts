import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { InjectConnection } from '@nestjs/sequelize';
import { Sequelize } from 'sequelize';
import { SeedService } from '../modules/seeders/seeders.service';
import { ensureTenantDirectories } from '../common/utils/storage-path.util';

@Injectable()
export class SyncService implements OnModuleInit {
  private readonly logger = new Logger(SyncService.name);

  constructor(
    @InjectConnection() private readonly sequelize: Sequelize,
    private readonly seedService: SeedService,
  ) {}

  async onModuleInit() {
    const isForceSync = process.env.DB_FORCE_SYNC === 'true';
    const models = this.sequelize.models;

    const syncOrder = [
      'Plan',
      'PlanExchangeConfig',
      'Company',
      'FtpDevice',
      'CompanyMonthlyUsage',
      'Role',
      'Users',
      'Permission',
      'RolePermission',
      'UserPermission',
      'AuditLog',
      'Notification',
      'NotificationPreference',
      'PushSubscription',
      'DocumentTypeForm',
      'Client',
      'Document',
      'DocumentFormRecord',
      'DocumentLink',
      'ConciliationTemplate',
      'CompanyEmailChannel',
      'EmailMessage',
      'CompanyWhatsappChannel',
      'WhatsappMessage',
      'CompanyTelegramChannel',
      'TelegramMessage',
      'DemoRequest',
      'SecurityIpIntelligence',
      'SecurityLoginEvent',
      'SecurityErrorLog',
      'SecurityAccessLog',
    ];

    if (isForceSync) {
      this.logger.warn(
        'DB_FORCE_SYNC=true: Eliminando tablas para recrear esquemas limpios de HelpScan Admin...',
      );
      for (const modelName of [...syncOrder].reverse()) {
        const model = models[modelName];
        if (model) {
          try {
            await model.drop({ cascade: true });
          } catch {}
        }
      }
    }

    this.logger.log('Sincronizando modelos de HelpScan Admin...');
    for (const modelName of syncOrder) {
      const model = models[modelName];
      if (model) {
        await model.sync();
      }
    }

    await this.ensurePlanSchemaColumns();
    await this.ensureDocumentSchemaColumns();
    await this.ensureClientSchemaColumns();
    await this.ensureWhatsappSchemaColumns();
    await this.ensureEmailSchemaColumns();
    await this.ensureAuditSchemaColumns();
    await this.ensureConciliationTemplateScope();
    await this.removePreloadedConciliationTemplates();
    await this.ensureConciliationTemplateIndexes();
    await this.ensureUserChannelsMigration();
    await this.ensureIndexes();

    try {
      await this.seedService.seedAll();
      this.logger.log('Semillas de HelpScan Admin sincronizadas exitosamente.');
    } catch (error: any) {
      this.logger.error('Error al ejecutar semillas iniciales:', error.message);
    }

    await this.sanitizeMultitenantDataIsolation();
    await this.provisionTenantStorageDirectories();

    this.logger.log(
      '🚀 Base de datos HelpScan Admin sincronizada y lista para operar.',
    );
  }

  private async ensurePlanSchemaColumns() {
    const statements = [
      `CREATE TABLE IF NOT EXISTS "plan_exchange_config" (
        "id" SERIAL PRIMARY KEY,
        "usd_rate" DECIMAL(10, 2) NOT NULL DEFAULT 1250.00,
        "round_prices" BOOLEAN NOT NULL DEFAULT TRUE,
        "updated_by" INTEGER,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
      );`,
      `INSERT INTO "plan_exchange_config" ("id", "usd_rate", "round_prices", "updated_by", "created_at", "updated_at")
       VALUES (1, 1250.00, TRUE, NULL, NOW(), NOW())
       ON CONFLICT ("id") DO NOTHING;`,
      `ALTER TABLE "plans" ADD COLUMN IF NOT EXISTS "currency" VARCHAR(10) DEFAULT 'USD';`,
      `ALTER TABLE "plans" ALTER COLUMN "currency" SET DEFAULT 'USD';`,
      `ALTER TABLE "plans" ADD COLUMN IF NOT EXISTS "is_trial" BOOLEAN NOT NULL DEFAULT FALSE;`,
      `ALTER TABLE "plans" ADD COLUMN IF NOT EXISTS "trial_days" INTEGER DEFAULT NULL;`,
      `ALTER TABLE "plans" ADD COLUMN IF NOT EXISTS "max_pages" INTEGER DEFAULT 1000;`,
      `ALTER TABLE "plans" ADD COLUMN IF NOT EXISTS "price_per_processed_document_ars" DECIMAL(10, 2) NOT NULL DEFAULT 0;`,
      `UPDATE "plans" SET "max_pages" = "max_documents" WHERE "max_pages" IS NULL AND "max_documents" IS NOT NULL;`,
      `ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "plan_id" INTEGER REFERENCES "plans"("id") ON DELETE SET NULL;`,
      `ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "is_trial" BOOLEAN NOT NULL DEFAULT FALSE;`,
      `ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "trial_ends_at" TIMESTAMP WITH TIME ZONE DEFAULT NULL;`,
      `ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "use_custom_limits" BOOLEAN NOT NULL DEFAULT FALSE;`,
      `ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "max_pages" INTEGER DEFAULT NULL;`,
      `ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "total_pages_uploaded" INTEGER NOT NULL DEFAULT 0;`,
      `ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "total_documents_processed" INTEGER NOT NULL DEFAULT 0;`,
      `UPDATE "companies" c SET "total_documents_processed" = COALESCE((SELECT SUM("ai_documents_processed") FROM "company_monthly_usages" u WHERE u."company_id" = c."id"), 0) WHERE "total_documents_processed" = 0;`,
      `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "active_session_id" VARCHAR(64) DEFAULT NULL;`,
      `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "active_session_expires_at" TIMESTAMP WITH TIME ZONE DEFAULT NULL;`,
      `ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "max_documents" INTEGER DEFAULT NULL;`,
      `ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "max_storage_mb" INTEGER DEFAULT NULL;`,
      `ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "max_ai_queries_monthly" INTEGER DEFAULT NULL;`,
      `ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "trade_name" VARCHAR(200) DEFAULT NULL;`,
      `ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "tax_condition" VARCHAR(60) DEFAULT NULL;`,
      `ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "erp_system" VARCHAR(30) DEFAULT NULL;`,
      `ALTER TABLE "companies" ALTER COLUMN "max_users" DROP NOT NULL;`,
      `ALTER TABLE "company_monthly_usages" ADD COLUMN IF NOT EXISTS "pages_count" INTEGER NOT NULL DEFAULT 0;`,
    ];

    for (const sql of statements) {
      try {
        await this.sequelize.query(sql);
      } catch {}
    }
  }

  private async ensureDocumentSchemaColumns() {
    const statements = [
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "document_type" VARCHAR(80) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "summary" TEXT DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "document_number" VARCHAR(120) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "document_date" DATE DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "issuer_name" VARCHAR(220) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "issuer_tax_id" VARCHAR(50) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "recipient_name" VARCHAR(220) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "responsible_person" VARCHAR(180) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "currency" VARCHAR(10) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "total_amount" DECIMAL(15, 2) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "tags" JSONB DEFAULT '[]'::jsonb;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "items" JSONB DEFAULT '[]'::jsonb;`,
      `ALTER TABLE "documents" ALTER COLUMN "extracted_data" TYPE JSONB USING "extracted_data"::jsonb;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "raw_text" TEXT DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "page_count" INTEGER DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "ai_confidence" REAL DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "extraction_engine" VARCHAR(40) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "processed_at" TIMESTAMP WITH TIME ZONE DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "ftp_device_id" INTEGER DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "ftp_device_name" VARCHAR(120) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "due_date" DATE DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "recipient_tax_id" VARCHAR(50) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "recipient_phone" VARCHAR(50) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "recipient_email" VARCHAR(100) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "delivery_address" VARCHAR(255) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "net_amount" DECIMAL(15, 2) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "tax_amount" DECIMAL(15, 2) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "payment_terms" VARCHAR(150) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "payment_method" VARCHAR(60) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "reference_number" VARCHAR(100) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "cae" VARCHAR(30) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "tax_condition" VARCHAR(60) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "document_letter" VARCHAR(5) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "point_of_sale" VARCHAR(10) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "cae_due_date" DATE DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "purchase_order_number" VARCHAR(100) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "exempt_amount" DECIMAL(15, 2) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "other_taxes_amount" DECIMAL(15, 2) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "carrier_name" VARCHAR(150) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "department" VARCHAR(100) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "branch" VARCHAR(100) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "period" VARCHAR(50) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "validated_by_user_id" INTEGER DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "validated_at" TIMESTAMP WITH TIME ZONE DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "validation_notes" TEXT DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "source_email_id" INTEGER DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "payment_status" VARCHAR(25) NOT NULL DEFAULT 'PENDING';`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "paid_at" DATE DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "payment_reference" VARCHAR(150) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "supplier_id" INTEGER DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "erp_exported_at" TIMESTAMP WITH TIME ZONE DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "erp_exported_system" VARCHAR(30) DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "erp_exported_by_user_id" INTEGER DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "due_alert_sent_at" TIMESTAMP WITH TIME ZONE DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "duplicate_of_document_id" INTEGER DEFAULT NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "validation_warnings" JSONB DEFAULT '[]'::jsonb;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "fiscal_direction" VARCHAR(20) NOT NULL DEFAULT 'UNKNOWN';`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "fiscal_direction_manual" BOOLEAN NOT NULL DEFAULT FALSE;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "client_id" INTEGER DEFAULT NULL;`,
    ];

    for (const sql of statements) {
      try {
        await this.sequelize.query(sql);
      } catch {}
    }
  }

  private async ensureClientSchemaColumns() {
    const statements = [
      `ALTER TABLE "clients" ALTER COLUMN "tax_id" DROP NOT NULL;`,
      `ALTER TABLE "clients" ALTER COLUMN "normalized_tax_id" DROP NOT NULL;`,
      `ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "trade_name" VARCHAR(200) DEFAULT NULL;`,
      `ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "is_carrier" BOOLEAN NOT NULL DEFAULT FALSE;`,
      `ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "tax_id_type" VARCHAR(20) DEFAULT NULL;`,
      `ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "iibb_number" VARCHAR(40) DEFAULT NULL;`,
      `ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "iibb_condition" VARCHAR(60) DEFAULT NULL;`,
      `ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "erp_code" VARCHAR(50) DEFAULT NULL;`,
      `ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "is_customer" BOOLEAN NOT NULL DEFAULT TRUE;`,
      `ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "is_supplier" BOOLEAN NOT NULL DEFAULT FALSE;`,
      `ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "contact_name" VARCHAR(150) DEFAULT NULL;`,
      `ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "secondary_phone" VARCHAR(50) DEFAULT NULL;`,
      `ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "city" VARCHAR(100) DEFAULT NULL;`,
      `ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "province" VARCHAR(100) DEFAULT NULL;`,
      `ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "postal_code" VARCHAR(20) DEFAULT NULL;`,
      `ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "country" VARCHAR(80) DEFAULT NULL;`,
      `ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "payment_terms" VARCHAR(150) DEFAULT NULL;`,
      `ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "cbu" VARCHAR(40) DEFAULT NULL;`,
    ];

    for (const sql of statements) {
      try {
        await this.sequelize.query(sql);
      } catch {}
    }
  }

  private async ensureWhatsappSchemaColumns() {
    const statements = [
      `DROP INDEX IF EXISTS "idx_whatsapp_channels_phone_number_id";`,
      `ALTER TABLE "company_whatsapp_channels" DROP COLUMN IF EXISTS "phone_number_id";`,
      `ALTER TABLE "company_whatsapp_channels" DROP COLUMN IF EXISTS "waba_id";`,
      `ALTER TABLE "company_whatsapp_channels" DROP COLUMN IF EXISTS "display_phone_number";`,
      `ALTER TABLE "company_whatsapp_channels" DROP COLUMN IF EXISTS "verified_name";`,
      `ALTER TABLE "company_whatsapp_channels" DROP COLUMN IF EXISTS "encrypted_access_token";`,
      `ALTER TABLE "company_whatsapp_channels" DROP COLUMN IF EXISTS "encrypted_app_secret";`,
      `ALTER TABLE "company_whatsapp_channels" DROP COLUMN IF EXISTS "verify_token";`,
      `ALTER TABLE "company_whatsapp_channels" DROP COLUMN IF EXISTS "last_webhook_at";`,
      `ALTER TABLE "company_whatsapp_channels" ADD COLUMN IF NOT EXISTS "session_key" VARCHAR(80) DEFAULT '';`,
      `ALTER TABLE "company_whatsapp_channels" ADD COLUMN IF NOT EXISTS "connection_status" VARCHAR(30) NOT NULL DEFAULT 'DISCONNECTED';`,
      `ALTER TABLE "company_whatsapp_channels" ADD COLUMN IF NOT EXISTS "connected_phone" VARCHAR(40) DEFAULT NULL;`,
      `ALTER TABLE "company_whatsapp_channels" ADD COLUMN IF NOT EXISTS "connected_name" VARCHAR(150) DEFAULT NULL;`,
      `ALTER TABLE "company_whatsapp_channels" ADD COLUMN IF NOT EXISTS "ignore_groups" BOOLEAN NOT NULL DEFAULT TRUE;`,
      `ALTER TABLE "company_whatsapp_channels" ADD COLUMN IF NOT EXISTS "group_policy" VARCHAR(20) NOT NULL DEFAULT 'IGNORE';`,
      `ALTER TABLE "company_whatsapp_channels" ADD COLUMN IF NOT EXISTS "allowed_groups" JSONB NOT NULL DEFAULT '[]';`,
      `ALTER TABLE "company_whatsapp_channels" ADD COLUMN IF NOT EXISTS "notify_on_receive" BOOLEAN NOT NULL DEFAULT FALSE;`,
      `ALTER TABLE "company_whatsapp_channels" ADD COLUMN IF NOT EXISTS "notify_on_indexed" BOOLEAN NOT NULL DEFAULT FALSE;`,
      `ALTER TABLE "company_whatsapp_channels" ADD COLUMN IF NOT EXISTS "last_qr_at" TIMESTAMP WITH TIME ZONE DEFAULT NULL;`,
      `ALTER TABLE "company_whatsapp_channels" ADD COLUMN IF NOT EXISTS "last_message_at" TIMESTAMP WITH TIME ZONE DEFAULT NULL;`,
      `ALTER TABLE "whatsapp_messages" ADD COLUMN IF NOT EXISTS "reply_jid" VARCHAR(120) DEFAULT NULL;`,
      `ALTER TABLE "whatsapp_messages" ADD COLUMN IF NOT EXISTS "group_jid" VARCHAR(120) DEFAULT NULL;`,
      `ALTER TABLE "whatsapp_messages" ADD COLUMN IF NOT EXISTS "group_name" VARCHAR(200) DEFAULT NULL;`,
      `ALTER TABLE "company_email_channels" ADD COLUMN IF NOT EXISTS "webhook_secret" VARCHAR(120) DEFAULT NULL;`,
    ];

    for (const sql of statements) {
      try {
        await this.sequelize.query(sql);
      } catch {}
    }
  }

  /**
   * Agrega `audits.actor_type` (USER | AI | SYSTEM). La primera vez clasifica los registros históricos:
   * sin usuario → SYSTEM; extracciones y altas automáticas de clientes/proveedores → AI ("Helpscan AI").
   */
  private async ensureAuditSchemaColumns() {
    try {
      const [existing] = await this.sequelize.query(
        `SELECT 1 FROM information_schema.columns WHERE table_name = 'audits' AND column_name = 'actor_type' LIMIT 1;`,
      );
      const statements = [
        `ALTER TABLE "audits" ADD COLUMN IF NOT EXISTS "actor_type" VARCHAR(20) NOT NULL DEFAULT 'USER';`,
        `CREATE INDEX IF NOT EXISTS "idx_audits_company_created" ON "audits" ("company_id", "created_at" DESC);`,
        `CREATE INDEX IF NOT EXISTS "idx_audits_actor_type" ON "audits" ("actor_type");`,
      ];
      if (existing.length === 0) {
        statements.push(
          `UPDATE "audits" SET "actor_type" = 'SYSTEM' WHERE "user_id" IS NULL;`,
          `UPDATE "audits" SET "actor_type" = 'AI', "user_name" = 'Helpscan AI'
           WHERE "description" LIKE 'Extracción IA completada%'
              OR "description" LIKE 'Se creó automáticamente el cliente%'
              OR "description" LIKE 'Registró automáticamente al proveedor%'
              OR "description" LIKE 'Marcó a % como proveedor (detectado en comprobante recibido)';`,
        );
      }
      for (const sql of statements) {
        await this.sequelize.query(sql);
      }
    } catch (error: any) {
      this.logger.warn(
        `No se pudo actualizar el esquema de auditoría: ${error.message}`,
      );
    }
  }

  /**
   * Módulo de cada conciliación (Compras / Ventas). Al crear la columna, las existentes se
   * clasifican por sus requisitos: si exigen una factura emitida por la empresa, son de Ventas.
   */
  private async ensureConciliationTemplateScope() {
    try {
      const [rows] = await this.sequelize.query(
        `SELECT 1 FROM information_schema.columns WHERE table_name = 'conciliation_templates' AND column_name = 'circuit_scope';`,
      );
      if (rows.length > 0) return;

      await this.sequelize.query(
        `ALTER TABLE "conciliation_templates" ADD COLUMN "circuit_scope" VARCHAR(20) NOT NULL DEFAULT 'purchases';`,
      );
      await this.sequelize.query(
        `UPDATE "conciliation_templates" SET "circuit_scope" = 'sales'
         WHERE "requirements" @> '[{"documentType": "factura", "fiscalDirection": "EMITTED"}]'::jsonb;`,
      );
      this.logger.log(
        'Conciliaciones clasificadas por módulo (Compras / Ventas).',
      );
    } catch (error: any) {
      this.logger.warn(
        `No se pudo agregar el módulo de las conciliaciones: ${error.message}`,
      );
    }
  }

  /**
   * Ya no hay conciliaciones precargadas: cada compañía crea las suyas. La primera vez se borra la
   * "Conciliación de Compra" automática que nadie editó; si alguien la editó, queda como una más.
   */
  private async removePreloadedConciliationTemplates() {
    try {
      const [rows] = await this.sequelize.query(
        `SELECT 1 FROM information_schema.columns WHERE table_name = 'conciliation_templates' AND column_name = 'is_default';`,
      );
      if (rows.length === 0) return;

      await this.sequelize.query(
        `DELETE FROM "conciliation_templates" WHERE "is_default" = TRUE AND "updated_by_user_id" IS NULL;`,
      );
      await this.sequelize.query(
        `DROP INDEX IF EXISTS "idx_conciliation_templates_one_default";`,
      );
      await this.sequelize.query(
        `ALTER TABLE "conciliation_templates" DROP COLUMN "is_default";`,
      );
      this.logger.log('Conciliaciones precargadas eliminadas: cada compañía crea las suyas.');
    } catch (error: any) {
      this.logger.warn(
        `No se pudieron quitar las conciliaciones precargadas: ${error.message}`,
      );
    }
  }

  private async ensureConciliationTemplateIndexes() {
    const statements = [
      `CREATE INDEX IF NOT EXISTS "idx_conciliation_templates_company_id" ON "conciliation_templates" ("company_id");`,
    ];
    for (const sql of statements) {
      try {
        await this.sequelize.query(sql);
      } catch {}
    }
  }

  private async ensureEmailSchemaColumns() {
    const statements = [
      `ALTER TABLE "company_email_channels" ADD COLUMN IF NOT EXISTS "sender_policy" VARCHAR(20) NOT NULL DEFAULT 'ALL';`,
      `ALTER TABLE "company_email_channels" ADD COLUMN IF NOT EXISTS "allowed_senders" JSONB NOT NULL DEFAULT '[]';`,
    ];

    for (const sql of statements) {
      try {
        await this.sequelize.query(sql);
      } catch {}
    }
  }

  /**
   * Migra canales Email, WhatsApp y Telegram desde unicidad por compañía a unicidad
   * por usuario `(company_id, user_id)`, asignando los canales y mensajes previos al
   * usuario administrador de cada compañía.
   */
  private async ensureUserChannelsMigration() {
    const statements = [
      `ALTER TABLE "company_email_channels" ADD COLUMN IF NOT EXISTS "user_id" INTEGER REFERENCES "users"("id") ON DELETE SET NULL;`,
      `ALTER TABLE "company_whatsapp_channels" ADD COLUMN IF NOT EXISTS "user_id" INTEGER REFERENCES "users"("id") ON DELETE SET NULL;`,
      `ALTER TABLE "company_telegram_channels" ADD COLUMN IF NOT EXISTS "user_id" INTEGER REFERENCES "users"("id") ON DELETE SET NULL;`,
      `ALTER TABLE "email_messages" ADD COLUMN IF NOT EXISTS "user_id" INTEGER REFERENCES "users"("id") ON DELETE SET NULL;`,
      `ALTER TABLE "whatsapp_messages" ADD COLUMN IF NOT EXISTS "user_id" INTEGER REFERENCES "users"("id") ON DELETE SET NULL;`,
      `ALTER TABLE "telegram_messages" ADD COLUMN IF NOT EXISTS "user_id" INTEGER REFERENCES "users"("id") ON DELETE SET NULL;`,

      // Quitar constraints/índices UNIQUE antiguos solo sobre company_id
      `ALTER TABLE "company_email_channels" DROP CONSTRAINT IF EXISTS "company_email_channels_company_id_key";`,
      `ALTER TABLE "company_whatsapp_channels" DROP CONSTRAINT IF EXISTS "company_whatsapp_channels_company_id_key";`,
      `ALTER TABLE "company_telegram_channels" DROP CONSTRAINT IF EXISTS "company_telegram_channels_company_id_key";`,
      `DROP INDEX IF EXISTS "company_email_channels_company_id_key";`,
      `DROP INDEX IF EXISTS "company_whatsapp_channels_company_id_key";`,
      `DROP INDEX IF EXISTS "company_telegram_channels_company_id_key";`,

      // Backfill: asignar canales existentes sin user_id al admin principal de la compañía
      `UPDATE "company_email_channels" ch
       SET "user_id" = COALESCE(
         (SELECT u."id" FROM "users" u
          LEFT JOIN "roles" r ON r."id" = u."role_id"
          WHERE u."company_id" = ch."company_id"
            AND (u."is_admin" = TRUE OR r."slug" IN ('company_admin', 'admin'))
          ORDER BY (u."status" = 'ACTIVE') DESC, u."id" ASC LIMIT 1),
         (SELECT u."id" FROM "users" u WHERE u."company_id" = ch."company_id" ORDER BY u."id" ASC LIMIT 1)
       )
       WHERE ch."user_id" IS NULL;`,
      `UPDATE "company_whatsapp_channels" ch
       SET "user_id" = COALESCE(
         (SELECT u."id" FROM "users" u
          LEFT JOIN "roles" r ON r."id" = u."role_id"
          WHERE u."company_id" = ch."company_id"
            AND (u."is_admin" = TRUE OR r."slug" IN ('company_admin', 'admin'))
          ORDER BY (u."status" = 'ACTIVE') DESC, u."id" ASC LIMIT 1),
         (SELECT u."id" FROM "users" u WHERE u."company_id" = ch."company_id" ORDER BY u."id" ASC LIMIT 1)
       )
       WHERE ch."user_id" IS NULL;`,
      `UPDATE "company_telegram_channels" ch
       SET "user_id" = COALESCE(
         (SELECT u."id" FROM "users" u
          LEFT JOIN "roles" r ON r."id" = u."role_id"
          WHERE u."company_id" = ch."company_id"
            AND (u."is_admin" = TRUE OR r."slug" IN ('company_admin', 'admin'))
          ORDER BY (u."status" = 'ACTIVE') DESC, u."id" ASC LIMIT 1),
         (SELECT u."id" FROM "users" u WHERE u."company_id" = ch."company_id" ORDER BY u."id" ASC LIMIT 1)
       )
       WHERE ch."user_id" IS NULL;`,

      // Backfill mensajes históricos y documentos desde sus canales migrados
      `UPDATE "email_messages" m SET "user_id" = ch."user_id"
       FROM "company_email_channels" ch WHERE m."channel_id" = ch."id" AND m."user_id" IS NULL AND ch."user_id" IS NOT NULL;`,
      `UPDATE "email_messages" m SET "user_id" = ch."user_id"
       FROM "company_email_channels" ch WHERE m."company_id" = ch."company_id" AND m."user_id" IS NULL AND ch."user_id" IS NOT NULL;`,
      `UPDATE "whatsapp_messages" m SET "user_id" = ch."user_id"
       FROM "company_whatsapp_channels" ch WHERE m."channel_id" = ch."id" AND m."user_id" IS NULL AND ch."user_id" IS NOT NULL;`,
      `UPDATE "whatsapp_messages" m SET "user_id" = ch."user_id"
       FROM "company_whatsapp_channels" ch WHERE m."company_id" = ch."company_id" AND m."user_id" IS NULL AND ch."user_id" IS NOT NULL;`,
      `UPDATE "telegram_messages" m SET "user_id" = ch."user_id"
       FROM "company_telegram_channels" ch WHERE m."channel_id" = ch."id" AND m."user_id" IS NULL AND ch."user_id" IS NOT NULL;`,
      `UPDATE "telegram_messages" m SET "user_id" = ch."user_id"
       FROM "company_telegram_channels" ch WHERE m."company_id" = ch."company_id" AND m."user_id" IS NULL AND ch."user_id" IS NOT NULL;`,
      `UPDATE "documents" d
       SET "user_id" = COALESCE(
         (SELECT u."id" FROM "users" u
          LEFT JOIN "roles" r ON r."id" = u."role_id"
          WHERE u."company_id" = d."company_id"
            AND (u."is_admin" = TRUE OR r."slug" IN ('company_admin', 'admin'))
          ORDER BY (u."status" = 'ACTIVE') DESC, u."id" ASC LIMIT 1),
         (SELECT u."id" FROM "users" u WHERE u."company_id" = d."company_id" ORDER BY u."id" ASC LIMIT 1)
       )
       WHERE d."user_id" IS NULL AND d."source" IN ('EMAIL', 'WHATSAPP', 'TELEGRAM');`,

      // Índices únicos compuestos por compañía y usuario
      `CREATE UNIQUE INDEX IF NOT EXISTS "idx_email_channels_company_user_unique" ON "company_email_channels" ("company_id", "user_id") WHERE "user_id" IS NOT NULL;`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "idx_whatsapp_channels_company_user_unique" ON "company_whatsapp_channels" ("company_id", "user_id") WHERE "user_id" IS NOT NULL;`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "idx_telegram_channels_company_user_unique" ON "company_telegram_channels" ("company_id", "user_id") WHERE "user_id" IS NOT NULL;`,
    ];

    for (const sql of statements) {
      try {
        await this.sequelize.query(sql);
      } catch {}
    }
  }

  private async ensureIndexes() {
    const singleColumnIndexes = [
      { table: 'plans', name: 'idx_plans_slug', column: 'slug' },
      { table: 'companies', name: 'idx_companies_slug', column: 'slug' },
      { table: 'companies', name: 'idx_companies_plan_id', column: 'plan_id' },
      {
        table: 'company_monthly_usages',
        name: 'idx_company_monthly_usages_company_id',
        column: 'company_id',
      },
      { table: 'users', name: 'idx_users_company_id', column: 'company_id' },
      { table: 'users', name: 'idx_users_email', column: 'email' },
      { table: 'roles', name: 'idx_roles_company_id', column: 'company_id' },
      { table: 'audits', name: 'idx_audits_company_id', column: 'company_id' },
      { table: 'audits', name: 'idx_audits_user_id', column: 'user_id' },
      {
        table: 'notifications',
        name: 'idx_notifications_company_id',
        column: 'company_id',
      },
      {
        table: 'notifications',
        name: 'idx_notifications_user_id',
        column: 'user_id',
      },
      {
        table: 'documents',
        name: 'idx_documents_company_id',
        column: 'company_id',
      },
      { table: 'documents', name: 'idx_documents_user_id', column: 'user_id' },
      { table: 'documents', name: 'idx_documents_status', column: 'status' },
      {
        table: 'documents',
        name: 'idx_documents_fiscal_direction',
        column: 'fiscal_direction',
      },
      {
        table: 'documents',
        name: 'idx_documents_file_hash',
        column: 'file_hash',
      },
      {
        table: 'documents',
        name: 'idx_documents_purchase_order_number',
        column: 'purchase_order_number',
      },
      {
        table: 'documents',
        name: 'idx_documents_department',
        column: 'department',
      },
      {
        table: 'documents',
        name: 'idx_documents_recipient_tax_id',
        column: 'recipient_tax_id',
      },
      {
        table: 'documents',
        name: 'idx_documents_due_date',
        column: 'due_date',
      },
      {
        table: 'documents',
        name: 'idx_documents_payment_status',
        column: 'payment_status',
      },
      {
        table: 'documents',
        name: 'idx_documents_issuer_tax_id',
        column: 'issuer_tax_id',
      },
      {
        table: 'documents',
        name: 'idx_documents_client_id',
        column: 'client_id',
      },
      {
        table: 'clients',
        name: 'idx_clients_company_id',
        column: 'company_id',
      },
      { table: 'clients', name: 'idx_clients_erp_code', column: 'erp_code' },
      {
        table: 'ftp_devices',
        name: 'idx_ftp_devices_company_id',
        column: 'company_id',
      },
      {
        table: 'ftp_devices',
        name: 'idx_ftp_devices_status',
        column: 'status',
      },
      {
        table: 'company_email_channels',
        name: 'idx_email_channels_company_id',
        column: 'company_id',
      },
      {
        table: 'company_email_channels',
        name: 'idx_email_channels_user_id',
        column: 'user_id',
      },
      {
        table: 'email_messages',
        name: 'idx_email_messages_company_id',
        column: 'company_id',
      },
      {
        table: 'email_messages',
        name: 'idx_email_messages_user_id',
        column: 'user_id',
      },
      {
        table: 'email_messages',
        name: 'idx_email_messages_status',
        column: 'status',
      },
      {
        table: 'email_messages',
        name: 'idx_email_messages_message_id',
        column: 'message_id',
      },
      {
        table: 'company_whatsapp_channels',
        name: 'idx_whatsapp_channels_company_id',
        column: 'company_id',
      },
      {
        table: 'company_whatsapp_channels',
        name: 'idx_whatsapp_channels_user_id',
        column: 'user_id',
      },
      {
        table: 'whatsapp_messages',
        name: 'idx_whatsapp_messages_company_id',
        column: 'company_id',
      },
      {
        table: 'whatsapp_messages',
        name: 'idx_whatsapp_messages_user_id',
        column: 'user_id',
      },
      {
        table: 'whatsapp_messages',
        name: 'idx_whatsapp_messages_status',
        column: 'status',
      },
      {
        table: 'whatsapp_messages',
        name: 'idx_whatsapp_messages_external_id',
        column: 'external_message_id',
      },
      {
        table: 'company_telegram_channels',
        name: 'idx_telegram_channels_company_id',
        column: 'company_id',
      },
      {
        table: 'company_telegram_channels',
        name: 'idx_telegram_channels_user_id',
        column: 'user_id',
      },
      {
        table: 'telegram_messages',
        name: 'idx_telegram_messages_company_id',
        column: 'company_id',
      },
      {
        table: 'telegram_messages',
        name: 'idx_telegram_messages_user_id',
        column: 'user_id',
      },
      {
        table: 'telegram_messages',
        name: 'idx_telegram_messages_status',
        column: 'status',
      },
      {
        table: 'telegram_messages',
        name: 'idx_telegram_messages_external_id',
        column: 'external_message_id',
      },
      {
        table: 'demo_requests',
        name: 'idx_demo_requests_status',
        column: 'status',
      },
      {
        table: 'demo_requests',
        name: 'idx_demo_requests_created_at',
        column: 'created_at',
      },
      {
        table: 'security_ip_intelligence',
        name: 'idx_security_ip_blocked',
        column: 'is_blocked',
      },
      {
        table: 'security_ip_intelligence',
        name: 'idx_security_ip_last_seen',
        column: 'last_seen_at',
      },
      {
        table: 'security_login_events',
        name: 'idx_security_login_ip',
        column: 'ip_address',
      },
      {
        table: 'security_login_events',
        name: 'idx_security_login_event_type',
        column: 'event_type',
      },
      {
        table: 'security_login_events',
        name: 'idx_security_login_created_at',
        column: 'created_at',
      },
      {
        table: 'security_error_logs',
        name: 'idx_security_err_status',
        column: 'status_code',
      },
      {
        table: 'security_error_logs',
        name: 'idx_security_err_source',
        column: 'source',
      },
      {
        table: 'security_error_logs',
        name: 'idx_security_err_ip',
        column: 'ip_address',
      },
      {
        table: 'security_error_logs',
        name: 'idx_security_err_created_at',
        column: 'created_at',
      },
      {
        table: 'security_access_logs',
        name: 'idx_security_access_created_at',
        column: 'created_at',
      },
      {
        table: 'security_access_logs',
        name: 'idx_security_access_ip',
        column: 'ip_address',
      },
      {
        table: 'security_access_logs',
        name: 'idx_security_access_status_code',
        column: 'status_code',
      },
      {
        table: 'security_access_logs',
        name: 'idx_security_access_country_code',
        column: 'country_code',
      },
      {
        table: 'security_access_logs',
        name: 'idx_security_access_event_type',
        column: 'event_type',
      },
    ];

    for (const idx of singleColumnIndexes) {
      try {
        await this.sequelize.query(
          `CREATE INDEX IF NOT EXISTS "${idx.name}" ON "${idx.table}" ("${idx.column}");`,
        );
      } catch {}
    }

    const advancedDocumentIndexes = [
      `DROP INDEX IF EXISTS "idx_clients_company_normalized_tax_id";`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "idx_clients_company_normalized_tax_id" ON "clients" ("company_id", "normalized_tax_id") WHERE "normalized_tax_id" IS NOT NULL;`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "idx_doc_type_forms_global_code" ON "document_type_forms" ("code") WHERE "company_id" IS NULL;`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "idx_doc_type_forms_company_code" ON "document_type_forms" ("company_id", "code") WHERE "company_id" IS NOT NULL;`,
      `CREATE INDEX IF NOT EXISTS "idx_doc_form_records_company_type" ON "document_form_records" ("company_id", "document_type");`,
      `CREATE INDEX IF NOT EXISTS "idx_doc_form_records_data_gin" ON "document_form_records" USING GIN ("form_data");`,
      `CREATE INDEX IF NOT EXISTS "idx_doc_links_company_id" ON "document_links" ("company_id");`,
      `CREATE INDEX IF NOT EXISTS "idx_doc_links_source_id" ON "document_links" ("source_document_id");`,
      `CREATE INDEX IF NOT EXISTS "idx_doc_links_target_id" ON "document_links" ("target_document_id");`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "idx_doc_links_unique_pair" ON "document_links" ("company_id", "source_document_id", "target_document_id", "link_type");`,
      `CREATE INDEX IF NOT EXISTS "idx_documents_company_type" ON "documents" ("company_id", "document_type");`,
      `CREATE INDEX IF NOT EXISTS "idx_documents_company_date" ON "documents" ("company_id", "document_date");`,
      `CREATE INDEX IF NOT EXISTS "idx_documents_extracted_data_gin" ON "documents" USING GIN ("extracted_data");`,
      `CREATE INDEX IF NOT EXISTS "idx_documents_fts_spanish" ON "documents" USING GIN (to_tsvector('spanish', coalesce("raw_text", '') || ' ' || coalesce("summary", '')));`,
    ];

    for (const sql of advancedDocumentIndexes) {
      try {
        await this.sequelize.query(sql);
      } catch {}
    }
  }

  private async sanitizeMultitenantDataIsolation() {
    const cleanupQueries = [
      // El Super Admin global nunca debe pertenecer a una compañía tenant específica
      `UPDATE "users" SET "company_id" = NULL WHERE LOWER("username") = 'superadmin' OR "role_id" IN (SELECT "id" FROM "roles" WHERE "slug" = 'superadmin');`,
      // Limpiar company_id residual en auditorías de entidades globales de plataforma
      `UPDATE "audits" SET "company_id" = NULL WHERE LOWER("entity") IN ('plan', 'plans', 'permission', 'permissions', 'demorequest');`,
      // Purgar cualquier notificación cruzada recibida por usuarios de otra compañía
      `DELETE FROM "notifications" n USING "users" u WHERE n."user_id" = u."id" AND u."company_id" IS NOT NULL AND n."company_id" IS NOT NULL AND n."company_id" <> u."company_id";`,
      `DELETE FROM "notifications" n USING "users" u WHERE n."user_id" = u."id" AND u."company_id" IS NOT NULL AND n."type" = 'system.company_created';`,
    ];

    for (const sql of cleanupQueries) {
      try {
        await this.sequelize.query(sql);
      } catch {}
    }
  }

  private async provisionTenantStorageDirectories() {
    try {
      const companyModel = this.sequelize.models['Company'];
      if (!companyModel) return;
      const companies = await companyModel.findAll({
        attributes: ['id', 'name', 'slug'],
        raw: true,
      });
      for (const comp of companies as unknown as Array<{
        id: number;
        name?: string;
        slug?: string;
      }>) {
        ensureTenantDirectories(comp.id, comp.slug || comp.name);
      }
      this.logger.log(
        `📁 Directorios storage/tenancy/company_<id>_<slug>/{inbox,vault,quarantine} listos para ${companies.length} compañía(s).`,
      );
    } catch (error: any) {
      this.logger.warn(
        `No se pudieron aprovisionar directorios de storage: ${error?.message}`,
      );
    }
  }
}
