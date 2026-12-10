import { isOriginAllowed, normalizeOrigin } from './cors-origin.policy';

const allowed = ['https://salud.example.com', 'https://www.example.com'];

describe('cors-origin.policy', () => {
  it('debe permitir los dominios configurados sin importar mayúsculas ni barra final', () => {
    expect(isOriginAllowed('https://Salud.Example.com', allowed, true)).toBe(
      true,
    );
    expect(normalizeOrigin('https://www.example.com/')).toBe(
      'https://www.example.com',
    );
  });

  it('debe rechazar en producción un dominio no configurado', () => {
    expect(isOriginAllowed('https://sitio-malicioso.com', allowed, true)).toBe(
      false,
    );
  });

  it('debe rechazar dominios que solo se parecen a uno permitido', () => {
    expect(
      isOriginAllowed('https://salud.example.com.evil.io', allowed, true),
    ).toBe(false);
    expect(isOriginAllowed('http://salud.example.com', allowed, true)).toBe(
      false,
    );
  });

  it('debe permitir pedidos sin Origin (servidor a servidor)', () => {
    expect(isOriginAllowed(undefined, allowed, true)).toBe(true);
  });

  it('debe aceptar localhost solo fuera de producción', () => {
    expect(isOriginAllowed('http://localhost:3000', allowed, false)).toBe(true);
    expect(isOriginAllowed('http://localhost:3000', allowed, true)).toBe(false);
  });

  it('debe rechazar un Origin "null" (archivos locales, iframes aislados)', () => {
    expect(isOriginAllowed('null', allowed, false)).toBe(false);
  });

  it('debe quedar abierto si no hay orígenes configurados', () => {
    expect(isOriginAllowed('https://cualquiera.com', [], true)).toBe(true);
  });
});
