import { DocumentLinkType } from '../models/document-link.model';
import {
  AutoExactSuggestion,
  selectUnambiguousExactSuggestions,
} from './auto-exact-link-selection.helper';

const suggestion = (overrides: Partial<AutoExactSuggestion> = {}): AutoExactSuggestion => ({
  targetDocumentId: 1,
  linkType: DocumentLinkType.BILLING_FROM_DELIVERY,
  isExactNumberMatch: true,
  relatedDocument: { documentNumber: '0001-00000010', currency: 'ARS' },
  ...overrides,
});

describe('selectUnambiguousExactSuggestions', () => {
  it('debe conservar una sugerencia exacta y única', () => {
    const suggestions = [suggestion()];

    const selected = selectUnambiguousExactSuggestions(suggestions, 'ARS');

    expect(selected).toHaveLength(1);
  });

  it('debe descartar sugerencias que no son coincidencia exacta', () => {
    const suggestions = [suggestion({ isExactNumberMatch: false })];

    const selected = selectUnambiguousExactSuggestions(suggestions, 'ARS');

    expect(selected).toEqual([]);
  });

  it('debe descartar números ambiguos compartidos por dos comprobantes', () => {
    const suggestions = [suggestion({ targetDocumentId: 1 }), suggestion({ targetDocumentId: 2 })];

    const selected = selectUnambiguousExactSuggestions(suggestions, 'ARS');

    expect(selected).toEqual([]);
  });

  it('debe descartar comprobantes en otra moneda', () => {
    const suggestions = [suggestion({ relatedDocument: { documentNumber: '1-10', currency: 'USD' } })];

    const selected = selectUnambiguousExactSuggestions(suggestions, 'ARS');

    expect(selected).toEqual([]);
  });

  it('debe descartar imputaciones que superan el saldo pendiente', () => {
    const suggestions = [
      suggestion({
        linkType: DocumentLinkType.PAYMENT_IMPUTATION,
        candidateRemainingBalance: 100,
        suggestedAppliedAmount: 500,
      }),
    ];

    const selected = selectUnambiguousExactSuggestions(suggestions, 'ARS');

    expect(selected).toEqual([]);
  });
});
