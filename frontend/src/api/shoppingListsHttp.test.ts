import { describe, expect, it } from 'vitest';

import {
  shoppingItemPath,
  shoppingItemsPath,
  shoppingListPath,
  shoppingListsPath,
  toItemPatchBody,
  toListPatchBody,
  toNewItemBody,
  toNewListBody,
  toShoppingItem,
  toShoppingList,
  toShoppingListDetail,
} from './shoppingListsHttp';

const ITEM_ROW = {
  id: 'item-1',
  name: 'Молоко',
  catalog_product: 'product-1',
  quantity: '1.500',
  unit: 'l',
  is_bought: false,
  bought_by: null,
  source_recipe_id: null,
  position: 0,
  created_at: '2026-11-28T10:00:00Z',
};

const LIST_ROW = {
  id: 'list-1',
  name: 'На тиждень',
  is_archived: false,
  created_by: 'me',
  created_at: '2026-11-28T09:00:00Z',
  item_count: 1,
  bought_count: 0,
};

describe('shoppingListsHttp', () => {
  it('builds the paths of lists and items', () => {
    expect(shoppingListsPath('f1')).toBe('/api/fridges/f1/shopping-lists/');
    expect(shoppingListPath('f1', 'l1')).toBe('/api/fridges/f1/shopping-lists/l1/');
    expect(shoppingItemsPath('f1', 'l1')).toBe('/api/fridges/f1/shopping-lists/l1/items/');
    expect(shoppingItemPath('f1', 'l1', 'i1')).toBe('/api/fridges/f1/shopping-lists/l1/items/i1/');
  });

  it('turns a list row into a list', () => {
    expect(toShoppingList(LIST_ROW)).toEqual({
      id: 'list-1',
      name: 'На тиждень',
      isArchived: false,
      itemCount: 1,
      boughtCount: 0,
    });
  });

  it('turns an item row into an item with a number quantity', () => {
    expect(toShoppingItem(ITEM_ROW)).toEqual({
      id: 'item-1',
      name: 'Молоко',
      catalogProduct: 'product-1',
      quantity: 1.5,
      unit: 'l',
      isBought: false,
      boughtBy: null,
      position: 0,
      createdAt: '2026-11-28T10:00:00Z',
    });
  });

  it('falls back to pieces for a unit it does not know', () => {
    expect(toShoppingItem({ ...ITEM_ROW, unit: 'bottle' }).unit).toBe('pcs');
  });

  it('turns a detail row into a list with its items', () => {
    const detail = toShoppingListDetail({ ...LIST_ROW, items: [ITEM_ROW] });
    expect(detail.name).toBe('На тиждень');
    expect(detail.items.map((item) => item.name)).toEqual(['Молоко']);
  });

  it('rejects a detail without items', () => {
    expect(() => toShoppingListDetail(LIST_ROW)).toThrow();
  });

  it('writes the body of a new item with a clean quantity', () => {
    expect(
      toNewItemBody({ name: 'Хліб', quantity: 0.1 + 0.2, unit: 'pcs', catalogProduct: 'p1' }),
    ).toEqual({ name: 'Хліб', quantity: '0.3', unit: 'pcs', catalog_product: 'p1' });
    expect(toNewItemBody({ name: 'Сіль', quantity: 1, unit: 'pack' })).toEqual({
      name: 'Сіль',
      quantity: '1',
      unit: 'pack',
    });
  });

  it('writes the body of a new list, with copy_from only for a copy', () => {
    expect(toNewListBody({ name: 'A', start: 'empty', copyFrom: 'l1' })).toEqual({
      name: 'A',
      start: 'empty',
    });
    expect(toNewListBody({ name: 'A', start: 'copy', copyFrom: 'l1' })).toEqual({
      name: 'A',
      start: 'copy',
      copy_from: 'l1',
    });
  });

  it('sends only the fields that change', () => {
    expect(toListPatchBody({ name: 'Нова назва' })).toEqual({ name: 'Нова назва' });
    expect(toListPatchBody({ isArchived: true })).toEqual({ is_archived: true });
    expect(toItemPatchBody({ isBought: true })).toEqual({ is_bought: true });
  });
});
