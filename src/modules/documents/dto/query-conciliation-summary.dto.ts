import { IsIn, IsOptional } from 'class-validator';

export class QueryConciliationSummaryDto {
  /** Solo las conciliaciones de este módulo (Compras o Ventas). */
  @IsOptional()
  @IsIn(['purchases', 'sales'])
  circuitScope?: 'purchases' | 'sales';
}
