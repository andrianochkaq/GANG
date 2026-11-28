import { MAX_ITEM_QUANTITY, MIN_ITEM_QUANTITY } from '../../api/fridgeItemsTypes';

// "1,5" and "1.5" both mean one and a half. Null for anything that is not
// an amount the backend takes (above zero, up to 3 decimals).
export function parseQuantity(text: string): number | null {
  const normalized = text.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(normalized)) {
    return null;
  }
  const value = Math.round(Number(normalized) * 1000) / 1000;
  return value >= MIN_ITEM_QUANTITY && value <= MAX_ITEM_QUANTITY ? value : null;
}

export function quantityInputText(quantity: number): string {
  return String(Math.round(quantity * 1000) / 1000).replace('.', ',');
}
