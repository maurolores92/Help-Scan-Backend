import {
  AutoIncrement,
  Column,
  DataType,
  Model,
  PrimaryKey,
  Table,
  ForeignKey,
  BelongsTo,
} from 'sequelize-typescript';
import { Users } from '../users/users.model';
import { Company } from '../companies/company.model';

export enum AuditAction {
  CREATE = 'CREATE',
  UPDATE = 'UPDATE',
  DELETE = 'DELETE',
  LOGIN = 'LOGIN',
  LOGOUT = 'LOGOUT',
  READ = 'READ',
  STATUS_CHANGE = 'STATUS_CHANGE',
  UPLOAD = 'UPLOAD',
  DOWNLOAD = 'DOWNLOAD',
  PROCESS_DOCUMENT = 'PROCESS_DOCUMENT',
  AI_QUERY = 'AI_QUERY',
  VALIDATE = 'VALIDATE',
  REJECT = 'REJECT',
  LINK = 'LINK',
  UNLINK = 'UNLINK',
}

/** Origen del evento: una persona, el motor de IA de HelpScan o un proceso automático del sistema. */
export enum AuditActorType {
  USER = 'USER',
  AI = 'AI',
  SYSTEM = 'SYSTEM',
}

/** Nombre con el que se registran en auditoría las acciones ejecutadas por la IA. */
export const AI_ACTOR_NAME = 'Helpscan AI';

export const AuditActionLabel: Record<AuditAction, string> = {
  [AuditAction.CREATE]: 'Crear',
  [AuditAction.UPDATE]: 'Actualizar',
  [AuditAction.DELETE]: 'Eliminar',
  [AuditAction.LOGIN]: 'Iniciar sesión',
  [AuditAction.LOGOUT]: 'Cerrar sesión',
  [AuditAction.READ]: 'Consultar',
  [AuditAction.STATUS_CHANGE]: 'Cambio de estado',
  [AuditAction.UPLOAD]: 'Subir archivo',
  [AuditAction.DOWNLOAD]: 'Descargar archivo',
  [AuditAction.PROCESS_DOCUMENT]: 'Procesar documento con IA',
  [AuditAction.AI_QUERY]: 'Consulta inteligente',
  [AuditAction.VALIDATE]: 'Validar documento',
  [AuditAction.REJECT]: 'Rechazar documento',
  [AuditAction.LINK]: 'Asociar documentos',
  [AuditAction.UNLINK]: 'Desasociar documentos',
};

export const EntityLabel: Record<string, string> = {
  User: 'usuario',
  Role: 'rol',
  Company: 'compañía',
  Plan: 'plan de suscripción',
  Permission: 'permiso',
  Notification: 'notificación',
  NotificationPreference: 'preferencia de notificación',
  Document: 'documento',
  Client: 'cliente',
  DocumentLink: 'vínculo entre documentos',
  ConciliationTemplate: 'tipo de conciliación',
  FtpDevice: 'equipo HP / acceso FTP',
  CompanyEmailChannel: 'canal de correo electrónico (IMAP)',
  EmailMessage: 'correo electrónico recibido',
  DemoRequest: 'solicitud de demostración',
  AuditLog: 'registro de auditoría',
  SecurityIpIntelligence: 'inteligencia de IP y bloqueo',
};

export function buildAuditDescription(
  action: AuditAction,
  entity: string,
  customDescription?: string,
): string {
  if (customDescription) return customDescription;

  const entityLabel = EntityLabel[entity] ?? entity.toLowerCase();

  switch (action) {
    case AuditAction.CREATE:
      return `Se ha creado un ${entityLabel}`;
    case AuditAction.UPDATE:
      return `Se ha actualizado un ${entityLabel}`;
    case AuditAction.DELETE:
      return `Se ha eliminado un ${entityLabel}`;
    case AuditAction.LOGIN:
      return `Inicio de sesión`;
    case AuditAction.LOGOUT:
      return `Cierre de sesión`;
    case AuditAction.READ:
      return `Se ha consultado un ${entityLabel}`;
    case AuditAction.STATUS_CHANGE:
      return `Cambio de estado de ${entityLabel}`;
    case AuditAction.UPLOAD:
      return `Se ha subido un nuevo ${entityLabel}`;
    case AuditAction.DOWNLOAD:
      return `Se ha descargado un ${entityLabel}`;
    case AuditAction.PROCESS_DOCUMENT:
      return `Procesamiento inteligente de ${entityLabel}`;
    case AuditAction.AI_QUERY:
      return `Consulta IA realizada`;
    case AuditAction.VALIDATE:
      return `Se ha validado un ${entityLabel}`;
    case AuditAction.REJECT:
      return `Se ha rechazado un ${entityLabel}`;
    case AuditAction.LINK:
      return `Se han asociado documentos`;
    case AuditAction.UNLINK:
      return `Se ha quitado una asociación entre documentos`;
    default:
      return `Acción sobre ${entityLabel}`;
  }
}

@Table({
  timestamps: true,
  updatedAt: false,
  tableName: 'audits',
  underscored: true,
})
export class AuditLog extends Model {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  declare id: number;

  @Column(DataType.STRING)
  declare entity: string;

  @Column(DataType.STRING)
  declare entityId: string;

  @Column({ type: DataType.STRING(30), allowNull: false })
  declare action: AuditAction;

  @Column({ type: DataType.STRING(50), allowNull: true })
  declare actionLabel: string;

  @Column({ type: DataType.STRING(500), allowNull: true })
  declare description: string;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare payload: any;

  @Column({ type: DataType.STRING, allowNull: true })
  declare ipAddress: string;

  @Column({ type: DataType.STRING, allowNull: true })
  declare userName: string;

  @Column({
    type: DataType.STRING(20),
    allowNull: false,
    defaultValue: AuditActorType.USER,
    field: 'actor_type',
  })
  declare actorType: AuditActorType;

  @ForeignKey(() => Company)
  @Column({ type: DataType.INTEGER, allowNull: true, field: 'company_id' })
  declare companyId: number | null;

  @BelongsTo(() => Company, { foreignKey: 'companyId', constraints: false })
  declare company: Company | null;

  @ForeignKey(() => Users)
  @Column({ type: DataType.INTEGER, allowNull: true, field: 'user_id' })
  declare userId: number;

  @BelongsTo(() => Users, { onDelete: 'NO ACTION', onUpdate: 'NO ACTION' })
  declare user: Users;
}
