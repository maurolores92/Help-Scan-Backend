---
name: nestjs-module-with-cross-concerns
description: >-
  Guía paso a paso para crear un módulo NestJS completo en este proyecto,
  incluyendo obligatoriamente: auditoría (AuditService), permisos (Permission seeds),
  y notificaciones (NotificationsService via WebSocket). Usar cuando el usuario
  pide crear un módulo nuevo, una feature nueva, o una entidad con CRUD en el backend.
  También cubre el frontend completo: tipos TypeScript, Redux slice, views MUI, página Next.js y navegación.
---

# Skill: Crear Módulo NestJS con Audit + Permisos + Notificaciones

Este skill guía la creación completa de un módulo NestJS siguiendo los estándares
del proyecto HC-SCAN, incluyendo los tres cross-cutting concerns obligatorios.

> **Antes de empezar**: Leer la rule `module-standards.md` en `.claude/rules/` para
> el checklist de validación final.

---

## Paso 0 — Analizar el módulo a crear

Antes de escribir código, definir:
1. **Nombre de la entidad** (PascalCase): ej. `Product`
2. **Nombre del módulo** (kebab-case): ej. `products`
3. **Campos del modelo** Sequelize
4. **Qué acciones generan notificación** (usar tabla en `module-standards.md`)
5. **Qué permisos necesita** (listar: `CREATE_X`, `READ_X`, `UPDATE_X`, `DELETE_X`)

---

## Paso 1 — Crear el Modelo Sequelize

Archivo: `backend/src/modules/<nombre>/<nombre>.model.ts`

```typescript
import { AutoIncrement, Column, DataType, Model, PrimaryKey, Table } from 'sequelize-typescript';

@Table({ timestamps: true })
export class MyEntity extends Model {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  declare id: number;

  @Column({ type: DataType.STRING, allowNull: false })
  declare name: string;

  // ... más campos
}
```

**Después de crear el modelo**: Agregar el entity label en `audit.model.ts`:
```typescript
export const EntityLabel: Record<string, string> = {
  // ... existentes
  MyEntity: 'mi entidad',  // ← agregar aquí en español
};
```

---

## Paso 2 — Crear los DTOs

Archivo: `backend/src/modules/<nombre>/dto/create-<nombre>.dto.ts`
```typescript
import { IsString, IsNotEmpty } from 'class-validator';

export class CreateMyEntityDto {
  @IsString()
  @IsNotEmpty()
  name: string;
}
```

Archivo: `backend/src/modules/<nombre>/dto/update-<nombre>.dto.ts`
```typescript
import { PartialType } from '@nestjs/mapped-types';
import { CreateMyEntityDto } from './create-myentity.dto';

export class UpdateMyEntityDto extends PartialType(CreateMyEntityDto) {}
```

---

## Paso 3 — Crear el Service con Audit + Notificaciones

Archivo: `backend/src/modules/<nombre>/<nombre>.service.ts`

