import {
  IsInt,
  IsIP,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

/** Bloqueo de IP solicitado por HelpCopies Monitor (mismo contrato que el ERP). */
export class BlockIpBridgeDto {
  @IsIP()
  ipAddress: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  blockedBy?: string;

  /** Sin valor = bloqueo permanente. Máximo 90 días. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(24 * 90)
  durationHours?: number;
}
