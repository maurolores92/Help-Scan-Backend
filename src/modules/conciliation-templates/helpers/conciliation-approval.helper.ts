/** Estado que deja un documento cuando lo valida una persona. */
export const HUMAN_APPROVED_DOCUMENT_STATUS = 'VALIDATED';

/**
 * Un legajo completo de una conciliación de Ventas queda "Por Aprobar" mientras alguno de sus
 * documentos no haya sido validado por una persona. Las de Compras no requieren aprobación.
 */
export const isGroupPendingApproval = (
  group: { allDocumentIds: number[] },
  requiresApproval: boolean,
  statusById: Map<number, string | null>,
): boolean => {
  if (!requiresApproval) return false;
  return group.allDocumentIds.some(
    (id) => statusById.get(id) !== HUMAN_APPROVED_DOCUMENT_STATUS,
  );
};
