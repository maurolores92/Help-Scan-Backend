import { IsInt, IsString, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';

/** Legajo de Ventas "Por Aprobar" que una persona valida completo. */
export class ApproveConciliationDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  conciliationTemplateId: number;

  @IsString()
  @MaxLength(2000)
  circuitKey: string;
}
