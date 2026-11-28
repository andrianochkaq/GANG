import { describe, expect, it } from 'vitest';

import i18n from '../../i18n';
import { toFridgeItem, toNewItemBody, toPatchBody } from '../../api/fridgeItemsHttp';
import { addDays, daysUntil, expiryOf, formatQuantity, stepFor } from './productFormat';
import { parseQuantity, quantityInputText } from './quantityInput';

const t = i18n.t.bind(i18n);
const TODAY = new Date(2026, 10, 28);

describe('expiry badge', () => {
  it.each([
    [-2, 'urgent', 'прострочено'],
    [0, 'urgent', 'сьогодні'],
    [1, 'urgent', 'до завтра'],
    [2, 'soon', '2 дні'],
    [3, 'soon', '3 дні'],
    [4, 'ok', '4 дні'],
    [5, 'ok', '5 днів'],
    [21, 'ok', '21 день'],
  ])('%i days → %s «%s»', (days, level, label) => {
    expect(expiryOf(t, addDays(days, TODAY), TODAY)).toEqual({ level, label, days });
  });

  it('has no badge without a date', () => {
    expect(expiryOf(t, null, TODAY)).toBeNull();
  });

  it('counts calendar days across a month end', () => {
    expect(daysUntil('2026-12-01', TODAY)).toBe(3);
  });
});

describe('quantities', () => {
  it('steps by a portion of the unit', () => {
    expect([stepFor('g'), stepFor('ml'), stepFor('kg'), stepFor('l'), stepFor('pcs')]).toEqual([
      50, 50, 0.1, 0.1, 1,
    ]);
  });

  it('reads 1,5 and 1.5 and refuses zero or text', () => {
    expect(parseQuantity('1,5')).toBe(1.5);
    expect(parseQuantity(' 200 ')).toBe(200);
    expect(parseQuantity('0')).toBeNull();
    expect(parseQuantity('-1')).toBeNull();
    expect(parseQuantity('two')).toBeNull();
    expect(parseQuantity('')).toBeNull();
  });

  it('writes amounts the Ukrainian way', () => {
    expect(formatQuantity(0.6)).toBe('0,6');
    expect(quantityInputText(1.25)).toBe('1,25');
  });
});

describe('fridge items API mapping', () => {
  it('turns the backend item into camelCase numbers', () => {
    expect(
      toFridgeItem({
        id: 'i1',
        name: 'Йогурт',
        catalog_product: null,
        category: 'dairy',
        quantity: '400.000',
        unit: 'g',
        expires_at: '2026-11-29',
        opened_at: null,
        added_by: 'u1',
        created_at: '2026-11-28T10:00:00Z',
      }),
    ).toMatchObject({ quantity: 400, unit: 'g', category: 'dairy', expiresAt: '2026-11-29' });
  });

  it('sends three decimals at most and only the fields that are set', () => {
    expect(toNewItemBody({ name: 'Сир', quantity: 0.1 + 0.2, unit: 'kg' })).toEqual({
      name: 'Сир',
      quantity: '0.3',
      unit: 'kg',
    });
    expect(toPatchBody({ expiresAt: null })).toEqual({ expires_at: null });
  });
});
