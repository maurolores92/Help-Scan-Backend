import {
  AutoIncrement,
  BelongsTo,
  Column,
  DataType,
  ForeignKey,
  Model,
  PrimaryKey,
  Table,
} from 'sequelize-typescript';
import { Company } from '../companies/company.model';
import type {
  ConciliationCircuitScope,
  ConciliationRequirement,
} from './conciliation-requirement.types';

/**
 * Definición de "Conciliación Completa" configurable por compañía
 * (ej. "Conciliación de Compra", "Conciliación de Logística").
 */
@Table({
  tableName: 'conciliation_templates',
  timestamps: true,
  underscored: true,
})
export class ConciliationTemplate extends Model {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  declare id: number;

  @ForeignKey(() => Company)
  @Column({ type: DataType.INTEGER, allowNull: false, field: 'company_id' })
  declare companyId: number;

  @BelongsTo(() => Company, { foreignKey: 'companyId', constraints: false })
  declare company: Company;

  @Column({ type: DataType.STRING(120), allowNull: false })
  declare name: string;

  @Column({ type: DataType.STRING(500), allowNull: true })
  declare description: string | null;

  @Column({ type: DataType.JSONB, allowNull: false, defaultValue: [] })
  declare requirements: ConciliationRequirement[];

  /** Módulo: Compras (Proveedores) o Ventas (Clientes; sus legajos pasan por "Por Aprobar"). */
  @Column({
    type: DataType.STRING(20),
    allowNull: false,
    defaultValue: 'purchases',
    field: 'circuit_scope',
  })
  declare circuitScope: ConciliationCircuitScope;

  @Column({
    type: DataType.BOOLEAN,
    allowNull: false,
    defaultValue: true,
    field: 'is_active',
  })
  declare isActive: boolean;

  /** Plantilla precargada de la compañía: se puede editar pero no eliminar. */
  @Column({
    type: DataType.BOOLEAN,
    allowNull: false,
    defaultValue: false,
    field: 'is_default',
  })
  declare isDefault: boolean;

  @Column({
    type: DataType.INTEGER,
    allowNull: true,
    field: 'created_by_user_id',
  })
  declare createdByUserId: number | null;

  @Column({
    type: DataType.INTEGER,
    allowNull: true,
    field: 'updated_by_user_id',
  })
  declare updatedByUserId: number | null;
}
