import type { FridgeItem, WriteOffLineInput } from '../../api/fridgeItemsTypes';
import { convertAmount } from '../chef/cookedFormat';
import { stepFor } from './productFormat';

const THOUSANDTH = 1000;

function roundQuantity(quantity: number): number {
  return Math.round(quantity * THOUSANDTH) / THOUSANDTH;
}

// The eaten grams in the item's own unit, or null when grams do not convert
// to it on this side (pieces, packs, and millilitres need the product).
export function toItemUnit(item: FridgeItem, eatenG: number): number | null {
  return convertAmount(eatenG, 'g', item.unit);
}

// What «Yes» takes out. In the item's own unit when that is known, never
// more than is left. Otherwise the grams go as they are and the backend
// converts them with the product's weight, or refuses.
export function buildEatenLine(item: FridgeItem, eatenG: number): WriteOffLineInput {
  const amount = toItemUnit(item, eatenG);
  if (amount === null) {
    return { item: item.id, amount: eatenG, unit: 'g' };
  }
  return { item: item.id, amount: Math.min(amount, item.quantity) };
}

// What is left in the fridge after a line, or null when the line is not in
// the item's own unit (then nothing is promised).
export function getRemainder(item: FridgeItem, line: WriteOffLineInput): number | null {
  if (line.unit !== undefined && line.unit !== item.unit) {
    return null;
  }
  return roundQuantity(Math.max(0, item.quantity - line.amount));
}

// The amount «Partially» starts from: what was eaten when it converts, one
// step of the unit otherwise; at most what is left.
export function getPartialStart(item: FridgeItem, eatenG: number): number {
  const amount = toItemUnit(item, eatenG) ?? stepFor(item.unit);
  return roundQuantity(Math.min(amount, item.quantity));
}

// One tap on − or +: a step of the unit, kept between 0 and what is left.
export function stepAmount(item: FridgeItem, amount: number, direction: 1 | -1): number {
  const next = amount + direction * stepFor(item.unit);
  return roundQuantity(Math.min(item.quantity, Math.max(0, next)));
}
