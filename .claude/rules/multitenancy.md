---
paths:
  - "backend/**"
---

# Reglas Obligatorias de Arquitectura Multitenancy (HC-SCAN)

> Estas reglas aseguran el aislamiento estricto de datos entre compañías en **HC-SCAN (Helpcopies Scan)**.

---

## 1. Principio Fundamental: Aislamiento por `company_id`
1. **Entidades con Tenant**: Toda tabla o modelo que pertenezca al ámbito de un cliente (`users`, `roles`, `audits`, `notifications`, `documents`, etc.) DEBE incluir la columna `company_id` con clave foránea hacia la tabla `companies`.
2. **Superadministrador de Plataforma**:
   - Solo los usuarios con `isAdmin = true` y rol de plataforma (`superadmin`) pueden operar sin restricción de tenant o con `companyId = null`.
   - Para todos los demás usuarios (`company_admin`, `user`), el `companyId` es obligatorio e inmutable tras la creación.

---

## 2. Filtrado Estricto en Consultas (Sequelize)
- **Prohibido consultar sin Tenant**: Salvo que el usuario autenticado sea `superadmin`, toda consulta `SELECT`, `UPDATE` o `DELETE` **DEBE** incluir `{ where: { companyId: currentUser.companyId } }`.
- **Validación de Pertenencia**: Antes de actualizar o eliminar una entidad por ID (`findByPk`), se debe validar que el registro pertenezca a la misma compañía del usuario autenticado:
  ```typescript
  const record = await this.model.findOne({
    where: {
      id,
      ...(!user.isAdmin ? { companyId: user.companyId } : {}),
    },
  });
  if (!record) {
    throw new NotFoundException('Registro no encontrado o no autorizado');
  }
  ```

---

## 3. Propagación de Contexto Tenant
- **JWT Payload**: El token JWT emitido tras el inicio de sesión debe incluir `companyId`.
- **Auditoría con Tenant**: Todo log registrado mediante `AuditService.log(...)` debe asociarse al `companyId` del usuario que originó la acción.
- **Notificaciones con Tenant**: Las notificaciones in-app y eventos WebSocket deben emitirse en el canal o sala de la compañía (`company_<companyId>`) para evitar fugas de información.

---

## 4. Subida y Almacenamiento de Archivos
- Los archivos almacenados físicamente (PDFs, imágenes de perfil, etc.) deben aislarse en el sistema de archivos por directorio de compañía:
  `uploads/companies/<company_id>/...`

