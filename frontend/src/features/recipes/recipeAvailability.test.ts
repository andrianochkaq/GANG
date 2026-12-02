import { describe, expect, it } from 'vitest';

import type { FridgeItem } from '../../api/fridgeItemsTypes';
import type { RecipeIngredient } from '../../api/recipesTypes';
import {
  getAvailability,
  getMissingNames,
  toMissingShoppingItems,
  toWriteOffPlan,
} from './recipeAvailability';

function makeItem(patch: Partial<FridgeItem>): FridgeItem {
  return {
    id: 'item-1',
    name: 'Молоко',
    catalogProduct: null,
    category: 'dairy',
    quantity: 1,
    unit: 'l',
    expiresAt: null,
    openedAt: null,
    addedBy: null,
    addedByName: '',
    lastChangedBy: null,
    lastChangedByName: '',
    lastChangedAt: null,
    createdAt: '2026-11-30T10:00:00Z',
    ...patch,
  };
}

function makeIngredient(patch: Partial<RecipeIngredient>): RecipeIngredient {
  return { name: 'Молоко', catalogProduct: null, quantity: null, unit: null, ...patch };
}

const ITEMS = [
  makeItem({ id: 'milk', name: 'Молоко', quantity: 1, unit: 'l' }),
  makeItem({ id: 'flour', name: 'Борошно', quantity: 200, unit: 'g' }),
  makeItem({ id: 'eggs', name: 'Яйця', quantity: 6, unit: 'pcs' }),
];

const INGREDIENTS = [
  makeIngredient({ name: 'Молоко', quantity: 500, unit: 'ml' }),
  makeIngredient({ name: 'Борошно', quantity: 300, unit: 'g' }),
  makeIngredient({ name: 'Яйця', quantity: 2, unit: 'pcs' }),
  makeIngredient({ name: 'Сіль' }),
];

describe('getAvailability', () => {
  const rows = getAvailability(INGREDIENTS, ITEMS);

  it('counts an ingredient as enough when the fridge covers it, in any unit', () => {
    expect(rows[0].status).toBe('enough');
    expect(rows[2].status).toBe('enough');
  });

  it('says low when the fridge has less than the recipe needs, and by how much', () => {
    expect(rows[1].status).toBe('low');
    expect(rows[1].shortfall).toBe(100);
  });

  it('says missing when the fridge has nothing of it', () => {
    expect(rows[3].status).toBe('missing');
    expect(rows[3].item).toBeNull();
  });

  it('counts an ingredient as enough when the amounts cannot be compared', () => {
    const [row] = getAvailability(
      [makeIngredient({ name: 'Молоко', quantity: 2, unit: 'pack' })],
      ITEMS,
    );
    expect(row.status).toBe('enough');
    expect(row.shortfall).toBeNull();
  });

  it('lists the names that are low or missing', () => {
    expect(getMissingNames(rows)).toEqual(['Борошно', 'Сіль']);
  });
});

describe('toMissingShoppingItems', () => {
  it('asks for the short part of a low item and one piece of what has no amount', () => {
    const items = toMissingShoppingItems(getAvailability(INGREDIENTS, ITEMS));
    expect(items).toEqual([
      { name: 'Борошно', quantity: 100, unit: 'g' },
      { name: 'Сіль', quantity: 1, unit: 'pcs' },
    ]);
  });

  it('asks for the whole amount of a missing ingredient', () => {
    const items = toMissingShoppingItems(
      getAvailability([makeIngredient({ name: 'Буряк', quantity: 300, unit: 'g' })], ITEMS),
    );
    expect(items).toEqual([{ name: 'Буряк', quantity: 300, unit: 'g' }]);
  });
});

describe('toWriteOffPlan', () => {
  it('takes the recipe amount in the unit of the item, never more than the item has', () => {
    const plan = toWriteOffPlan(getAvailability(INGREDIENTS, ITEMS));
    expect(plan.map((line) => [line.item.id, line.amount])).toEqual([
      ['milk', 0.5],
      ['flour', 200],
      ['eggs', 2],
    ]);
  });
});
