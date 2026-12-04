import { IncludeOptions } from 'sequelize';
import { Users } from '../../users/users.model';

/**
 * Includes de Sequelize para las dos relaciones Document → Users.
 * Como `Document` se asocia dos veces a `Users` (quien lo cargó y quien lo validó),
 * todo include de `Users` desde `Document` DEBE llevar alias explícito.
 */
const DOCUMENT_USER_ATTRIBUTES = ['id', 'name', 'lastName', 'username', 'email'];

/** Usuario que cargó el comprobante (`Document.user`). */
export const buildDocumentUploaderInclude = (): IncludeOptions => ({
  model: Users,
  as: 'user',
  attributes: DOCUMENT_USER_ATTRIBUTES,
  required: false,
});

/** Usuario que validó / aprobó el comprobante (`Document.validatedBy`). */
export const buildDocumentValidatorInclude = (): IncludeOptions => ({
  model: Users,
  as: 'validatedBy',
  attributes: DOCUMENT_USER_ATTRIBUTES,
  required: false,
});
