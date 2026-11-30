---
name: frontend-clean-code-refactor
description: Auditoría y refactorización modular y segura de código frontend para HC-SCAN. Extrae subcomponentes y custom hooks (máximo 150-200 líneas), limpia código muerto y organiza carpetas con 100% de equivalencia funcional, protegiendo estrictamente rutas en pages/, permisos CASL/ACL y contratos de AFIP.
---

# Refactorización Clean Code y Arquitectura Frontend (HC-SCAN)

El objetivo es alcanzar **100% de equivalencia funcional**, código limpio y alta modularidad, **sin romper ninguna funcionalidad, ruta pública o contrato de datos existente**.

---

## 🛡️ Directivas Operativas Principales

1. **Alcance Modular y Quirúrgico (Vista por Vista):**
   - La refactorización debe ejecutarse con alcance delimitado (un módulo, vista o componente objetivo a la vez, por ejemplo `src/views/apps/service-orders/...`).
   - Evita refactorizaciones globales simultáneas sobre múltiples dominios no relacionados para prevenir regresiones masivas y mantener diffs auditables.

2. **Rutas Públicas y `pages/` Estandarizadas en Inglés (REGLA DE ORO):**
   - Todas las rutas y páginas en `frontend/src/pages/` deben nombrarse obligatoriamente en **Inglés** (ej: `/service-orders`, `/clients`, `/machines`, `/products`, `/machine-types`, `/warehouse/*`).
   - Las páginas en `pages/` deben ser exclusivamente **Thin Wrappers** (30 a 50 líneas) que exportan la configuración de ACL (`Page.acl = { action: 'read', subject: '...' }`) y renderizan la vista desde `src/views/`.
   - Toda la lógica pesada (subcomponentes, lógica, hooks) debe implementarse en `src/views/` y `src/components/`, con nombres de componentes, variables y funciones siempre en **Inglés**.

3. **Sin Comandos Git:**
   - NO ejecutes `git commit`, `git push` ni manipulación de ramas. Las modificaciones se dejan listas y verificadas en el árbol de archivos local.

4. **Límites de Líneas y Modularidad:**
   - **Objetivo óptimo:** 150 a 200 líneas por componente.
   - **Límite máximo estricto:** 250 líneas. Todo componente que supere esto debe descomponerse en subcomponentes cohesivos y extraer su lógica a Custom Hooks dedicados.

---

## 🚫 Lista de Restricciones Estrictas (No Alterar Bajo Ningún Concepto)

A pesar de aplicar buenas prácticas en inglés para la estructura interna del código, estos elementos **deben permanecer 100% intactos**:

1. **Contratos de Backend y Esquemas de Base de Datos:**
   - **Campos fiscales AFIP / datos extraídos por IA:** `cuit`, `cae`, `razonSocial`, y las claves de los formularios en `backend/src/modules/documents/data/forms/`.
   - **Campos de Sequelize / Postgres (camelCase):** `assignedUserId`, `routeOrder`, `marcado`, `problemId`, `technicianId`, `machineId`, `codClient`, `status`, `category`, etc.
   - Endpoints HTTP de la API (`/service-orders`, `/users`, `/machines`, etc.) y DTOs de petición/respuesta.
   - Variables de estado que mapean o serializan directamente hacia/desde payloads de la API.

2. **Seguridad, Permisos y ACL (CASL):**
   - No alterar `Page.acl`, `action`, `subject` (`service_orders`, `clients`, etc.) ni guards de autenticación (`AuthGuard`, `GuestGuard`).
   - No alterar rutas en los archivos de menú (`src/navigation/vertical/` y `src/navigation/horizontal/`).

3. **Formularios y Validaciones:**
   - Nombres de campos en formularios de React Hook Form (`register('fieldName')`, `<Controller name="fieldName" ...>`) y esquemas de Yup/Zod vinculados a contratos del servidor.

4. **Persistencia en Cliente:**
   - Claves de `localStorage`, `sessionStorage`, cookies y tokens JWT (`userData`, `accessToken`, configuraciones de tema).

5. **Textos de UI e Internacionalización:**
   - Títulos, mensajes de confirmación, toasts y etiquetas visibles deben mantenerse en español (idioma de operación del ERP).

---

## 🔄 Flujo de Ejecución Paso a Paso

### Fase 1: Delimitación y Análisis del Componente Objetivo
1. Identifica el componente o vista a refactorizar (ej. un archivo en `src/views/` con más de 250 líneas).
2. Mapea sus dependencias: datos que recibe por props, estados globales (Redux, Context), endpoints que consulta y sub-bloques del JSX.
3. Asegura que la página en `pages/` que lo consume no sufra ningún cambio de ruta ni de configuración de permisos (`Page.acl`).

### Fase 2: Extracción de Lógica a Custom Hooks
1. Separa la lógica de estado (`useState`, `useEffect`, llamadas a API, debounce, filtrado complejo) del renderizado JSX.
2. Crea Custom Hooks descriptivos (ej. `useServiceOrderFilters.ts`, `useTechnicianKanban.ts`):
   - **Hooks específicos de la vista:** Ubícalos en una carpeta `hooks/` co-ubicada junto a la vista (ej. `src/views/.../hooks/`).
   - **Hooks transversales:** Ubícalos en `src/hooks/` si son genuinamente reutilizables por múltiples módulos.
3. Mantén intactos los tipos de retorno para que el componente consuma exactamente las mismas propiedades y handlers.

### Fase 3: Descomposición en Subcomponentes Cohesivos
1. Divide el JSX en subcomponentes de responsabilidad única (ej. Card de cabecera, tabla de items, toolbar de filtros, modales secundarios).
2. Ubicación:
   - **Subcomponentes exclusivos:** Subcarpeta `components/` dentro de la vista (ej. `src/views/apps/service-orders/create/components/`).
   - **Componentes comunes:** `src/components/common/` o `src/@core/components/` únicamente si aplican a todo el sistema.
3. Garantiza que las `key` en listas y el orden de render no se alteren.

### Fase 4: Nomenclatura en Inglés para Código Interno
1. Nombres de archivos de subcomponentes en **PascalCase en inglés** (ej. `DispatchBoardCard.tsx`, `OrderRouteTimeline.tsx`).
2. Nombres de hooks en **camelCase en inglés** (ej. `useOrderDispatch.ts`).
3. Handlers de eventos en inglés (`handleStatusChange`, `handleFilterSubmit`), manteniendo intactos los nombres de los campos de datos y DTOs según la sección de restricciones.

### Fase 5: Limpieza de Código Muerto
1. Remueve imports en desuso sin efectos secundarios.
2. Remueve variables locales y funciones huérfanas.
3. Remueve bloques de código comentado o scrap obsoleto.
4. Preserva estilos globales, polyfills e imports de CSS necesarios.

### Fase 6: Verificación de Tipos y Calidad
1. Ejecuta la validación de tipos del proyecto (`npx tsc --noEmit`) para garantizar cero errores de TypeScript (`ts(2339)`, `ts(2322)`, etc.).
2. Si una transformación genera una discrepancia de tipos con el backend o la plantilla, ajústala inmediatamente para cumplir con la firma original del contrato.
3. Entrega un resumen claro:
   - Componentes y hooks creados o extraídos.
   - Reducción de líneas lograda.
   - Validación de equivalencia funcional y verificación de tipos.