```typescript
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Sequelize } from 'sequelize-typescript';
import { MyEntity } from './<nombre>.model';
import { AuditService } from '../audit/audit.service';
import { AuditAction } from '../audit/audit.model';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateMyEntityDto } from './dto/create-myentity.dto';
import { UpdateMyEntityDto } from './dto/update-myentity.dto';

@Injectable()
export class MyEntityService {
  constructor(
    @InjectModel(MyEntity) private readonly myEntityModel: typeof MyEntity,
    private readonly sequelize: Sequelize,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async create(dto: CreateMyEntityDto, actorUserId: number): Promise<MyEntity> {
    const transaction = await this.sequelize.transaction();
    try {
      const entity = await this.myEntityModel.create({ ...dto }, { transaction });
      await transaction.commit();

      // AUDIT
      await this.auditService.log({
        action: AuditAction.CREATE,
        entity: 'MyEntity',
        entityId: entity.id,
        userId: actorUserId,
        payload: entity.toJSON(),
      });

      // NOTIFICATION (evaluar si aplica según module-standards.md)
      await this.notificationsService.notifyUser(actorUserId, {
        type: 'system.myentity_created',
        title: 'Nueva MyEntity creada',
        body: `Se creó: ${entity.name}`,
        data: { entityId: entity.id },
      });

      return entity;
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  async findAll(): Promise<MyEntity[]> {
    return this.myEntityModel.findAll();
  }

  async findOne(id: number): Promise<MyEntity> {
    const entity = await this.myEntityModel.findByPk(id);
    if (!entity) throw new NotFoundException(`MyEntity #${id} no encontrada`);
    return entity;
  }

  async update(id: number, dto: UpdateMyEntityDto, actorUserId: number): Promise<MyEntity> {
    const entity = await this.findOne(id);
    const transaction = await this.sequelize.transaction();
    try {
      await entity.update(dto, { transaction });
      await transaction.commit();

      // AUDIT
      await this.auditService.log({
        action: AuditAction.UPDATE,
        entity: 'MyEntity',
        entityId: id,
        userId: actorUserId,
        payload: dto,
      });

      return entity;
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  async remove(id: number, actorUserId: number): Promise<void> {
    const entity = await this.findOne(id);
    const transaction = await this.sequelize.transaction();
    try {
      await entity.destroy({ transaction });
      await transaction.commit();

      // AUDIT
      await this.auditService.log({
        action: AuditAction.DELETE,
        entity: 'MyEntity',
        entityId: id,
        userId: actorUserId,
      });
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }
}
```

---

## Paso 4 — Crear el Controller

Archivo: `backend/src/modules/<nombre>/<nombre>.controller.ts`

```typescript
import { Controller, Get, Post, Body, Patch, Param, Delete, UseGuards, Request } from '@nestjs/common';
import { MyEntityService } from './<nombre>.service';
import { CreateMyEntityDto } from './dto/create-myentity.dto';
import { UpdateMyEntityDto } from './dto/update-myentity.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@UseGuards(JwtAuthGuard)
@Controller('myentities')
export class MyEntityController {
  constructor(private readonly myEntityService: MyEntityService) {}

  @Post()
  create(@Body() dto: CreateMyEntityDto, @Request() req: any) {
    return this.myEntityService.create(dto, req.user.id);
  }

  @Get()
  findAll() {
    return this.myEntityService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.myEntityService.findOne(+id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateMyEntityDto, @Request() req: any) {
    return this.myEntityService.update(+id, dto, req.user.id);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Request() req: any) {
    return this.myEntityService.remove(+id, req.user.id);
  }
}
```

---

## Paso 5 — Crear el Módulo NestJS

Archivo: `backend/src/modules/<nombre>/<nombre>.module.ts`

```typescript
import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { MyEntity } from './<nombre>.model';
import { MyEntityService } from './<nombre>.service';
import { MyEntityController } from './<nombre>.controller';
import { AuditModule } from '../audit/audit.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [
    SequelizeModule.forFeature([MyEntity]),
    AuditModule,          // SIEMPRE
    NotificationsModule,  // si el módulo genera notificaciones
  ],
  controllers: [MyEntityController],
  providers: [MyEntityService],
  exports: [SequelizeModule, MyEntityService],
})
export class MyEntityModule {}
```

---

## Paso 6 — Registrar en AppModule

Archivo: `backend/src/modules/app.module.ts`

```typescript
import { MyEntityModule } from './myentity/myentity.module';

@Module({
  imports: [
    // ... módulos existentes
    MyEntityModule,  // ← agregar aquí
  ],
})
export class AppModule {}
```

---

## Paso 7 — Crear los Permisos (Seeder o endpoint)

Los permisos deben crearse en la BD. Usar el módulo de seeders o el endpoint de permisos existente.

Convención de nombres: `ACCION_ENTIDAD` (mayúsculas, snake_case)

Para `MyEntity`, los permisos estándar son:
```
CREATE_MYENTITY   → displayName: "Crear MyEntity"
READ_MYENTITY     → displayName: "Ver MyEntity"
UPDATE_MYENTITY   → displayName: "Editar MyEntity"
DELETE_MYENTITY   → displayName: "Eliminar MyEntity"
```

Buscar el seeder existente en `backend/src/modules/seeders/` y agregar los permisos
del nuevo módulo siguiendo el mismo patrón que los permisos existentes.

---

## Paso 8 — Validación Final (Checklist Backend)

Antes de dar por completo el módulo backend, verificar:

- [ ] ✅ AuditService inyectado y llamado en CREATE, UPDATE, DELETE
- [ ] ✅ NotificationsService inyectado y llamado donde aplica
- [ ] ✅ AuditModule y NotificationsModule importados en el módulo
- [ ] ✅ EntityLabel actualizado en audit.model.ts
- [ ] ✅ Permisos creados para el módulo
- [ ] ✅ JwtAuthGuard aplicado en el controller
- [ ] ✅ Módulo registrado en AppModule

---

## Paso 9 — Tipos TypeScript (Frontend)

Archivo: `frontend/src/types/apps/<nombre>Types.ts`

Modelar la interfaz basada en los campos del modelo Sequelize (excluir password si aplica):

```typescript
export type MyEntityType = {
  id: number
  name: string
  // ... resto de campos del modelo
  createdAt?: string
  updatedAt?: string
}
```

> Ver patrón existente: [`userTypes.ts`](../../../frontend/src/types/apps/userTypes.ts)

---

## Paso 10 — Redux Slice (Frontend)

Archivo: `frontend/src/store/apps/<nombre>/index.ts`

```typescript
import { Dispatch } from 'redux'
import { createSlice, createAsyncThunk } from '@reduxjs/toolkit'
import apiConnector from 'src/services/api.service'

