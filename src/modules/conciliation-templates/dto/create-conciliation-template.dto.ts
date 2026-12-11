import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { ConciliationRequirementDto } from './conciliation-requirement.dto';
import { CONCILIATION_CIRCUIT_SCOPES } from '../conciliation-requirement.types';
import type { ConciliationCircuitScope } from '../conciliation-requirement.types';

export class CreateConciliationTemplateDto {
  @IsString()
  @IsNotEmpty({ message: 'El nombre de la conciliación es obligatorio' })
  @MaxLength(120)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @IsIn(CONCILIATION_CIRCUIT_SCOPES, {
    message: 'Elegí si la conciliación es de Compras o de Ventas',
  })
  circuitScope: ConciliationCircuitScope;

  @IsArray()
  @ArrayMinSize(1, {
    message: 'La conciliación necesita al menos un requisito',
  })
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => ConciliationRequirementDto)
  requirements: ConciliationRequirementDto[];

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
