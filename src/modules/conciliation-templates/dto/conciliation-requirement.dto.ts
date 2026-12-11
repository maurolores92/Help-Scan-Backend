import { Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  CONCILIATION_DOCUMENT_TYPES,
  ConciliationCounterparty,
  ConciliationDirection,
  type ConciliationDocumentType,
} from '../conciliation-requirement.types';

export class ConciliationRequirementDto {
  @IsString()
  @IsNotEmpty({ message: 'Cada requisito necesita un nombre' })
  @MaxLength(80)
  label: string;

  @IsIn(CONCILIATION_DOCUMENT_TYPES, {
    message: 'Tipo de comprobante no válido',
  })
  documentType: ConciliationDocumentType;

  @IsEnum(ConciliationDirection)
  fiscalDirection: ConciliationDirection;

  @IsEnum(ConciliationCounterparty)
  counterparty: ConciliationCounterparty;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  minCount: number;
}