interface Redux {
  getState: any
  dispatch: Dispatch<any>
}

// ** Fetch all
export const fetchMyEntities = createAsyncThunk(
  'appMyEntity/fetchAll',
  async (params: any = {}) => {
    const response = await apiConnector.get<any>('/myentities', params)
    return { data: response?.data || [], total: response?.total || 0, params }
  }
)

// ** Create
export const addMyEntity = createAsyncThunk(
  'appMyEntity/add',
  async (data: any, { getState, dispatch }: Redux) => {
    const response = await apiConnector.post('/myentities', data)
    dispatch(fetchMyEntities((getState() as any).myEntity.params))
    return response
  }
)

// ** Update
export const updateMyEntity = createAsyncThunk(
  'appMyEntity/update',
  async ({ id, data }: { id: number; data: any }, { getState, dispatch }: Redux) => {
    const response = await apiConnector.put(`/myentities/${id}`, data)
    dispatch(fetchMyEntities((getState() as any).myEntity.params))
    return response
  }
)

// ** Delete
export const deleteMyEntity = createAsyncThunk(
  'appMyEntity/delete',
  async (id: number, { getState, dispatch }: Redux) => {
    const response = await apiConnector.remove(`/myentities/${id}`)
    dispatch(fetchMyEntities((getState() as any).myEntity.params))
    return response
  }
)

export const appMyEntitySlice = createSlice({
  name: 'appMyEntity',
  initialState: {
    data: [] as any[],
    total: 0,
    params: {} as any,
  },
  reducers: {},
  extraReducers: builder => {
    builder.addCase(fetchMyEntities.fulfilled, (state, action) => {
      state.data = action.payload.data
      state.total = action.payload.total
      state.params = action.payload.params
    })
  }
})

export default appMyEntitySlice.reducer
```

**Registrar en el store** — `frontend/src/store/index.ts`:
```typescript
import myEntity from 'src/store/apps/myentity'

export const store = configureStore({
  reducer: {
    // ... existentes
    myEntity,   // ← agregar aquí
  }
})
```

> Ver patrón existente: [`store/apps/user/index.ts`](../../../frontend/src/store/apps/user/index.ts)

---

## Paso 11 — ListView Component (Frontend)

Archivo: `frontend/src/views/apps/<nombre>/list/<Nombre>ListView.tsx`

Estructura base siguiendo el patrón de `UserListView.tsx`:

```typescript
import { useState, useEffect, useContext } from 'react'
import { DataGrid, GridColDef } from '@mui/x-data-grid'
import Box from '@mui/material/Box'
import Card from '@mui/material/Card'
import Grid from '@mui/material/Grid'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import { useDispatch, useSelector } from 'react-redux'
import { AbilityContext } from 'src/layouts/components/acl/Can'
import Icon from 'src/@core/components/icon'
import ConfirmDialog from 'src/@core/components/dialogs/ConfirmDialog'
import toast from 'react-hot-toast'
import { fetchMyEntities, deleteMyEntity } from 'src/store/apps/myentity'
import { RootState, AppDispatch } from 'src/store'
import { MyEntityType } from 'src/types/apps/myentityTypes'
import TableHeader from './TableHeader'
import AddMyEntityDrawer from './AddMyEntityDrawer'

