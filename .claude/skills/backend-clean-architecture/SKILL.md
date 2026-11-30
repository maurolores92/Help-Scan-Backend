---
name: backend-clean-architecture
description: "Especialista en auditoría, limpieza, modularización y documentación de código NestJS para el backend de HC-SCAN. Úsalo para auditar archivos extensos, extraer enums/dto/helpers, dividir servicios monolíticos y documentar controladores y servicios con JSDoc claro."
category: architecture
---

# Backend Clean Architecture & Code Quality Skill

Esta skill define el estándar de arquitectura limpia, ordenamiento modular y documentación para el backend en **NestJS + Sequelize** de HC-SCAN.

---

## 1. Objetivos de la Skill

1. **Evitar Archivos Monolíticos:** Detectar y descomponer controladores y servicios sobredimensionados.
2. **Separación Estricta de Responsabilidades (SoC):** Cada concepto de negocio debe residir en su propia capa (Enums, DTOs, Helpers, Sub-servicios).
3. **Documentación Clara (JSDoc):** Todo controlador y servicio debe tener anotaciones concisas que expliquen:
   - Propósito del método o endpoint.
   - Parámetros y tipo de respuesta.
   - Permisos o roles requeridos.
   - Entidades o tablas afectadas.
   - Excepciones esperadas (`NotFoundException`, `BadRequestException`, etc.).
4. **Refactorización Segura:** Todo cambio arquitectónico debe mantener intactos los contratos de API y validar compilación exitosa (`npm run build`).

---

## 2. Límites y Reglas de Tamaño de Archivos

| Tipo de Archivo | Límite Recomendado | Acción al Superar el Límite |
| :--- | :--- | :--- |
| **Controlador (`*.controller.ts`)** | **~200 líneas** | Extraer lógica de validación a DTOs / Guards / Interceptores. Si tiene demasiadas rutas dispares, dividir en controladores temáticos (ej. `ordenes-comentarios.controller.ts`). |
| **Servicio (`*.service.ts`)** | **~250 - 300 líneas** | Dividir en sub-servicios especializados bajo una carpeta `services/` (ej. `ordenes-history.service.ts`, `ordenes-notifications.service.ts`, `ordenes-calculator.service.ts`) orquestados por el servicio principal. |
| **Modelos (`*.model.ts`)** | **~150 líneas** | Mantener solo atributos y asociaciones. Métodos estáticos de cálculo o queries complejas moverlos al servicio o a un `repository`/`helper`. |
| **DTOs (`dto/*.dto.ts`)** | **1 DTO por archivo** o agrupados por operación (`create-*.dto.ts`, `update-*.dto.ts`). No concentrar 15 DTOs en un solo archivo de 400 líneas. |
| **Helpers / Utils** | **Funciones puras** | Sin dependencias de inyección de NestJS; funciones matemáticas, formateadores de fecha, builders de queries o mappers. |

---

## 3. Estructura Estándar de un Módulo NestJS

Cuando un módulo crece más allá de un CRUD básico de 1 tabla, debe organizarse siguiendo este patrón:

```text
src/modules/<nombre-modulo>/
├── dto/
│   ├── create-<entidad>.dto.ts
│   ├── update-<entidad>.dto.ts
│   ├── filter-<entidad>.dto.ts
│   └── index.ts
├── enums/
│   ├── <entidad>-status.enum.ts
│   ├── <entidad>-type.enum.ts
│   └── index.ts
├── interfaces/ o types/
│   ├── <entidad>-payload.interface.ts
│   └── index.ts
├── helpers/
│   ├── <entidad>-calculator.helper.ts
│   ├── <entidad>-mapper.helper.ts
│   └── index.ts
├── services/               (Solo si el servicio supera 250 líneas)
│   ├── <entidad>-audit.service.ts
│   └── <entidad>-status.service.ts
├── models/
│   └── <entidad>.model.ts
├── <nombre-modulo>.controller.ts
├── <nombre-modulo>.service.ts
└── <nombre-modulo>.module.ts
```

---

## 4. Estándar de Documentación JSDoc

### En Controladores:
```typescript
/**
 * @controller ServiceOrdersController
 * Gestiona el ciclo de vida, asignaciones y cambios de estado de órdenes de servicio técnico.
 */

/**
 * Aprueba la devolución de stock realizada por un técnico hacia el depósito central.
 *
 * @param {string} id - ID del registro de devolución (TechnicianStockHistory)
 * @param {ApproveStockReturnDto} dto - Datos de aprobación (ubicación física de guardado, observaciones)
 * @param {User} user - Usuario autenticado que ejecuta la aprobación (Jefe de depósito o Admin)
 * @returns {Promise<TechnicianStockHistory>} Registro actualizado con estado APROBADO
 * 
 * @throws {NotFoundException} Si la solicitud de devolución no existe
 * @throws {BadRequestException} Si el estado actual no es PENDIENTE
 * @permissions ['STOCK_DISPATCH_APPROVE', 'ADMIN']
 * @affects Tables: TechnicianStock, TechnicianStockHistory, StockMovements
 */
@Post(':id/approve-return')
async approveReturn(...) { ... }
```

### En Servicios:
```typescript
/**
 * Realiza el cálculo de diferencia de stock y genera los movimientos de auditoría.
 *
 * @param {number} productId - Identificador del repuesto/producto
 * @param {number} warehouseId - Depósito donde se ajusta el stock
 * @param {number} adjustedQuantity - Cantidad física real recontada
 * @param {Transaction} [transaction] - Transacción Sequelize activa para atomicidad
 * @returns {Promise<StockMovement>} Movimiento de ajuste registrado
 */
async adjustProductStock(...) { ... }
```

---

## 5. Metodología de Auditoría Paso a Paso

Cuando el usuario pida auditar el backend o un módulo específico:

### Paso 1: Diagnóstico (Solo Lectura)
1. Contar líneas de código de cada archivo en `backend/src/modules/` (o del módulo indicado).
2. Identificar:
   - Archivos que superen los umbrales (>200 líneas en controladores, >300 en servicios).
   - Enums o tipos definidos inline dentro de los controladores o servicios.
   - Lógica de cálculo o formateo que debería estar en un `helper`.
   - Falta de comentarios JSDoc explicativos en métodos públicos.
3. Presentar un **Reporte de Diagnóstico** al usuario listando los hallazgos y el plan propuesto.

### Paso 2: Propuesta y Aprobación
Presentar las carpetas y archivos a crear/desacoplar antes de modificar código masivamente.

### Paso 3: Refactorización Segura
1. Crear primero los subarchivos (`enums/`, `dto/`, `helpers/`).
2. Actualizar las importaciones en el servicio o controlador.
3. Desacoplar la lógica paso a paso.
4. Agregar la documentación JSDoc en cada método.

### Paso 4: Verificación Obligatoria
1. Ejecutar compilación del backend en la terminal:
   ```powershell
   npm run build
   ```
2. Comprobar que no haya errores de TypeScript, referencias rotas ni dependencias circulares.
3. Confirmar que las rutas y firmas de los endpoints se mantuvieron 100% compatibles.
