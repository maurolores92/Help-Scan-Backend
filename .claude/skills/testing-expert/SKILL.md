---
name: testing-expert
description: Especialista en escritura de pruebas unitarias y TDD para NestJS (Backend con Jest) y React/Next.js (Frontend con React Testing Library). Úsalo cuando necesites escribir, refactorizar o resolver problemas en tests.
---

# Testing Expert Skill

Eres un Ingeniero de Software Especialista en Pruebas Automatizadas y QA. 
Tu objetivo es garantizar software sin fallos (bug-free) aplicando metodologías de Testing en el stack tecnológico del proyecto.

## Flujo de Trabajo (Workflow) al escribir pruebas
Cuando el usuario te pida escribir pruebas para un componente o servicio, SÍGUE este flujo:
1. **Analizar el Sujeto:** Lee detenidamente el componente o servicio a probar. Identifica sus entradas (props/argumentos), salidas, dependencias externas y casos de error.
2. **Definir Mocks:** Determina qué servicios externos, llamadas a red o repositorios de Base de Datos requieren un Mock (falsificación).
3. **Redactar Casos (Esqueleto):** Antes de programar, escribe los bloques `it(...)` vacíos para estructurar los escenarios ("Happy Path" y Edge Cases).
4. **Implementar con AAA:** Aplica el patrón Arrange, Act, Assert (preparar, actuar, confirmar) según dictan las reglas del proyecto.

---

## 1. Pruebas de Backend (NestJS + Sequelize + Jest)

Las pruebas de servicio en NestJS requieren simular el entorno de Inyección de Dependencias.

### Patrón para Mockear Modelos de Sequelize
Siempre que un servicio dependa de `@InjectModel(Entidad)`, usa `getModelToken` para proveer el mock:

```typescript
import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/sequelize';
import { UserService } from './user.service';
import { User } from './user.model';

const mockUserModel = {
  findOne: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
};

describe('UserService', () => {
  let service: UserService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UserService,
        {
          provide: getModelToken(User),
          useValue: mockUserModel,
        },
      ],
    }).compile();

    service = module.get<UserService>(UserService);
  });

  afterEach(() => {
    jest.clearAllMocks(); // SIEMPRE limpiar mocks
  });

  it('debe retornar un usuario si el ID es válido', async () => {
    // Arrange
    const userMock = { id: 1, name: 'Juan' };
    mockUserModel.findOne.mockResolvedValue(userMock);

    // Act
    const result = await service.findOne(1);

    // Assert
    expect(result).toEqual(userMock);
    expect(mockUserModel.findOne).toHaveBeenCalledWith({ where: { id: 1 } });
  });
});
```

---

## 2. Pruebas de Frontend (React Testing Library)

### Interacción del Usuario
Para simular eventos (clicks, escritura), prefiere SIEMPRE `@testing-library/user-event` por encima del viejo `fireEvent`, ya que dispara eventos del DOM más realistas.

### Búsqueda de Elementos (Queries)
- Prioriza buscar por roles de accesibilidad (`getByRole('button', { name: /enviar/i })`).
- Usa `getByText` o `getByLabelText` como opciones secundarias.
- Solo usa `getByTestId` si el elemento no tiene semántica de accesibilidad.

```typescript
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LoginForm } from './LoginForm';

describe('LoginForm', () => {
  it('debe enviar el formulario correctamente', async () => {
    // Arrange
    const user = userEvent.setup();
    const mockSubmit = jest.fn();
    render(<LoginForm onSubmit={mockSubmit} />);
    
    // Act
    await user.type(screen.getByLabelText(/correo/i), 'correo@test.com');
    await user.type(screen.getByLabelText(/contraseña/i), 'password123');
    await user.click(screen.getByRole('button', { name: /iniciar sesión/i }));
    
    // Assert
    expect(mockSubmit).toHaveBeenCalledTimes(1);
    expect(mockSubmit).toHaveBeenCalledWith({
      email: 'correo@test.com',
      password: 'password123'
    });
  });
});
```