const MyEntityListView = () => {
  const [addOpen, setAddOpen] = useState(false)
  const [deleteId, setDeleteId] = useState<number | null>(null)
  const [search, setSearch] = useState('')

  const dispatch = useDispatch<AppDispatch>()
  const ability = useContext(AbilityContext)
  const store = useSelector((state: RootState) => state.myEntity)

  useEffect(() => {
    dispatch(fetchMyEntities({ search }))
  }, [dispatch, search])

  const handleDelete = async () => {
    if (!deleteId) return
    try {
      await dispatch(deleteMyEntity(deleteId)).unwrap()
      toast.success('Eliminado correctamente')
    } catch {
      toast.error('Error al eliminar')
    } finally {
      setDeleteId(null)
    }
  }

  const columns: GridColDef[] = [
    { field: 'name', headerName: 'Nombre', flex: 1 },
    {
      field: 'actions',
      headerName: 'Acciones',
      width: 120,
      renderCell: ({ row }: { row: MyEntityType }) => (
        <Box sx={{ display: 'flex', gap: 1 }}>
          {ability.can('update', 'myentity') && (
            <Tooltip title='Editar'>
              <IconButton size='small' onClick={() => { /* abrir drawer con editData */ }}>
                <Icon icon='tabler:edit' />
              </IconButton>
            </Tooltip>
          )}
          {ability.can('delete', 'myentity') && (
            <Tooltip title='Eliminar'>
              <IconButton size='small' color='error' onClick={() => setDeleteId(row.id)}>
                <Icon icon='tabler:trash' />
              </IconButton>
            </Tooltip>
          )}
        </Box>
      )
    }
  ]

  return (
    <Grid container spacing={6}>
      <Grid item xs={12}>
        <Card>
          <TableHeader value={search} handleFilter={setSearch} toggle={() => setAddOpen(true)} />
          <DataGrid
            autoHeight
            rows={store.data}
            columns={columns}
            disableRowSelectionOnClick
          />
        </Card>
      </Grid>
      <AddMyEntityDrawer open={addOpen} toggle={() => setAddOpen(false)} />
      <ConfirmDialog
        open={!!deleteId}
        title='Eliminar'
        description='¿Estás seguro de que querés eliminar este registro?'
        onConfirm={handleDelete}
        onCancel={() => setDeleteId(null)}
      />
    </Grid>
  )
}

export default MyEntityListView
```

> Ver patrón existente: [`UserListView.tsx`](../../../frontend/src/views/apps/user/list/UserListView.tsx)

---

## Paso 12 — AddDrawer con react-hook-form (Frontend)

Archivo: `frontend/src/views/apps/<nombre>/list/Add<Nombre>Drawer.tsx`

```typescript
import Drawer from '@mui/material/Drawer'
import Button from '@mui/material/Button'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import { styled } from '@mui/material/styles'
import CustomTextField from 'src/@core/components/mui/text-field'
import * as yup from 'yup'
import { yupResolver } from '@hookform/resolvers/yup'
import { useForm, Controller } from 'react-hook-form'
import { useDispatch } from 'react-redux'
import { AppDispatch } from 'src/store'
import { addMyEntity, updateMyEntity } from 'src/store/apps/myentity'
import { MyEntityType } from 'src/types/apps/myentityTypes'
import Icon from 'src/@core/components/icon'
import toast from 'react-hot-toast'

interface Props {
  open: boolean
  toggle: () => void
  editData?: MyEntityType | null
}

const schema = yup.object().shape({
  name: yup.string().required('El nombre es requerido'),
})

type FormData = yup.InferType<typeof schema>

const Header = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  padding: theme.spacing(6),
  justifyContent: 'space-between',
}))

const AddMyEntityDrawer = ({ open, toggle, editData }: Props) => {
  const dispatch = useDispatch<AppDispatch>()
  const isEdit = !!editData

  const { control, handleSubmit, reset, formState: { errors } } = useForm<FormData>({
    resolver: yupResolver(schema),
    defaultValues: { name: editData?.name ?? '' },
  })

  const onSubmit = async (data: FormData) => {
    try {
      if (isEdit && editData) {
        await dispatch(updateMyEntity({ id: editData.id, data })).unwrap()
        toast.success('Actualizado correctamente')
      } else {
        await dispatch(addMyEntity(data)).unwrap()
        toast.success('Creado correctamente')
      }
      toggle()
      reset()
    } catch {
      toast.error('Ocurrió un error')
    }
  }

  return (
    <Drawer open={open} anchor='right' onClose={toggle} PaperProps={{ sx: { width: 400 } }}>
      <Header>
        <Typography variant='h6'>{isEdit ? 'Editar' : 'Nuevo'} MyEntity</Typography>
        <IconButton onClick={toggle}><Icon icon='tabler:x' /></IconButton>
      </Header>
      <Box sx={{ p: 6 }}>
        <form onSubmit={handleSubmit(onSubmit)}>
          <Controller
            name='name'
            control={control}
            render={({ field }) => (
              <CustomTextField
                {...field}
                fullWidth
                label='Nombre'
                error={!!errors.name}
                helperText={errors.name?.message}
                sx={{ mb: 4 }}
              />
            )}
          />
          <Box sx={{ display: 'flex', gap: 3, justifyContent: 'flex-end' }}>
            <Button variant='tonal' color='secondary' onClick={toggle}>Cancelar</Button>
            <Button type='submit' variant='contained'>Guardar</Button>
          </Box>
        </form>
      </Box>
    </Drawer>
  )
}

