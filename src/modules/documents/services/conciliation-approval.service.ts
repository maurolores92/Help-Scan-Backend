import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { Document, DocumentStatus } from '../document.model';
import { AuditService } from '../../audit/audit.service';
import { AuditAction } from '../../audit/audit.model';
import { ConciliationEvaluationService } from '../../conciliation-templates/services/conciliation-evaluation.service';
import { ApproveConciliationDto } from '../dto/approve-conciliation.dto';

/** Estados en los que un documento todavía no se puede aprobar (sin procesar, con error o rechazado). */
const NON_APPROVABLE_STATUSES: string[] = [
  DocumentStatus.PENDING,
  DocumentStatus.PROCESSING,
  DocumentStatus.ERROR,
  DocumentStatus.REJECTED,
];

/**
 * Aprobación humana de un legajo de Ventas completo: valida de una vez todos sus documentos
 * pendientes, y el legajo pasa de "Por Aprobar" a su conciliación.
 */
@Injectable()
export class ConciliationApprovalService {
  constructor(
    @InjectModel(Document) private readonly documentModel: typeof Document,
    private readonly sequelize: Sequelize,
    private readonly conciliationEvaluation: ConciliationEvaluationService,
    private readonly auditService: AuditService,
  ) {}

  async approve(
    companyId: number,
    userId: number,
    dto: ApproveConciliationDto,
  ) {
    const { groups, pendingApprovalKeys } =
      await this.conciliationEvaluation.evaluate(
        companyId,
        dto.conciliationTemplateId,
      );
    const group = groups.find((g) => g.circuitKey === dto.circuitKey);
    if (!group) {
      throw new NotFoundException(
        'La conciliación ya no está completa. Actualizá el listado.',
      );
    }
    if (!pendingApprovalKeys.has(group.circuitKey)) {
      throw new BadRequestException('Esta conciliación ya está aprobada.');
    }

    const pendingDocs = await this.documentModel.findAll({
      where: {
        companyId,
        id: { [Op.in]: group.allDocumentIds },
        status: { [Op.ne]: DocumentStatus.VALIDATED },
      },
      attributes: ['id', 'status', 'originalName', 'documentNumber'],
    });
    this.assertApprovable(pendingDocs);

    const approvedIds = pendingDocs.map((doc) => doc.id);
    const validatedAt = new Date();
    await this.sequelize.transaction((transaction) =>
      this.documentModel.update(
        {
          status: DocumentStatus.VALIDATED,
          validatedByUserId: userId,
          validatedAt,
        },
        { where: { companyId, id: { [Op.in]: approvedIds } }, transaction },
      ),
    );

    await Promise.all(
      pendingDocs.map((doc) =>
        this.auditService.log({
          action: AuditAction.STATUS_CHANGE,
          entity: 'Document',
          entityId: doc.id,
          companyId,
          userId,
          payload: {
            status: DocumentStatus.VALIDATED,
            previousStatus: doc.status,
            conciliationTemplateId: dto.conciliationTemplateId,
            conciliationDocumentIds: group.allDocumentIds,
          },
          description: `'${doc.originalName}' aprobado junto con su conciliación de ventas`,
        }),
      ),
    );

    return {
      message: 'Conciliación aprobada correctamente',
      approvedDocumentIds: approvedIds,
    };
  }

  private assertApprovable(docs: Document[]) {
    const blocked = docs.filter((doc) =>
      NON_APPROVABLE_STATUSES.includes(doc.status),
    );
    if (blocked.length === 0) return;
    const names = blocked
      .map((doc) => doc.documentNumber || doc.originalName)
      .join(', ');
    throw new BadRequestException(
      `No se puede aprobar: hay documentos sin procesar, con error o rechazados (${names}).`,
    );
  }
}
