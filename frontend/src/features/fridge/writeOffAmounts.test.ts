import { describe, expect, it } from 'vitest';

import type { FridgeItem } from '../../api/fridgeItemsTypes';
import {
  buildEatenLine,
  getPartialStart,
  getRemainder,
  stepAmount,
  toItemUnit,
} from './writeOffAmounts';

function makeItem(overrides: Partial<FridgeItem> = {}): FridgeItem {
  return {
    id: 'item-1',
    name: 'Йогурт грецький',
    catalogProduct: 'catalog-1',
    category: 'dairy',
    quantity: 400,
    unit: 'g',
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

describe('write-off amounts', () => {
  it('takes the eaten grams out of a gram item', () => {
    expect(buildEatenLine(makeItem(), 150)).toEqual({
      item: 'item-1',
      amount: 150,
    });
  });

  it('converts grams to kilograms and never takes more than is left', () => {
    const kilos = makeItem({ unit: 'kg', quantity: 1.5 });
    expect(toItemUnit(kilos, 250)).toBe(0.25);
    expect(buildEatenLine(kilos, 250)).toEqual({
      item: 'item-1',
      amount: 0.25,
    });
    expect(buildEatenLine(kilos, 5000)).toEqual({
      item: 'item-1',
      amount: 1.5,
    });
  });

  it('sends grams with their unit when the item is counted another way', () => {
    const pieces = makeItem({ unit: 'pcs', quantity: 6 });
    expect(buildEatenLine(pieces, 120)).toEqual({
      item: 'item-1',
      amount: 120,
      unit: 'g',
    });
  });

  it('says what is left only for a line in the item unit', () => {
    const item = makeItem();
    expect(getRemainder(item, { item: 'item-1', amount: 150 })).toBe(250);
    expect(getRemainder(item, { item: 'item-1', amount: 400 })).toBe(0);
    expect(getRemainder(item, { item: 'item-1', amount: 100, unit: 'g' })).toBe(300);
    expect(
      getRemainder(makeItem({ unit: 'pcs' }), {
        item: 'item-1',
        amount: 5,
        unit: 'g',
      }),
    ).toBe(null);
  });

  it('starts «Partially» from what was eaten, or one step', () => {
    expect(getPartialStart(makeItem(), 150)).toBe(150);
    expect(getPartialStart(makeItem({ quantity: 100 }), 150)).toBe(100);
    expect(getPartialStart(makeItem({ unit: 'pcs', quantity: 6 }), 150)).toBe(1);
  });

  it('steps by the unit and stays between 0 and what is left', () => {
    const item = makeItem({ quantity: 120 });
    expect(stepAmount(item, 100, 1)).toBe(120);
    expect(stepAmount(item, 100, -1)).toBe(50);
    expect(stepAmount(item, 20, -1)).toBe(0);
  });
});
