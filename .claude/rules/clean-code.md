# Reglas de Clean Code, Modularización y Arquitectura Base

> Estas reglas son obligatorias y se aplican a **TODO** el código escrito o modificado en este proyecto (tanto en Backend NestJS como en Frontend React/Next.js).

---

## 1. Límites Estrictos de Tamaño de Archivos

| Tipo de Archivo | Límite Máximo | Acción al Superar el Límite |
| :--- | :--- | :--- |
| **Backend Service (`*.service.ts`)** | **250 - 300 líneas** | **PROHIBIDO crear archivos monolíticos.** Dividir en sub-servicios temáticos bajo `services/` (ej: `service-order-route.service.ts`, `service-order-workflow.service.ts`, `service-order-audit.service.ts`). |
| **Backend Controller (`*.controller.ts`)** | **~200 líneas** | Extraer lógica a DTOs / Guards / Pipes. Si tiene demasiadas rutas dispares, dividir en controladores temáticos. |
| **Frontend Componente (`*.tsx`)** | **150 - 200 líneas** | Extraer partes visuales a subcomponentes en `components/`. Extraer lógica, estados y llamadas a hooks dedicados en `hooks/use*.ts`. |
| **Páginas de Next.js (`src/pages/*.tsx`)** | **30 - 50 líneas** | Deben ser *Thin Wrappers* que solo configuran ACL y renderizan la vista desde `src/views/`. |
| **Custom Hooks (`use*.ts`)** | **150 líneas** | Descomponer en hooks especializados por responsabilidad (ej: `useTechnicianDashboardData`, `useTechnicianWorkflow`). |
| **DTOs (`*.dto.ts`)** | **1 DTO por archivo** | O agrupados por operación (`create-*.dto.ts`, `reorder-route.dto.ts`). No concentrar decenas de DTOs en un solo archivo. |

---

## 2. 🏕️ REGLA DEL BOY SCOUT (Refactorización Oportunista de Archivos Extensos)

> *"Si tocas un archivo largo, tu trabajo incluye dejarlo más corto y modular de lo que estaba."*

Cuando debas implementar una nueva funcionalidad o resolver un bug en un archivo que **YA supera los límites** (por ejemplo, un `service-orders.service.ts` de 800 líneas o un componente frontend de 400 líneas):
1. **QUEDA TERMINANTEMENTE PROHIBIDO seguir agregando métodos directamente en el archivo monolítico.**
2. **Estrategia de Extracción Inmediata:**
   - La nueva funcionalidad **DEBE** nacer en un sub-servicio o helper modular (ej: `src/modules/service-orders/services/service-orders-route.service.ts`).
   - El servicio principal solo actúa como orquestador o delega la llamada:
     ```typescript
     // En ServiceOrdersService principal:
     async reorderRoute(userId: number, dto: ReorderRouteDto) {
       return this.routeService.reorderRoute(userId, dto)
     }
     ```
   - Si estás modificando un método existente que está dentro del archivo monolítico, extrae ese bloque de lógica hacia el sub-servicio correspondiente.
3. De esta forma, cada intervención reduce la deuda técnica en lugar de agravarla.

---

## 3. Principios Generales de Clean Code
- **Patrón Early Return**: Usa siempre retornos tempranos (`early return`) en lugar de condicionales anidados lógicamente profundos (`if/else`) para maximizar la legibilidad.
- **Profundidad lógica máxima**: Evita el anidamiento profundo (máximo 2 a 3 niveles).
- **Evitar duplicación (DRY)**: Centraliza utilidades puras y de dominio.
- **Funciones Flecha**: Usa funciones flecha en lugar de declaraciones de función cuando sea posible.
- **Sin Nombres Basura**: Prohibido crear vertederos genéricos como `utils/common.ts` o `helpers/misc.ts`. Usa nombres que expresen contexto de negocio DDD (ej: `RouteSequenceCalculator`, `OrderTimelineFormatter`).

---

## 4. Separación de Responsabilidades (SoC)
- **No mezclar capas**:
  - Los controladores **NUNCA** contienen lógica de negocio ni consultas a la base de datos (delega 100% en servicios).
  - Los componentes visuales de UI **NUNCA** contienen llamadas HTTP directas ni manipulación de estado compleja (delega en hooks `use*.ts`).
- **Inmutabilidad y Funciones Puras**: Privilegia funciones puras sin efectos secundarios para cálculos, mapeos y filtros de datos.
