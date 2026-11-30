import {
  buildCompanyNameKeys,
  matchesCompanyName,
  normalizeCompanyNameKey,
} from './company-name-matching.helper';

describe('normalizeCompanyNameKey', () => {
  it.each([
    [
      'HELPCOPIES SOLUCIONES DIGITALES S.R.L.',
      'helpcopies soluciones digitales',
    ],
    ['HelpCopies Soluciones Digitales SRL', 'helpcopies soluciones digitales'],
    ['Acme S. A.', 'acme'],
    ['Acme S.A.S.', 'acme'],
    ['Acme SACIF', 'acme'],
    ['Acme Sociedad Anónima', 'acme'],
    ['Pérez & Cía.', 'perez y cia'],
    ['Pérez y Cía S.A.', 'perez y cia'],
    ['"La Esquina" S.R.L.', 'la esquina'],
    ['Compañía Óptica', 'compania optica'],
  ])('debe normalizar %p como %p', (input, expected) => {
    // Arrange
    const value = input;

    // Act
    const result = normalizeCompanyNameKey(value);

    // Assert
    expect(result).toBe(expected);
  });

  it('no debe dejar vacío un nombre que solo es el tipo societario', () => {
    // Arrange
    const value = 'S.A.S.';

    // Act
    const result = normalizeCompanyNameKey(value);

    // Assert
    expect(result).toBe('sas');
  });

  it('no debe recortar letras finales que forman parte del nombre', () => {
    // Arrange
    const value = 'Carlos Andes';

    // Act
    const result = normalizeCompanyNameKey(value);

    // Assert
    expect(result).toBe('carlos andes');
  });
});

describe('matchesCompanyName', () => {
  it.each([
    [
      'mayúsculas y minúsculas',
      { legalName: 'helpcopies soluciones digitales' },
      'HELPCOPIES SOLUCIONES DIGITALES',
    ],
    [
      'tipo societario con y sin puntos',
      { legalName: 'helpcopies soluciones digitales s.r.l.' },
      'HELPCOPIES SOLUCIONES DIGITALES SRL',
    ],
    ['espacios entre palabras', { tradeName: 'help copies' }, 'HELPCOPIES'],
    ['"&" equivalente a "y"', { legalName: 'perez & cia' }, 'PEREZ Y CIA'],
    ['nombre corto con tipo societario', { tradeName: 'help' }, 'HELP SRL'],
    [
      'inclusión parcial existente',
      { tradeName: 'helpcopies' },
      'HELPCOPIES SOLUCIONES DIGITALES SRL',
    ],
  ])('debe reconocer a la empresa por %s', (_caseName, company, partyName) => {
    // Arrange
    const keys = buildCompanyNameKeys(company);

    // Act
    const result = matchesCompanyName(partyName, keys);

    // Assert
    expect(result).toBe(true);
  });

  it('no debe reconocer a un tercero con un nombre distinto', () => {
    // Arrange
    const keys = buildCompanyNameKeys({
      legalName: 'helpcopies soluciones digitales srl',
    });

    // Act
    const result = matchesCompanyName('PROVEEDOR PAPELERO S.A.', keys);

    // Assert
    expect(result).toBe(false);
  });

  it('no debe reconocer nada si la empresa no tiene nombres cargados', () => {
    // Arrange
    const keys = buildCompanyNameKeys({
      legalName: null,
      name: '',
      tradeName: undefined,
    });

    // Act
    const result = matchesCompanyName('HELPCOPIES', keys);

    // Assert
    expect(result).toBe(false);
  });
});
