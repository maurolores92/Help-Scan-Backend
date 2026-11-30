# Reglas de Idioma y Nomenclatura (Estándar Obligatorio)

> **PRINCIPIO FUNDAMENTAL:**
> El usuario interactúa y describe requerimientos en **Español**, y toda la interfaz gráfica de usuario (UI, textos, labels, botones, diálogos, toasts) se muestra en **Español**.
> **SIN EMBARGO, el 100% de los identificadores de código, archivos, carpetas, componentes, hooks, clases, métodos y variables DEBEN escribirse en INGLÉS.**
> Queda terminantemente prohibido traducir literalmente la jerga en español del usuario a nombres de archivos o componentes (ej: NUNCA nombrar un componente `EnCaminoConfirmModal`, `EnProcesoConfirmModal` o `MesaDespachoCard`).

---

## 🛑 CHECKLIST OBLIGATORIO PRE-CREACIÓN (Pre-Flight Checklist)
Antes de crear cualquier archivo, componente, función o carpeta en el proyecto, el agente **DEBE pausar y verificar**:
1. ¿El nombre del archivo está 100% en inglés? (Ej: `OnTheWayConfirmModal.tsx`, no `EnCaminoConfirmModal.tsx`).
2. ¿El nombre del componente / clase / interfaz está en inglés en PascalCase? (Ej: `DispatchBoardCard`, no `MesaDespachoCard`).
3. ¿Las funciones, hooks y variables están en inglés en camelCase? (Ej: `handleConfirmArrival`, `useDispatchBoard`, no `confirmarLlegada`).
4. ¿Los textos de la interfaz (títulos del modal, contenido visible, botones) están en español? (Ej: `title="Confirmar inicio de viaje"`, botón `"Iniciar Viaje"`).

---

## 🏕️ REGLA DEL BOY SCOUT (Refactorización Oportunista de Nomenclatura)
> *"Deja el campamento más limpio de lo que lo encontraste."*

Cuando trabajes sobre cualquier vista, módulo, servicio o carpeta existente:
1. **Auditoría visual inmediata:** Revisa los nombres de los archivos y componentes con los que vas a interactuar.
2. **Si encuentras un componente, archivo o hook existente en español** (ej: `MesaDespachoBoard`, `MesaDespachoCard`, `useMesaDespachoDnD`):
   - **DEBES renombrarlo a inglés** (ej: `DispatchBoard`, `DispatchBoardCard`, `useDispatchBoardDnD`).
   - Busca globalmente dónde se utilizaba ese componente (`grep_search`).
   - Actualiza todas las rutas, importaciones y referencias.
   - Elimina el archivo viejo con nombre en español para que no queden duplicados.
   - Valida que el proyecto compile limpiamente (`npm run build` o `npx tsc --noEmit`).

---

## 📖 Diccionario de Traducción de Dominio HC-SCAN

Nunca uses términos en español en el código. Equivalencias canónicas (tomadas de los modelos existentes):

| Término en Español (Usuario / UI) | Equivalente Canónico en Código (Inglés) | Ejemplo existente |
| :--- | :--- | :--- |
| **Empresa / Cliente de la plataforma (tenant)** | `Company` | `companies.service.ts`, `CompanyMonthlyUsage` |
| **Documento / Comprobante** | `Document` | `document.model.ts`, `DocumentDropzone.tsx` |
| **Vínculo entre comprobantes** | `DocumentLink` | `document-links.service.ts` |
| **Formulario / Plantilla por tipo de comprobante** | `DocumentTypeForm` / `DocumentFormRecord` | `document-forms.service.ts` |
| **Cliente / Proveedor (de la empresa)** | `Client` | `clients.service.ts` |
| **Impresora / Multifunción FTP** | `FtpDevice` | `ftp-devices`, `SyncFtpButton.tsx` |
| **Canales (Email, WhatsApp, Telegram)** | `Channel` / `CompanyEmailChannel` / `CompanyWhatsappChannel` / `CompanyTelegramChannel` | `channels.service.ts` |
| **Plan / Abono** | `Plan` | `plans` |
| **Solicitud de demo** | `DemoRequest` | `demo-requests` |
| **Auditoría** | `AuditLog` | `audit.service.ts` |
| **Bandeja de entrada (carpeta del tenant)** | `TenantInbox` | `tenant-inbox-watcher.service.ts` |
| **Visor de PDF** | `PdfViewer` | `PdfViewerModal.tsx` |

---

## Backend (NestJS / Node)
- **Código Fuente:** Clases, servicios, controladores, DTOs, métodos, interfaces y entidades **SIEMPRE en Inglés** (`ServiceOrderService`, `createServiceOrderDto`, `findAllActive`, etc.).
- **Mensajes de Respuesta / Excepciones:** Los textos de error dirigidos al usuario pueden estar en Español (`throw new BadRequestException('La orden no se encuentra en estado asignada')`), pero el código que los maneja siempre en Inglés.

---

## Frontend (React / Next.js)
- **Rutas Públicas (`frontend/src/pages/`):** Estrictamente en inglés (ej: `/service-orders`, `/clients`, `/machines`).
- **Componentes y Vistas (`src/views/`, `src/components/`):** PascalCase en inglés (ej: `RouteTurnCard`, `FinalizeOrderModal`, `DispatchBoardCard`).
- **Hooks y Utilidades:** camelCase en inglés con prefijo `use` (ej: `useTechnicianWorkflow`, `useDispatchBoardDnD`).
- **Única Excepción Aceptada:** Nombres de campos que ya forman parte de un contrato existente con el backend/BD o de terminología fiscal AFIP (ej: `cuit`, `cae`, `razonSocial`) o atributos existentes de Sequelize (`razonSocial`, `marcado`).
- **Textos de UI en Español:** Toda etiqueta, texto, botón, placeholder y diálogo visible para el operador humano se redacta en Español neutro/argentino.
