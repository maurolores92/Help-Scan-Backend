# Estándar Obligatorio: Todo Módulo Nuevo Debe Incluir Audit, Permisos y Notificaciones

> Esta regla se aplica **siempre** al crear o modificar cualquier módulo en el backend o frontend de este proyecto.
> Cuando el usuario pide "crear un módulo", esto implica **backend + frontend completo**.

---

## ✅ CHECKLIST OBLIGATORIO — BACKEND

Al crear un módulo NestJS en `backend/src/modules/<nombre>/`, el agente **DEBE** verificar y completar:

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

---

## ✅ CHECKLIST OBLIGATORIO — FRONTEND

Cada módulo backend debe tener su contraparte frontend. El agente **DEBE** crear:

### 1. TIPOS TypeScript
- [ ] `frontend/src/types/apps/<nombre>Types.ts` con la interfaz principal de la entidad

### 2. SERVICIO API
- [ ] Los thunks del Redux slice usan `apiConnector` de `src/services/api.service`
- [ ] Endpoints alineados con los del backend (`/api/<nombre>`)

### 3. REDUX SLICE
- [ ] `frontend/src/store/apps/<nombre>/index.ts` con `createAsyncThunk` para cada operación CRUD
- [ ] Slice registrado en `frontend/src/store/index.ts`

### 4. VIEWS / COMPONENTS
- [ ] Estructura: `frontend/src/views/apps/<nombre>/list/` y opcionalmente `view/`
- [ ] Componentes: `<Nombre>ListView`, `Add<Nombre>Drawer`, `TableHeader`
- [ ] Usar **MUI** para todos los componentes (no HTML nativo)
- [ ] Formularios con **react-hook-form** + **yup** + `Controller` de MUI
- [ ] Confirmación de eliminación con `ConfirmDialog`
- [ ] Feedback con `toast` de `react-hot-toast`
- [ ] Verificar permisos con `AbilityContext` / `Can` antes de mostrar acciones

### 5. PÁGINA (Pages Router - En Inglés Obligatorio)
- [ ] `frontend/src/pages/<name>/index.tsx` → nombre de ruta en inglés kebab-case (`service-orders`, `clients`, `machines`, etc.). Solo importa y renderiza la view.
- [ ] `frontend/src/pages/<name>/[id].tsx` → si tiene vista de detalle.
- [ ] Queda estrictamente prohibido crear rutas o páginas con nombres en español.
- [ ] Cada página tiene `Page.acl = { action: 'read', subject: '<name>' }`

### 6. NAVEGACIÓN
- [ ] Entrada agregada en `frontend/src/navigation/vertical/index.ts`
- [ ] Usa `action` y `subject` que coinciden con los permisos del backend

---

## Estructura de Archivos Completa por Módulo

```
backend/src/modules/<nombre>/
  ├── <nombre>.model.ts
  ├── <nombre>.service.ts      ← incluye AuditService + NotificationsService
  ├── <nombre>.controller.ts   ← JwtAuthGuard en todos los endpoints
  ├── <nombre>.module.ts       ← importa AuditModule + NotificationsModule
  └── dto/
      ├── create-<nombre>.dto.ts
      └── update-<nombre>.dto.ts

frontend/src/
  ├── types/apps/<nombre>Types.ts
  ├── store/apps/<nombre>/index.ts
  ├── views/apps/<nombre>/
  │   ├── list/
  │   │   ├── <Nombre>ListView.tsx
  │   │   ├── Add<Nombre>Drawer.tsx
  │   │   └── TableHeader.tsx
  │   └── view/                 (si tiene detalle)
  │       └── <Nombre>DetailLeft.tsx
  └── pages/<nombre>/
      ├── index.tsx             ← .acl configurado
      └── [id].tsx              (si tiene detalle)
```

---

## ⚠️ El agente NUNCA debe:
- Crear un módulo backend sin su contraparte frontend (a menos que se indique explícitamente)
- Crear un módulo con operaciones de escritura sin registrar auditoría
- Crear un endpoint que modifique datos sin considerar permisos
- Omitir la validación de permisos argumentando que "ya está protegido por JWT"
- Crear acciones sobre entidades críticas sin evaluar si deben generar notificación
- Usar HTML nativo (`<button>`, `<input>`) cuando existe un componente MUI equivalente
- Mezclar lógica de negocio dentro de los componentes de vista (usar hooks o Redux)
- Crear formularios sin react-hook-form + yup
- Crear páginas, rutas, componentes, hooks o variables en español en el frontend (deben nombrarse estrictamente en inglés; solo se admite español si el campo proviene de un contrato con el backend o terminología fiscal AFIP)

---

## Skills de Referencia

- **Backend + cross-concerns**: activar skill `nestjs-module-with-cross-concerns`
- **UI / Componentes**: activar skill `interface-design` o `material-ui`
- **Formularios**: activar skill `react-hook-form`
