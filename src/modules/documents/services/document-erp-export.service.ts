import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Company } from '../../companies/company.model';
import { CompanyErpSystemLabel } from '../../companies/company-erp-system.enum';
import { AuditService } from '../../audit/audit.service';
import { AuditAction } from '../../audit/audit.model';
import { DocumentsService } from '../documents.service';
import {
  ErpExportIneligibilityMessage,
  getErpExportIneligibilityReason,
} from '../helpers/document-erp-export.helper';

export interface ErpExportResult {
  message: string;
  documentId: number;
  erpSystem: string;
  erpExportedAt: Date;
  erpExportedByUserId: number;
  demoMode: true;
}

/**
 * @service DocumentErpExportService
 * Precarga (modo demo) de comprobantes recibidos y validados en el ERP configurado por la compañía.
 * Hoy no se conecta con el ERP: registra el envío en el documento y en la auditoría.
 */
@Injectable()
export class DocumentErpExportService {
  constructor(
    @InjectModel(Company) private readonly companyModel: typeof Company,
    private readonly documentsService: DocumentsService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Marca el comprobante como precargado en el ERP de la compañía.
   * @throws NotFoundException si el documento o la compañía no existen / no pertenecen al tenant.
   * @throws BadRequestException si la compañía no tiene ERP o el comprobante no es elegible.
   * @throws ConflictException si el comprobante ya fue precargado.
   */
  async exportToErp(
    documentId: number,
    companyId: number,
    userId: number,
  ): Promise<ErpExportResult> {
    const company = await this.companyModel.findByPk(companyId, {
      attributes: ['id', 'erpSystem'],
    });
    if (!company) {
      throw new NotFoundException(`Compañía #${companyId} no encontrada`);
    }
    if (!company.erpSystem) {
      throw new BadRequestException(
        'La empresa no tiene un sistema ERP configurado. Configuralo en Datos de la Empresa.',
      );
    }

    const doc = await this.documentsService.findById(documentId, companyId);
    const reason = getErpExportIneligibilityReason(doc);
    if (reason === 'ALREADY_EXPORTED') {
      throw new ConflictException(ErpExportIneligibilityMessage[reason]);
    }
    if (reason) {
      throw new BadRequestException(ErpExportIneligibilityMessage[reason]);
    }

    const erpExportedAt = new Date();
    await doc.update({
      erpExportedAt,
      erpExportedSystem: company.erpSystem,
      erpExportedByUserId: userId,
    });

    const erpLabel =
      CompanyErpSystemLabel[company.erpSystem] ?? company.erpSystem;
    await this.auditService.log({
      action: AuditAction.STATUS_CHANGE,
      entity: 'Document',
      entityId: doc.id,
      companyId: doc.companyId,
      userId,
      payload: { erpSystem: company.erpSystem, erpExportedAt, demoMode: true },
      description: `Precargó el comprobante '${doc.originalName}' en ${erpLabel} (modo demo)`,
    });

    return {
      message: `Comprobante precargado en ${erpLabel}`,
      documentId: doc.id,
      erpSystem: company.erpSystem,
      erpExportedAt,
      erpExportedByUserId: userId,
      demoMode: true,
    };
  }
}