export default AddMyEntityDrawer
```

> Ver patrón existente: [`AddUserDrawer.tsx`](../../../frontend/src/views/apps/user/list/AddUserDrawer.tsx)

---

## Paso 13 — Página Next.js (Frontend)

Archivo: `frontend/src/pages/<nombre>/index.tsx`

```typescript
import MyEntityListView from 'src/views/apps/myentity/list/MyEntityListView'

const MyEntityPage = () => {
  return <MyEntityListView />
}

// ⚠️ SIEMPRE configurar ACL — subject debe coincidir con los permisos del backend
MyEntityPage.acl = {
  action: 'read',
  subject: 'myentity'
}

export default MyEntityPage
```

> Ver patrón existente: [`pages/user/index.tsx`](../../../frontend/src/pages/user/index.tsx)

---

## Paso 14 — Navegación (Frontend)

Archivo: `frontend/src/navigation/vertical/index.ts`

Agregar la entrada en el lugar correcto del menú:

```typescript
// Dentro de la sección que corresponda (Configuración, o nueva sección)
{
  icon: 'tabler:my-icon',      // ← icono de tabler-icons
  title: 'Mi Entidad',
  path: '/myentity',
  action: 'read',              // ← debe coincidir con MyEntityPage.acl.action
  subject: 'myentity'          // ← debe coincidir con MyEntityPage.acl.subject
}
```

> Ver navegación existente: [`navigation/vertical/index.ts`](../../../frontend/src/navigation/vertical/index.ts)

---

## Paso 15 — Validación Final Completa (Backend + Frontend)

### Backend
- [ ] ✅ AuditService inyectado y llamado en CREATE, UPDATE, DELETE
- [ ] ✅ NotificationsService inyectado y llamado donde aplica
- [ ] ✅ AuditModule y NotificationsModule importados en el módulo
- [ ] ✅ EntityLabel actualizado en audit.model.ts
- [ ] ✅ Permisos creados en seeder
- [ ] ✅ JwtAuthGuard aplicado en el controller
- [ ] ✅ Módulo registrado en AppModule

### Frontend
- [ ] ✅ Tipo TypeScript creado en `types/apps/`
- [ ] ✅ Redux slice creado y registrado en `store/index.ts`
- [ ] ✅ ListView con DataGrid + columnas + acciones
- [ ] ✅ AddDrawer con react-hook-form + yup + Controller MUI
- [ ] ✅ ConfirmDialog para eliminaciones
- [ ] ✅ Toast de feedback en operaciones
- [ ] ✅ Página con `.acl` configurado
- [ ] ✅ Entrada en navegación vertical

---

## Referencias de Código Existente

**Backend:**
- Patrón de audit: [`users.service.ts`](../../../backend/src/modules/users/users.service.ts)
- Patrón de módulo: [`users.module.ts`](../../../backend/src/modules/users/users.module.ts)
- Audit service API: [`audit.service.ts`](../../../backend/src/modules/audit/audit.service.ts)
- Permission model: [`permission.model.ts`](../../../backend/src/modules/permissions/permission.model.ts)

**Frontend:**
- Redux slice: [`store/apps/user/index.ts`](../../../frontend/src/store/apps/user/index.ts)
- ListView: [`UserListView.tsx`](../../../frontend/src/views/apps/user/list/UserListView.tsx)
- AddDrawer: [`AddUserDrawer.tsx`](../../../frontend/src/views/apps/user/list/AddUserDrawer.tsx)
- Página: [`pages/user/index.tsx`](../../../frontend/src/pages/user/index.tsx)
- Tipos: [`types/apps/userTypes.ts`](../../../frontend/src/types/apps/userTypes.ts)
- Navegación: [`navigation/vertical/index.ts`](../../../frontend/src/navigation/vertical/index.ts)
