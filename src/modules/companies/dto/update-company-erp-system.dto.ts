import { IsEnum, IsOptional } from 'class-validator';
import { CompanyErpSystem } from '../company-erp-system.enum';

/**
 * Sistema ERP que utiliza la compañía. `null` (u omitido) desvincula el ERP.
 */
export class UpdateCompanyErpSystemDto {
  @IsOptional()
  @IsEnum(CompanyErpSystem, {
    message: `El sistema ERP debe ser uno de: ${Object.values(CompanyErpSystem).join(', ')}`,
  })
  erpSystem?: CompanyErpSystem | null;
}
