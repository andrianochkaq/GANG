import { describe, expect, it } from 'vitest';

import type { ShoppingItem, ShoppingList } from '../../api/shoppingListsTypes';
import {
  copyCandidates,
  defaultQuantity,
  pickCurrentList,
  splitItems,
  toProductUnit,
} from './shoppingFormat';

function item(
  overrides: Partial<ShoppingItem> & Pick<ShoppingItem, 'id' | 'position'>,
): ShoppingItem {
  return {
    name: overrides.id,
    catalogProduct: null,
    quantity: 1,
    unit: 'pcs',
    isBought: false,
    boughtBy: null,
    createdAt: '2026-11-28T10:00:00Z',
    ...overrides,
  };
}

function list(id: string, isArchived = false): ShoppingList {
  return { id, name: id, isArchived, itemCount: 0, boughtCount: 0 };
}

describe('splitItems', () => {
  it('puts bought items in their own group and keeps the list order', () => {
    const { toBuy, bought } = splitItems([
      item({ id: 'c', position: 2 }),
      item({ id: 'a', position: 0, isBought: true }),
      item({ id: 'b', position: 1 }),
      item({ id: 'd', position: 3, isBought: true }),
    ]);
    expect(toBuy.map((row) => row.id)).toEqual(['b', 'c']);
    expect(bought.map((row) => row.id)).toEqual(['a', 'd']);
  });

  it('gives two empty groups for an empty list', () => {
    expect(splitItems([])).toEqual({ toBuy: [], bought: [] });
  });
});

describe('pickCurrentList', () => {
  const lists = [list('old', true), list('week'), list('party')];

  it('keeps the list the person picked', () => {
    expect(pickCurrentList(lists, 'party')?.id).toBe('party');
  });

  it('falls back to the first list in use', () => {
    expect(pickCurrentList(lists, null)?.id).toBe('week');
    expect(pickCurrentList(lists, 'gone')?.id).toBe('week');
  });

  it('does not pick an archived list', () => {
    expect(pickCurrentList(lists, 'old')?.id).toBe('week');
    expect(pickCurrentList([list('old', true)], null)).toBeUndefined();
  });
});

describe('copyCandidates', () => {
  it('offers the other lists, the newest first', () => {
    const lists = [list('a'), list('b', true), list('c')];
    expect(copyCandidates(lists, 'a').map((row) => row.id)).toEqual(['c', 'b']);
    expect(copyCandidates(lists, undefined).map((row) => row.id)).toEqual(['c', 'b', 'a']);
  });
});

describe('units', () => {
  it('knows the units of the products and falls back to pieces', () => {
    expect(toProductUnit('kg')).toBe('kg');
    expect(toProductUnit('bottle')).toBe('pcs');
  });

  it('asks for a usual amount of each unit', () => {
    expect(defaultQuantity('g')).toBe(500);
    expect(defaultQuantity('ml')).toBe(500);
    expect(defaultQuantity('l')).toBe(1);
    expect(defaultQuantity('pcs')).toBe(1);
  });
});
