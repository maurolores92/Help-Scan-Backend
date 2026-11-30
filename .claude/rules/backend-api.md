---
paths:
  - "backend/**"
---

# Reglas de Desarrollo API / Backend (NestJS + Sequelize)

Estas reglas establecen los estándares de arquitectura y backend para todas las APIs e integraciones del directorio `backend/`.

## 1. Arquitectura de Software y Buenas Prácticas
- **Principios de Diseño Modular**: Seguir estrictamente la arquitectura modular de NestJS (Controllers, Services, Modules, Repositories/Models).
- **Separación Estricta de Capas**:
  - **Controllers**: Exclusivamente para manejo de peticiones HTTP, rutas, status codes y delegación inmediata al Service.
  - **Services**: Lógica de negocio pura, validaciones de dominio e interacción con la base de datos.
  - **Guards / Interceptors / Middleware**: Autenticación, autorización, transformación de respuestas y manejo de contextos (tenant, logging).
- **Inyección de Dependencias**: Aprovechar el contenedor de DI de NestJS para desacoplar componentes y facilitar pruebas unitarias y E2E.

## 2. Uso Estricto de DTOs (Data Transfer Objects)
- **Validación de Entradas**: Todas las peticiones HTTP que reciban datos (`Body`, `Query`, `Param`) deben utilizar DTOs validados con `class-validator` y `class-transformer`.
- **DTOs Específicos por Acción**: Crear DTOs explícitos para la creación (`CreateFeatureDto`), actualización (`UpdateFeatureDto` utilizando `PartialType`), y filtrado/paginación (`FilterQueryDto`).
- **Sanitización y Tipado**: Activar `ValidationPipe` global o local con `whitelist: true`, `forbidNonWhitelisted: true` y `transform: true` para garantizar la integridad de los datos de entrada.

## 3. Control de Acceso Basado en Roles (RBAC)
- **Pensar en los Roles**: Diseñar cada endpoint considerando los permisos de usuario y el contexto de aplicación (ej. acciones exclusivas de panel Admin vs. acciones permitidas para usuarios en el Frontend).
- **Guards y Decoradores Explicitos**: Proteger rutas utilizando decoradores personalizados de roles (ej. `@Roles(Role.ADMIN)`) y Guards dedicados (`JwtAuthGuard`, `RolesGuard`).
- **Seguridad por Defecto**: Todos los endpoints deben ser privados por defecto a menos que estén explícitamente marcados como públicos mediante decoradores (ej. `@Public()`).

## 4. Mantenimiento del Estándar
- **Consistencia en Respuestas HTTP**: Mantener una estructura estandarizada para las respuestas exitosas y los errores (`HttpException`).
- **Convenciones de Nombres**:
  - Archivos: `kebab-case` (`users.controller.ts`, `create-user.dto.ts`).
  - Clases y DTOs: `PascalCase` (`UsersController`, `CreateUserDto`).
  - Variables y Métodos: `camelCase` (`findUserById`, `isEmailUnique`).
- **Documentación OpenAPI / Swagger**: Mantener actualizados los decoradores `@ApiTags`, `@ApiOperation`, `@ApiResponse` y `@ApiProperty` en DTOs y controladores.

## 5. Optimización de Queries con Sequelize
- **Proyección de Atributos**: Seleccionar únicamente las columnas requeridas usando `attributes: ['id', 'name']` para evitar la carga innecesaria de `SELECT *`.
- **Relaciones Eficientes (Includes)**: Especificar siempre los atributos de los modelos asociados en los `include` y evitar inclusiones profundas o anidadas sin filtrar.
- **Prevención de Problemas N+1**: Utilizar eagers loading o consultas agrupadas correctamente en lugar de iteraciones con `await` individual.
- **Paginación Consistente**: Emplear `findAndCountAll` con `limit` y `offset` sanitizados para cualquier listado de datos.
- **Transacciones**: Usar transacciones explícitas (`sequelize.transaction()`) para operaciones atómicas que involucren escrituras múltiples o modificaciones en cascada.
