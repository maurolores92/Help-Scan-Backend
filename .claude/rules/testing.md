---
paths:
  - "**/*.spec.ts"
  - "**/*.spec.tsx"
  - "**/*.e2e-spec.ts"
---

# Estándares de Testing y Pruebas Unitarias

Estas reglas dictan la calidad y obligatoriedad de las pruebas en todo el proyecto.

## 1. Obligatoriedad y Enfoque de las Pruebas
- **No son opcionales**: Todo nuevo caso de uso, servicio crítico (backend) o componente interactivo (frontend) debe incluir pruebas unitarias.
- **Probar el Comportamiento (Behavior), no la Implementación**: No pruebes métodos privados ni variables internas. Prueba el "Qué" (el contrato público, las salidas y los cambios visuales) y no el "Cómo" (los detalles de si usó un bucle `for` o un `map`).

## 2. El Patrón "AAA"
Todo archivo de test debe estructurarse visualmente usando el patrón **AAA (Arrange, Act, Assert)**:
- **Arrange (Preparar)**: Configurar mocks, instanciar clases, crear datos falsos (`fixtures`).
- **Act (Actuar)**: Invocar el método o renderizar el componente UI.
- **Assert (Afirmar)**: Comprobar el resultado.
> **Regla de estilo:** Deja siempre una línea en blanco entre cada fase para facilitar la lectura visual rápida.

## 3. Aislamiento Estricto
- **Backend (NestJS)**: Las pruebas *unitarias* de los Servicios **NUNCA** deben conectarse a la base de datos real. Todos los repositorios, modelos de Sequelize y servicios externos deben ser "mockeados" (simulados).
- **Frontend (React)**: Evita acoplarte a llamadas a red reales. Mockea el `apiConnector` o las llamadas fetch, pero **NO** mockees componentes hijos internos a menos que sean excesivamente pesados (es preferible probar el componente tal y como interactúa el usuario).

## 4. Estilo y Nomenclatura
- Archivos de prueba: Sufijos `.spec.ts` o `.spec.tsx`.
- Las descripciones de los bloques `describe` deben agrupar la función o componente (ej. `describe('UserService')`).
- Los bloques `it` deben leerse fluidamente en español indicando el comportamiento esperado: `it('debe lanzar una excepción si el email ya existe')`.
