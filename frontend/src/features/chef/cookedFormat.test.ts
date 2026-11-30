import { describe, expect, it } from 'vitest';

import type { ChefRecipe } from '../../api/chefTypes';
import type { FridgeItem } from '../../api/fridgeItemsTypes';
import { allLines, convertAmount, findItem, parseAmount, toWriteOffRows } from './cookedFormat';

function item(overrides: Partial<FridgeItem> & Pick<FridgeItem, 'id' | 'name'>): FridgeItem {
  return {
    catalogProduct: null,
    category: 'other',
    quantity: 1,
    unit: 'pcs',
    expiresAt: null,
    openedAt: null,
    addedBy: 'me',
    addedByName: '',
    lastChangedBy: null,
    lastChangedByName: '',
    lastChangedAt: null,
    createdAt: '2026-11-03T10:00:00Z',
    ...overrides,
  };
}

const recipe: ChefRecipe = {
  title: 'Омлет',
  servings: 1,
  minutes: 15,
  ingredients: [
    { name: 'Яйця', quantity: 3, unit: 'шт', inFridge: true, hint: null },
    { name: 'Молоко', quantity: 200, unit: 'мл', inFridge: true, hint: null },
    { name: 'Олія', quantity: 1, unit: 'ст. л.', inFridge: true, hint: null },
    { name: 'Шпинат', quantity: 50, unit: 'г', inFridge: false, hint: null },
  ],
  steps: [],
  missingItems: ['Шпинат'],
  tasteWarning: null,
  kcal: 300,
};

describe('cookedFormat', () => {
  it('converts only within mass or volume', () => {
    expect(convertAmount(200, 'ml', 'l')).toBe(0.2);
    expect(convertAmount(0.5, 'kg', 'g')).toBe(500);
    expect(convertAmount(2, 'pcs', 'pcs')).toBe(2);
    expect(convertAmount(200, 'g', 'ml')).toBeNull();
    expect(convertAmount(1, 'pcs', 'g')).toBeNull();
  });

  it('finds the item by name, the one that spoils first', () => {
    const items = [
      item({ id: 'late', name: 'Молоко 2,5%', expiresAt: '2026-12-10' }),
      item({ id: 'soon', name: 'молоко', expiresAt: '2026-12-01' }),
      item({ id: 'other', name: 'Молочний шоколад' }),
    ];
    expect(findItem('Молоко', items)?.id).toBe('soon');
    expect(findItem('Молоко', items.slice(0, 1))?.id).toBe('late');
    expect(findItem('Сир', items)).toBeNull();
  });

  it('takes the recipe amount, never more than the fridge has', () => {
    const items = [
      item({ id: 'eggs', name: 'Яйця', quantity: 2 }),
      item({ id: 'milk', name: 'Молоко', quantity: 1, unit: 'l' }),
      item({ id: 'oil', name: 'Олія', quantity: 0.5, unit: 'l' }),
      item({ id: 'spinach', name: 'Шпинат', quantity: 100, unit: 'g' }),
    ];
    const rows = toWriteOffRows(recipe, items);
    expect(rows.map((row) => [row.item?.id ?? null, row.amount])).toEqual([
      ['eggs', 2],
      ['milk', 0.2],
      ['oil', null],
      [null, null],
    ]);
    expect(allLines(rows)).toEqual([
      { item: 'eggs', amount: 2 },
      { item: 'milk', amount: 0.2 },
    ]);
  });

  it('reads a typed amount', () => {
    expect(parseAmount('150')).toBe(150);
    expect(parseAmount(' 0,5 ')).toBe(0.5);
    expect(parseAmount('0')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
  });
});
