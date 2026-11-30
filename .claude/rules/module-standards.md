# Estándar Obligatorio (Backend): Todo Módulo Nuevo Debe Incluir Audit, Permisos y Notificaciones

> Esta regla se aplica **siempre** al crear o modificar cualquier módulo NestJS de este repositorio.
> Cuando el usuario pide "crear un módulo", implica también su contraparte en el repo `frontend` (tipos, slice, views, página y navegación); ese checklist vive en `frontend/.claude/rules/module-standards.md`.
---

## ✅ CHECKLIST OBLIGATORIO — BACKEND

Al crear un módulo NestJS en `src/modules/<nombre>/`, el agente **DEBE** verificar y completar:

### 1. AUDITORÍA (obligatorio)
- [ ] El service importa `AuditService` y `AuditAction` desde `../audit/`
- [ ] El módulo importa `AuditModule` en su array `imports`
- [ ] Cada operación CRUD registra un `auditService.log(...)`:
  - `CREATE` → loguear después del commit de transacción
  - `UPDATE` → loguear con el payload de cambios
  - `DELETE` → loguear con el entityId eliminado
- [ ] `EntityLabel` en `audit.model.ts` incluye el nuevo entity name (en español)

### 2. PERMISOS (obligatorio)
- [ ] Los permisos del módulo deben crearse en el seeder o via endpoint
- [ ] Convención de nombres de permisos: `ACCION_ENTIDAD` en mayúsculas
  - Ejemplos: `CREATE_PRODUCT`, `READ_PRODUCT`, `UPDATE_PRODUCT`, `DELETE_PRODUCT`
- [ ] El controller aplica el guard `@UseGuards(JwtAuthGuard)` en todos los endpoints privados
- [ ] Los endpoints que requieren permisos específicos usan `@RequirePermission('ACCION_ENTIDAD')`
- [ ] La pantalla de permisos del frontend debe reconocer los nuevos permisos del módulo

### 3. NOTIFICACIONES (obligatorio — cuando aplique)
- [ ] Identificar qué acciones del módulo deben disparar notificaciones (ver categorías abajo)
- [ ] Si corresponde: el service inyecta `NotificationsService` y llama `notify()` en las acciones relevantes
- [ ] El módulo importa `NotificationsModule` en su array `imports`
- [ ] Los tipos de notificación siguen la convención: `categoria.entidad_accion`
  - Ejemplos: `system.product_created`, `company.branch_assigned`

---

## Categorías de Notificaciones por Tipo de Acción

| Acción | Categoría | ¿Notificar? |
|--------|-----------|-------------|
| Crear entidad crítica (usuario, empresa, rol) | `system` | ✅ Sí |
| Actualizar datos sensibles | `system` | ✅ Sí |
| Eliminar | `system` | ✅ Sí |
| Asignaciones (rol, empresa, sucursal) | `company` | ✅ Sí |
| Login / Logout | `security` | ✅ Sí |
| Operaciones CRUD simples de datos no críticos | — | ⚠️ Evaluar |
| Consultas (READ) | — | ❌ No |

---

## Patrón de Código Canónico — Backend Service

```typescript
// Siempre inyectar ambos servicios
constructor(
  @InjectModel(MyEntity) private readonly myEntityModel: typeof MyEntity,
  private readonly auditService: AuditService,
  private readonly notificationsService: NotificationsService, // cuando aplique
) {}

async create(data: CreateMyEntityDto, actorUserId: number): Promise<MyEntity> {
  const transaction = await this.sequelize.transaction();
  try {
    const entity = await this.myEntityModel.create({ ...data }, { transaction });
    await transaction.commit();

    // 1. AUDIT (siempre)
    await this.auditService.log({
      action: AuditAction.CREATE,
      entity: 'MyEntity',
      entityId: entity.id,
      userId: actorUserId,
      payload: entity.toJSON(),
    });

    // 2. NOTIFICATION (cuando aplique)
    await this.notificationsService.notify({
      userId: actorUserId,
      type: 'system.myentity_created',
      title: 'Nueva entidad creada',
      body: `Se creó: ${entity.name}`,
    });

    return entity;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}
```

## Patrón de Módulo NestJS

```typescript
@Module({
  imports: [
    SequelizeModule.forFeature([MyEntity]),
    AuditModule,          // SIEMPRE
    NotificationsModule,  // cuando el módulo genera notificaciones
  ],
  controllers: [MyEntityController],
  providers: [MyEntityService],
  exports: [SequelizeModule, MyEntityService],
})
export class MyEntityModule {}
```

---


## Estructura de Archivos por Módulo

```
src/modules/<nombre>/
  ├── <nombre>.model.ts
  ├── <nombre>.service.ts      ← incluye AuditService + NotificationsService
  ├── <nombre>.controller.ts   ← JwtAuthGuard en todos los endpoints
  ├── <nombre>.module.ts       ← importa AuditModule + NotificationsModule
  └── dto/
      ├── create-<nombre>.dto.ts
      └── update-<nombre>.dto.ts
```

---

## ⚠️ El agente NUNCA debe:
- Crear un módulo con operaciones de escritura sin registrar auditoría
- Crear un endpoint que modifique datos sin considerar permisos
- Omitir la validación de permisos argumentando que "ya está protegido por JWT"
- Crear acciones sobre entidades críticas sin evaluar si deben generar notificación
- Crear clases, métodos, DTOs o variables en español (solo se admite español en mensajes al usuario, campos de contrato existentes o terminología fiscal AFIP)

---

## Skills de Referencia

- **Módulo con cross-concerns**: activar skill `nestjs-module-with-cross-concerns`
- **Arquitectura / limpieza**: activar skill `backend-clean-architecture`
- **Tests**: activar skill `testing-expert`
