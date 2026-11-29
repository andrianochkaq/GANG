import { describe, expect, it } from 'vitest';

import type { ChefRecipe } from '../../api/chefTypes';
import { amountText, toProductUnit, toShoppingItems } from './chefFormat';

const recipe: ChefRecipe = {
  title: 'Омлет',
  servings: 1,
  minutes: 15,
  ingredients: [
    { name: 'Яйця', quantity: 2, unit: 'шт', inFridge: true, hint: null },
    { name: 'Шпинат', quantity: 50, unit: 'г', inFridge: false, hint: null },
    { name: 'Олія', quantity: 1, unit: 'ст. л.', inFridge: false, hint: null },
    { name: 'Сіль', quantity: null, unit: null, inFridge: false, hint: null },
  ],
  steps: ['Збийте яйця.'],
  missingItems: ['Шпинат', 'олія', 'Сіль', 'Хліб'],
  tasteWarning: null,
  kcal: 320,
};

describe('chefFormat', () => {
  it('maps the Chef units to the shopping list units', () => {
    expect(toProductUnit('г')).toBe('g');
    expect(toProductUnit('Кг')).toBe('kg');
    expect(toProductUnit('мл')).toBe('ml');
    expect(toProductUnit('шт.')).toBe('pcs');
    expect(toProductUnit('ст. л.')).toBeNull();
    expect(toProductUnit(null)).toBeNull();
  });

  it('puts only the missing items on the list, one piece when the unit does not fit', () => {
    expect(toShoppingItems(recipe)).toEqual([
      { name: 'Шпинат', quantity: 50, unit: 'g' },
      { name: 'олія', quantity: 1, unit: 'pcs' },
      { name: 'Сіль', quantity: 1, unit: 'pcs' },
      { name: 'Хліб', quantity: 1, unit: 'pcs' },
    ]);
  });

  it('writes the amount, or nothing for «to taste»', () => {
    expect(amountText({ quantity: 300, unit: 'г' })).toBe('300 г');
    expect(amountText({ quantity: 0.5, unit: 'л' })).toBe('0,5 л');
    expect(amountText({ quantity: null, unit: null })).toBe('');
  });
});
