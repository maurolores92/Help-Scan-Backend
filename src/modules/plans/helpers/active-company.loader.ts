import { BadRequestException } from '@nestjs/common';
import { Transaction } from 'sequelize';
import { Company, CompanyStatus } from '../../companies/company.model';
import { Plan } from '../plan.model';

/**
 * Carga la compañía con su plan y exige que esté activa (no inactiva ni suspendida).
 */
export const loadActiveCompanyWithPlan = async (
  companyModel: typeof Company,
  companyId: number,
  transaction?: Transaction,
): Promise<Company> => {
  const company = await companyModel.findByPk(companyId, {
    include: [{ model: Plan, as: 'plan' }],
    transaction,
  });
  if (!company) {
    throw new BadRequestException('La compañía especificada no existe');
  }
  if (company.status === CompanyStatus.INACTIVE || company.status === CompanyStatus.SUSPENDED) {
    throw new BadRequestException('La compañía se encuentra inactiva o suspendida');
  }
  return company;
};
