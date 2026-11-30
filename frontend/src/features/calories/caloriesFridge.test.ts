import { describe, expect, it } from 'vitest';

import type { FridgeItem } from '../../api/fridgeItemsTypes';
import { findFridgeMatch } from './caloriesFridge';

function makeItem(overrides: Partial<FridgeItem>): FridgeItem {
  return {
    id: 'item',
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
    createdAt: '2026-11-30T08:00:00Z',
    ...overrides,
  };
}

describe('findFridgeMatch', () => {
  it('prefers the same catalog product, the one that spoils first', () => {
    const items = [
      makeItem({
        id: 'late',
        name: 'Йогурт',
        catalogProduct: 'yogurt',
        expiresAt: '2026-12-10',
      }),
      makeItem({
        id: 'soon',
        name: 'Йогурт',
        catalogProduct: 'yogurt',
        expiresAt: '2026-12-01',
      }),
      makeItem({
        id: 'other',
        name: 'Йогурт грецький',
        catalogProduct: 'greek',
      }),
    ];
    expect(findFridgeMatch(items, { name: 'Йогурт', catalogProduct: 'yogurt' })?.id).toBe('soon');
  });

  it('falls back to the same name, ignoring case', () => {
    const items = [makeItem({ id: 'milk', name: 'молоко' })];
    expect(findFridgeMatch(items, { name: 'Молоко', catalogProduct: 'milk-catalog' })?.id).toBe(
      'milk',
    );
    expect(findFridgeMatch(items, { name: 'Молоко', catalogProduct: null })?.id).toBe('milk');
  });

  it('finds nothing when the fridge has no such product or none is left', () => {
    expect(
      findFridgeMatch([makeItem({ name: 'Сир' })], {
        name: 'Яблуко',
        catalogProduct: null,
      }),
    ).toBeNull();
    expect(
      findFridgeMatch([makeItem({ name: 'Яблуко', quantity: 0 })], {
        name: 'Яблуко',
        catalogProduct: null,
      }),
    ).toBeNull();
  });
});
