---
paths:
  - "frontend/src/**/*.tsx"
---

# Catálogo de Componentes Disponibles

| Componente | Ruta | Props | Descripción |
| :--- | :--- | :--- | :--- |
| **StatusChip** | `src/components/common/StatusChip.tsx` | `status`, `customLabel`, `size`, `sx` | Badge universal para estados de documentos (`PENDING`, `PROCESSED`, etc.), compañías (`ACTIVE`, `SUSPENDED`) y orígenes (`APP_UPLOAD`, `FTP`). |
| **QuotaProgressBar** | `src/components/common/QuotaProgressBar.tsx` | `current`, `max`, `label`, `showPercentage`, `dense` | Barra de progreso visual con umbrales de alerta y tooltip para el cupo de usuarios de un tenant (`activeUsers / maxUsers`). |
| **ConfirmActionDialog** | `src/components/common/ConfirmActionDialog.tsx` | `open`, `title`, `content`, `confirmText`, `cancelText`, `color`, `icon`, `loading`, `onConfirm`, `onCancel` | Diálogo modal estandarizado para confirmación de acciones destructivas o críticas con estado de carga. |
| **DocumentDropzone** | `src/components/documents/DocumentDropzone.tsx` | `onUpload`, `isUploading`, `maxSizeMb`, `disabled` | Zona Drag & Drop para carga de archivos PDF con validación de tamaño máx (25MB) y tipo MIME. |
| **SyncFtpButton** | `src/components/documents/SyncFtpButton.tsx` | `onSync`, `loading`, `disabled`, `variant`, `size` | Botón interactivo con animación de carga para escanear y sincronizar PDFs del servidor FTP corporativo. |
| **PdfViewerModal** | `src/components/documents/PdfViewerModal.tsx` | `open`, `document`, `onClose` | Modal de previsualización de PDF en streaming seguro vía Blob URL, con visor embebido, descarga y pestaña de datos extraídos por IA. |
| AssignRoleModal | `src/components/permissions/AssignRoleModal.tsx` | `open`, `onClose`, `permission`, `roles`, `loadingRoles`, `isUpdating`, `onSubmit` | Modal interactivo para asignar roles a un permiso específico con validación y estados de carga. |
| PermissionsDataGrid | `src/components/permissions/PermissionsDataGrid.tsx` | `data`, `value`, `handleFilter`, `onEditPermission` | DataGrid especializado para listar permisos e incorporar el buscador (TableHeader). |
| RoleCardItem | `src/components/roles/RoleCardItem.tsx` | `role`, `onEdit` | Tarjeta atómica que muestra el conteo de usuarios y acciones para un rol. |
| RoleEditModal | `src/components/roles/RoleEditModal.tsx` | `open`, `onClose`, `role`, `permissionsList`, `isSaving`, `onSubmit` | Formulario en Modal para creación y edición de roles, incluyendo la tabla de selección de permisos asociados. |
| UserRolesTable | `src/components/users/UserRolesTable.tsx` | `data`, `value`, `plan`, `handleFilter`, `handlePlanChange` | Tabla DataGrid para listar usuarios con sus roles formateados visualmente y filtros asociados. |
| ErpExportButton | `src/components/documents/erp-export/ErpExportButton.tsx` | `doc`, `config`, `erpLabel`, `onExport` | Botón de envío al ERP con ícono y tooltip según el tipo de comprobante; queda inactivo con tooltip "El documento fue precargado en …" una vez enviado. |
| ErpPreloadModal | `src/components/documents/erp-export/ErpPreloadModal.tsx` | `open`, `doc`, `config`, `erpLabel`, `onClose`, `onContinue` | Vista previa (chip "Modo demo") de los datos que se precargarían en el ERP, por secciones + tabla de artículos. |
| ErpExportFlow | `src/components/documents/erp-export/ErpExportFlow.tsx` | `target`, `step`, `erpLabel`, `isSending`, `onClose`, `onContinue`, `onBack`, `onConfirm` | Orquesta vista previa → confirmación del envío al ERP. Usar con el hook `useErpExportFlow`. |
