import {
  IsBooleanString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class QueryClientDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsBooleanString()
  isActive?: string;

  /** Filtra la cartera por rol: clientes o proveedores. */
  @IsOptional()
  @IsIn(['customer', 'supplier'])
  role?: 'customer' | 'supplier';

  /** Filtra proveedores transportistas (sus facturas cuentan como "factura de transporte"). */
  @IsOptional()
  @IsBooleanString()
  isCarrier?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number = 20;
}
