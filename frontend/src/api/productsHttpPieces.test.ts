import { describe, expect, it } from 'vitest';

import { toProductSuggestions } from './productsHttp';

const ROW = {
  source: 'catalog',
  name: 'Яйце',
  unit: 'pcs',
  category: 'egg',
  catalog_product: 'id-1',
};

describe('productsHttp piece weight', () => {
  it('reads the weight of a piece when the backend sends it', () => {
    const [suggestion] = toProductSuggestions({
      suggestions: [{ ...ROW, grams_per_piece: 60 }],
    });

    expect(suggestion.gramsPerPiece).toBe(60);
  });

  it('keeps a missing weight as no key and a null weight as null', () => {
    const [without] = toProductSuggestions({ suggestions: [ROW] });
    const [empty] = toProductSuggestions({
      suggestions: [{ ...ROW, grams_per_piece: null }],
    });

    expect('gramsPerPiece' in without).toBe(false);
    expect(empty.gramsPerPiece).toBeNull();
  });
});
