---
paths:
  - "frontend/**"
---

# Reglas de Desarrollo Frontend (Next.js / React)

Estas reglas establecen los estándares de desarrollo para todas las aplicaciones y paquetes del directorio `frontend/`.

## 1. Validación de Formularios
- **Yup + React Hook Form**: Todos los formularios deben implementar validaciones de forma obligatoria usando `react-hook-form` integrado con `yup` (a través de `@hookform/resolvers/yup`).
- **Esquemas fuertemente tipados**: Definir esquemas de Yup explícitos para cada formulario e inferir sus tipos TypeScript mediante `yup.InferType<typeof schema>`.
- **Manejo de Errores Visuales**: Mostrar mensajes de error claros, amigables y accesibles directamente debajo de los campos de entrada correspondientes.

## 2. Estructura y Organización de Componentes
- **Estructura Clara**: Mantener componentes enfocados y organizados siguiendo una jerarquía clara:
  - Presentacionales / UI Base (componentes puros sin lógica de negocio)
  - Componentes de Dominio (lógica y hooks específicos de la característica)
  - Páginas / Views (orquestadores de layout y Server/Client Components)
- **Separación de Responsabilidades**: Extraer la lógica de negocio complejas y la interacción con datos en hooks personalizados (`use*.ts`) para mantener los componentes de vista limpios y declarativos.

## 3. Reutilización de Componentes
- **Modularidad y Separación**: Todo componente que pueda ser reutilizado en múltiples vistas o aplicaciones (ej. `site` y `admin`) debe crearse de forma independiente en la biblioteca UI compartida (`packages/ui`) o en una carpeta de componentes comunes (`components/ui`).
- **Propiedades Flexibles y Consistentes**: Diseñar componentes reutilizables mediante props claras, fuertemente tipadas e interfaces compuestas (ej. variantes, clases extensibles y soporte para `children`).
- **Cero Duplicación**: Antes de implementar un nuevo elemento UI, verificar si ya existe un componente base reutilizable equivalente.

## 4. Usabilidad y Buenas Prácticas
- **Priorizar la Experiencia de Usuario (UX)**:
  - Garantizar diseño *Mobile-First* y completamente responsive.
  - Implementar estados de carga (*Skeleton loaders*, spinners) y retroalimentación visual clara ante acciones del usuario (toasts, alertas, modal de confirmación).
  - Asegurar accesibilidad (HTML semántico, estados de foco, atributos ARIA).
- **Estándares de Código y Rendimiento**:
  - Uso estricto de TypeScript (evitar el uso de `any`).
  - Optimizar el renderizado evitando re-renders innecesarios.
  - Manejar errores de API adecuadamente usando límites de error (Error Boundaries) y estados vacíos (*empty states*).

## 5. Regla Obligatoria: Arquitectura Basada en Componentes
1. **PROHIBICIÓN DE CÓDIGO MONOLÍTICO**:
   - Nunca construyas vistas o pantallas completas directamente en el archivo principal (como App, index o page).
   - Cualquier elemento de interfaz con identidad visual o lógica propia debe extraerse a su propio archivo dentro de `src/components/`.

2. **VERIFICACIÓN Y REUTILIZACIÓN PREVIA**:
   - Antes de escribir cualquier elemento de interfaz, debes revisar la carpeta `src/components/` y el archivo de inventario si existe.
   - Si ya existe un componente adecuado (o extensible mediante props), debes importarlo en lugar de crear uno nuevo o duplicar código.

3. **ARCHIVO PRINCIPAL COMO ORQUESTADOR**:
   - Los archivos principales únicamente deben importar, distribuir y orquestar los componentes modulares.

## 6. Nomenclatura en Inglés Obligatoria (Páginas, Componentes y Variables)
1. **RUTAS Y PÁGINAS EN INGLÉS (`frontend/src/pages/`)**:
   - Todas las rutas y nombres de archivos/carpetas en `pages/` deben nombrarse en **Inglés** (ej: `/clients`, `/machines`, `/service-orders`, `/service-orders/create`, `/service-orders/calendar`, `/products`, `/machine-types`, `/warehouse/*`).
   - Queda estrictamente prohibido crear páginas o rutas en español.
2. **COMPONENTES Y VISTAS EN INGLÉS (PROHIBIDO NOMBRAR COMPONENTES EN ESPAÑOL)**:
   - Todo componente React, archivo `.tsx` de vista o subcomponente modular debe nombrarse en **Inglés** usando PascalCase (ej: `OnTheWayConfirmModal`, `InProgressConfirmModal`, `DispatchBoardCard`, `ServiceOrderCreateView`).
   - ❌ NUNCA crear nombres en español basados en requerimientos del usuario: `EnCaminoConfirmModal`, `EnProcesoConfirmModal`, `MesaDespachoCard`.
   - ✅ Traducir siempre el concepto de negocio al inglés antes de crear el archivo.
3. **REGLA DEL BOY SCOUT DE NOMENCLATURA**:
   - Si al trabajar en una vista encuentras componentes existentes en español (ej: `MesaDespachoCard`, `MesaDespachoBoard`), debes renombrarlos a inglés (`DispatchBoardCard`, `DispatchBoard`), actualizar sus importaciones en todos los archivos y eliminar los archivos viejos.
4. **VARIABLES, ESTADOS Y FUNCIONES EN INGLÉS**:
   - Todo estado (`useState`), variable local, hook personalizado (`use*`), función y constante debe redactarse en **Inglés** (ej: `activeOrders`, `selectedItem`, `isSubmitting`, `fetchData`).
5. **EXCEPCIÓN ESTRICTA: Contratos con Backend / AFIP**:
   - Solo se permite el uso de identificadores en español cuando correspondan directamente a campos ya existentes en la API o la base de datos, o a terminología fiscal AFIP (ej: `cuit`, `cae`, `razonSocial`).
6. **TEXTOS DE UI EN ESPAÑOL**:
   - La interfaz gráfica visible (etiquetas, textos, botones, diálogos, toasts) se mantiene en **Español** para los usuarios de HC-SCAN.
