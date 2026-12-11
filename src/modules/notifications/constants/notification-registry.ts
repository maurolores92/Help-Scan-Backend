/**
 * Catálogo Canónico de Notificaciones de HelpScan Admin.
 * Fuente única de verdad para tipos, metadatos y destinatarios.
 */

export enum NotificationCategory {
  SYSTEM = 'system',
  SECURITY = 'security',
  COMPANIES = 'companies',
  DOCUMENTS = 'documents',
}

export type RecipientTargetRule =
  | 'superadmin'
  | 'company_admin'
  | 'target_user'
  | 'company_users';

export interface NotificationDefinition {
  key: string;
  category: NotificationCategory;
  label: string;
  description: string;
  icon: string;
  emoji: string;
  defaultInApp: boolean;
  defaultRecipients: RecipientTargetRule[];
}

export const NOTIFICATION_REGISTRY: Record<string, NotificationDefinition> = {
  // ── 1. Documentos y Procesamiento IA (Exclusivo de cada Compañía) ─────────
  'document.uploaded': {
    key: 'document.uploaded',
    category: NotificationCategory.DOCUMENTS,
    label: 'Documento subido',
    description: 'Cuando se carga un nuevo archivo PDF a la compañía',
    icon: 'tabler:file-upload',
    emoji: '📄',
    defaultInApp: true,
    defaultRecipients: ['company_admin', 'company_users', 'target_user'],
  },
  'document.processed': {
    key: 'document.processed',
    category: NotificationCategory.DOCUMENTS,
    label: 'Documento procesado por IA',
    description: 'Cuando el pipeline de IA finaliza la extracción de datos del PDF',
    icon: 'tabler:sparkles',
    emoji: '✨',
    defaultInApp: true,
    defaultRecipients: ['company_admin', 'company_users', 'target_user'],
  },
  'document.error': {
    key: 'document.error',
    category: NotificationCategory.DOCUMENTS,
    label: 'Error en procesamiento de PDF',
    description: 'Cuando ocurre un fallo al extraer o procesar un documento',
    icon: 'tabler:alert-triangle',
    emoji: '⚠️',
    defaultInApp: true,
    defaultRecipients: ['company_admin', 'target_user'],
  },
  'client.created': {
    key: 'client.created',
    category: NotificationCategory.DOCUMENTS,
    label: 'Cliente registrado',
    description: 'Cuando se registra un nuevo cliente y se asocian comprobantes por CUIT/CUIL',
    icon: 'tabler:user-check',
    emoji: '👤',
    defaultInApp: true,
    defaultRecipients: ['company_admin'],
  },
  'client.updated': {
    key: 'client.updated',
    category: NotificationCategory.DOCUMENTS,
    label: 'Cliente actualizado',
    description: 'Cuando se actualizan los datos fiscales o de contacto de un cliente',
    icon: 'tabler:user-edit',
    emoji: '📝',
    defaultInApp: true,
    defaultRecipients: ['company_admin'],
  },
  'ftp_device.configured': {
    key: 'ftp_device.configured',
    category: NotificationCategory.DOCUMENTS,
    label: 'Acceso FTP / equipo HP configurado',
    description: 'Cuando se crea, modifica o cambia de estado un acceso FTP/SFTP/FTPS para una impresora HP',
    icon: 'tabler:printer',
    emoji: '🖨️',
    defaultInApp: true,
    defaultRecipients: ['company_admin', 'superadmin'],
  },
  'ftp_device.file_rejected': {
    key: 'ftp_device.file_rejected',
    category: NotificationCategory.DOCUMENTS,
    label: 'Archivo FTP rechazado o en cuarentena',
    description: 'Cuando un equipo HP sube un archivo inválido, corrupto o que excede la cuota de almacenamiento',
    icon: 'tabler:shield-exclamation',
    emoji: '🚫',
    defaultInApp: true,
    defaultRecipients: ['company_admin'],
  },
  'channel.email_configured': {
    key: 'channel.email_configured',
    category: NotificationCategory.DOCUMENTS,
    label: 'Canal de correo IMAP configurado',
    description: 'Cuando se configura, actualiza o activa el buzón de ingesta automática por correo electrónico',
    icon: 'tabler:mail-cog',
    emoji: '📧',
    defaultInApp: true,
    defaultRecipients: ['company_admin'],
  },
  'channel.email_received': {
    key: 'channel.email_received',
    category: NotificationCategory.DOCUMENTS,
    label: 'Comprobante ingresado por correo',
    description: 'Cuando el sincronizador IMAP descarga o genera un documento PDF desde un correo recibido',
    icon: 'tabler:mail-check',
    emoji: '📬',
    defaultInApp: true,
    defaultRecipients: ['company_admin', 'company_users'],
  },
  'channel.whatsapp_configured': {
    key: 'channel.whatsapp_configured',
    category: NotificationCategory.DOCUMENTS,
    label: 'Canal de WhatsApp configurado',
    description: 'Cuando se configura o actualiza la conexión con WhatsApp Cloud API',
    icon: 'tabler:brand-whatsapp',
    emoji: '💬',
    defaultInApp: true,
    defaultRecipients: ['company_admin'],
  },
  'channel.whatsapp_received': {
    key: 'channel.whatsapp_received',
    category: NotificationCategory.DOCUMENTS,
    label: 'Comprobante ingresado por WhatsApp',
    description: 'Cuando llega un PDF o imagen de comprobante por WhatsApp Business',
    icon: 'tabler:brand-whatsapp',
    emoji: '📲',
    defaultInApp: true,
    defaultRecipients: ['company_admin', 'company_users'],
  },
  'channel.telegram_configured': {
    key: 'channel.telegram_configured',
    category: NotificationCategory.DOCUMENTS,
    label: 'Bot de Telegram configurado',
    description: 'Cuando se conecta o actualiza el bot corporativo de Telegram de la empresa',
    icon: 'tabler:brand-telegram',
    emoji: '✈️',
    defaultInApp: true,
    defaultRecipients: ['company_admin'],
  },
  'channel.telegram_received': {
    key: 'channel.telegram_received',
    category: NotificationCategory.DOCUMENTS,
    label: 'Comprobante ingresado por Telegram',
    description: 'Cuando llega un PDF o imagen de comprobante al bot de Telegram de la empresa',
    icon: 'tabler:brand-telegram',
    emoji: '📨',
    defaultInApp: true,
    defaultRecipients: ['company_admin', 'company_users'],
  },

  // ── 2. Compañías / Tenants & Planes (Plataforma y Límites) ────────────────
  'system.company_created': {
    key: 'system.company_created',
    category: NotificationCategory.COMPANIES,
    label: 'Nueva compañía creada',
    description: 'Cuando se da de alta una nueva organización en HelpScan Admin',
    icon: 'tabler:building',
    emoji: '🏢',
    defaultInApp: true,
    defaultRecipients: ['superadmin'],
  },
  'system.company_updated': {
    key: 'system.company_updated',
    category: NotificationCategory.COMPANIES,
    label: 'Compañía actualizada',
    description: 'Cuando se actualizan los datos de una compañía',
    icon: 'tabler:edit',
    emoji: '📝',
    defaultInApp: true,
    defaultRecipients: ['superadmin', 'company_admin'],
  },
  'company.plan_updated': {
    key: 'company.plan_updated',
    category: NotificationCategory.COMPANIES,
    label: 'Plan o límites actualizados',
    description: 'Cuando el Super Admin asigna o modifica el plan y cupos de una compañía',
    icon: 'tabler:award',
    emoji: '🏅',
    defaultInApp: true,
    defaultRecipients: ['superadmin', 'company_admin'],
  },
  'company.quota_warning': {
    key: 'company.quota_warning',
    category: NotificationCategory.COMPANIES,
    label: 'Alerta preventiva de cupo',
    description: 'Cuando el consumo de usuarios, storage o consultas IA supera el 85% del plan',
    icon: 'tabler:gauge',
    emoji: '⚡',
    defaultInApp: true,
    defaultRecipients: ['company_admin', 'superadmin'],
  },
  'company.quota_exceeded': {
    key: 'company.quota_exceeded',
    category: NotificationCategory.COMPANIES,
    label: 'Límite de plan alcanzado',
    description: 'Cuando se alcanza el 100% de un límite contratado (usuarios, storage o IA)',
    icon: 'tabler:alert-octagon',
    emoji: '🛑',
    defaultInApp: true,
    defaultRecipients: ['company_admin', 'superadmin'],
  },

  // ── 3. Usuarios y Seguridad (Aislados por Compañía) ───────────────────────
  'system.user_created': {
    key: 'system.user_created',
    category: NotificationCategory.SYSTEM,
    label: 'Nuevo usuario registrado',
    description: 'Cuando se da de alta un nuevo usuario en la compañía',
    icon: 'tabler:user-plus',
    emoji: '👤',
    defaultInApp: true,
    defaultRecipients: ['company_admin'],
  },
  'system.conciliation_template_created': {
    key: 'system.conciliation_template_created',
    category: NotificationCategory.SYSTEM,
    label: 'Nueva conciliación configurada',
    description: 'Cuando se crea un nuevo tipo de conciliación (ej. Conciliación de Logística)',
    icon: 'tabler:git-merge',
    emoji: '🧩',
    defaultInApp: true,
    defaultRecipients: ['company_admin'],
  },
  'system.conciliation_template_deleted': {
    key: 'system.conciliation_template_deleted',
    category: NotificationCategory.SYSTEM,
    label: 'Conciliación eliminada',
    description: 'Cuando se elimina un tipo de conciliación configurado',
    icon: 'tabler:git-merge',
    emoji: '🗑️',
    defaultInApp: true,
    defaultRecipients: ['company_admin'],
  },
  'system.security_alert': {
    key: 'system.security_alert',
    category: NotificationCategory.SECURITY,
    label: 'Alerta de seguridad',
    description: 'Eventos críticos de seguridad, creación o cambios de roles y contraseñas',
    icon: 'tabler:shield-lock',
    emoji: '🚨',
    defaultInApp: true,
    defaultRecipients: ['company_admin', 'target_user'],
  },
  'security.threat_detected': {
    key: 'security.threat_detected',
    category: NotificationCategory.SECURITY,
    label: 'Amenaza o anomalía de seguridad detectada',
    description: 'Intentos de fuerza bruta, ráfagas de errores 500 o accesos sospechosos',
    icon: 'tabler:shield-exclamation',
    emoji: '🛡️',
    defaultInApp: true,
    defaultRecipients: ['superadmin'],
  },
  'security.ip_blocked': {
    key: 'security.ip_blocked',
    category: NotificationCategory.SECURITY,
    label: 'IP bloqueada o desbloqueada',
    description: 'Cuando el Super Admin bloquea o habilita el acceso de una dirección IP',
    icon: 'tabler:ban',
    emoji: '⛔',
    defaultInApp: true,
    defaultRecipients: ['superadmin'],
  },
};
