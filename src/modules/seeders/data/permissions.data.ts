import { CategoriaPermiso } from '../../permissions/permission.model';

/**
 * Permisos de plataforma antiguos que NO deben existir como permisos asignables.
 * Compañías, Planes, Catálogo de Permisos y Administración de Notificaciones
 * están reservados exclusivamente al rol `superadmin`.
 */
export const DEPRECATED_PLATFORM_PERMISSIONS = [
  'VIEW_COMPANIES',
  'CREATE_COMPANY',
  'UPDATE_COMPANY',
  'DELETE_COMPANY',
  'VIEW_PLANS',
  'CREATE_PLAN',
  'UPDATE_PLAN',
  'DELETE_PLAN',
  'VIEW_PERMISSIONS',
  'ASSIGN_PERMISSIONS',
  'VIEW_NOTIFICATIONS',
  'MANAGE_NOTIFICATIONS',
];

export const permissionsData = [
  // ==========================================
  // CORE / DASHBOARD
  // ==========================================
  {
    name: 'VIEW_DASHBOARD',
    displayName: 'Ver Dashboard',
    description: 'Permite visualizar el panel de control y resumen operativo de la compañía',
    categoria: CategoriaPermiso.CORE,
  },
  {
    name: 'VIEW_COMPANY_PROFILE',
    displayName: 'Ver Datos de la Empresa',
    description: 'Permite visualizar la ficha fiscal y de contacto de la propia compañía',
    categoria: CategoriaPermiso.CORE,
  },
  {
    name: 'MANAGE_COMPANY_PROFILE',
    displayName: 'Editar Datos de la Empresa',
    description: 'Permite actualizar CUIT, razón social, teléfono y dirección de la empresa para clasificar comprobantes emitidos y recibidos',
    categoria: CategoriaPermiso.CORE,
  },

  // ==========================================
  // USUARIOS
  // ==========================================
  {
    name: 'VIEW_USERS',
    displayName: 'Ver Usuarios',
    description: 'Permite visualizar el listado de usuarios y cupo de usuarios de la compañía',
    categoria: CategoriaPermiso.USERS,
  },
  {
    name: 'CREATE_USER',
    displayName: 'Crear Usuarios',
    description: 'Otorga la capacidad de registrar nuevos usuarios dentro de la compañía',
    categoria: CategoriaPermiso.USERS,
  },
  {
    name: 'UPDATE_USER',
    displayName: 'Editar Usuarios',
    description: 'Permite modificar datos, estado y excepciones de acceso de usuarios de la compañía',
    categoria: CategoriaPermiso.USERS,
  },
  {
    name: 'DELETE_USER',
    displayName: 'Eliminar Usuarios',
    description: 'Permite desactivar usuarios de la compañía',
    categoria: CategoriaPermiso.USERS,
  },

  // ==========================================
  // ROLES
  // ==========================================
  {
    name: 'VIEW_ROLES',
    displayName: 'Ver Roles',
    description: 'Permite visualizar los roles configurados en la compañía',
    categoria: CategoriaPermiso.ROLES,
  },
  {
    name: 'CREATE_ROLE',
    displayName: 'Crear Roles',
    description: 'Habilita la creación de nuevos roles personalizados para la compañía',
    categoria: CategoriaPermiso.ROLES,
  },
  {
    name: 'UPDATE_ROLE',
    displayName: 'Editar Roles',
    description: 'Permite modificar nombres y accesos de los roles de la compañía',
    categoria: CategoriaPermiso.ROLES,
  },
  {
    name: 'DELETE_ROLE',
    displayName: 'Eliminar Roles',
    description: 'Habilita la eliminación de roles personalizados de la compañía',
    categoria: CategoriaPermiso.ROLES,
  },

  // ==========================================
  // DOCUMENTOS & PROCESAMIENTO IA (HC-SCAN)
  // ==========================================
  {
    name: 'VIEW_DOCUMENTS',
    displayName: 'Ver Documentos',
    description: 'Permite visualizar los archivos PDF y el uso de almacenamiento del plan',
    categoria: CategoriaPermiso.DOCUMENTS,
  },
  {
    name: 'UPLOAD_DOCUMENT',
    displayName: 'Subir Documentos',
    description: 'Permite cargar nuevos archivos PDF para su procesamiento con IA',
    categoria: CategoriaPermiso.DOCUMENTS,
  },
  {
    name: 'DELETE_DOCUMENT',
    displayName: 'Eliminar Documentos',
    description: 'Permite eliminar archivos PDF y liberar espacio de almacenamiento',
    categoria: CategoriaPermiso.DOCUMENTS,
  },
  {
    name: 'EXPORT_DOCUMENT_ERP',
    displayName: 'Enviar Documentos al ERP',
    description: 'Permite precargar comprobantes validados en el sistema ERP de la empresa (Tango, Bejerman, Softland)',
    categoria: CategoriaPermiso.DOCUMENTS,
  },
  {
    name: 'QUERY_AI_DOCUMENTS',
    displayName: 'Consultar Documentos con IA',
    description: 'Habilita el motor de consultas inteligentes y visibilidad del cupo mensual de IA',
    categoria: CategoriaPermiso.DOCUMENTS,
  },
  {
    name: 'VIEW_FTP_DEVICES',
    displayName: 'Ver Impresoras HP y FTP',
    description: 'Permite visualizar los equipos HP configurados y sus carpetas/estados de conexión FTP',
    categoria: CategoriaPermiso.DOCUMENTS,
  },
  {
    name: 'MANAGE_FTP_DEVICES',
    displayName: 'Gestionar Impresoras HP y FTP',
    description: 'Permite crear, editar, suspender y consultar credenciales de acceso FTP/SFTP/FTPS para equipos HP',
    categoria: CategoriaPermiso.DOCUMENTS,
  },
  {
    name: 'VIEW_CONCILIATION_TEMPLATES',
    displayName: 'Ver Tipos de Conciliación',
    description: 'Permite ver los tipos de conciliación configurados (ej. Compra, Logística) y sus requisitos',
    categoria: CategoriaPermiso.DOCUMENTS,
  },
  {
    name: 'MANAGE_CONCILIATION_TEMPLATES',
    displayName: 'Gestionar Tipos de Conciliación',
    description: 'Permite crear, editar y eliminar los tipos de conciliación y definir qué comprobantes la completan',
    categoria: CategoriaPermiso.DOCUMENTS,
  },
  {
    name: 'VIEW_CHANNELS',
    displayName: 'Ver Canales de Ingesta',
    description: 'Permite visualizar el estado y configuración de canales de ingreso automático (Correo, WhatsApp, Telegram)',
    categoria: CategoriaPermiso.DOCUMENTS,
  },
  {
    name: 'MANAGE_CHANNELS',
    displayName: 'Configurar Canales de Ingesta (Todos)',
    description: 'Permite conectar, probar y administrar casillas IMAP, WhatsApp y Telegram de cualquier usuario de la compañía',
    categoria: CategoriaPermiso.DOCUMENTS,
  },
  {
    name: 'MANAGE_OWN_EMAIL',
    displayName: 'Configurar Mi Email (IMAP)',
    description: 'Permite al usuario conectar, editar y sincronizar su propia casilla de correo electrónico',
    categoria: CategoriaPermiso.DOCUMENTS,
  },
  {
    name: 'MANAGE_OWN_WHATSAPP',
    displayName: 'Configurar Mi WhatsApp (QR)',
    description: 'Permite al usuario vincular por código QR y administrar su propia sesión de WhatsApp',
    categoria: CategoriaPermiso.DOCUMENTS,
  },
  {
    name: 'MANAGE_OWN_TELEGRAM',
    displayName: 'Configurar Mi Telegram Bot',
    description: 'Permite al usuario conectar y administrar su propio Bot de Telegram (@BotFather)',
    categoria: CategoriaPermiso.DOCUMENTS,
  },
  {
    name: 'VIEW_EMAIL_INBOX',
    displayName: 'Ver Buzón de Correos Recibidos',
    description: 'Permite auditar los correos electrónicos recibidos, leer su contenido y rescatar manualmente documentos omitidos',
    categoria: CategoriaPermiso.DOCUMENTS,
  },
  {
    name: 'VIEW_WHATSAPP_INBOX',
    displayName: 'Ver Mensajes de WhatsApp Recibidos',
    description: 'Permite auditar los comprobantes, fotos y mensajes recibidos vía WhatsApp Business',
    categoria: CategoriaPermiso.DOCUMENTS,
  },
  {
    name: 'VIEW_TELEGRAM_INBOX',
    displayName: 'Ver Mensajes de Telegram Recibidos',
    description: 'Permite auditar los comprobantes, fotos y mensajes recibidos vía Telegram Bot',
    categoria: CategoriaPermiso.DOCUMENTS,
  },

  // ==========================================
  // CLIENTES
  // ==========================================
  {
    name: 'VIEW_CLIENTS',
    displayName: 'Ver Clientes',
    description: 'Permite visualizar la cartera de clientes y los comprobantes asociados por CUIL/CUIT',
    categoria: CategoriaPermiso.DOCUMENTS,
  },
  {
    name: 'CREATE_CLIENT',
    displayName: 'Crear Clientes',
    description: 'Permite registrar nuevos clientes y asociar comprobantes automáticamente por CUIL/CUIT',
    categoria: CategoriaPermiso.DOCUMENTS,
  },
  {
    name: 'UPDATE_CLIENT',
    displayName: 'Editar Clientes',
    description: 'Permite editar datos fiscales y sincronizar documentos asociados a cada cliente',
    categoria: CategoriaPermiso.DOCUMENTS,
  },
  {
    name: 'DELETE_CLIENT',
    displayName: 'Eliminar Clientes',
    description: 'Permite eliminar clientes registrados de la compañía',
    categoria: CategoriaPermiso.DOCUMENTS,
  },

  // ==========================================
  // AUDITORÍA
  // ==========================================
  {
    name: 'VIEW_AUDITS',
    displayName: 'Ver Auditoría',
    description: 'Permite auditar el historial de operaciones de la compañía',
    categoria: CategoriaPermiso.AUDIT,
  },
];
