import type { ChefIngredient, ChefRecipe } from '../../api/chefTypes';
import type { FridgeItem, ProductUnit, WriteOffLineInput } from '../../api/fridgeItemsTypes';
import { toProductUnit } from './chefFormat';

// One ingredient of a cooked recipe next to the fridge item it came from.
// `amount` is in the item's own unit: the recipe amount, or all of the
// item when the fridge has less. It is null when the recipe gives no
// amount the item's unit can take (a spoon, "to taste"): then "All" skips
// it and "Partially" asks for it.
export type WriteOffRow = {
  key: string;
  ingredient: ChefIngredient;
  item: FridgeItem | null;
  amount: number | null;
};

const UNIT_FACTORS: Partial<Record<ProductUnit, [string, number]>> = {
  g: ['mass', 1],
  kg: ['mass', 1000],
  ml: ['volume', 1],
  l: ['volume', 1000],
};

export function convertAmount(amount: number, from: ProductUnit, to: ProductUnit): number | null {
  if (from === to) return amount;
  const source = UNIT_FACTORS[from];
  const target = UNIT_FACTORS[to];
  if (!source || !target || source[0] !== target[0]) return null;
  return Math.round(((amount * source[1]) / target[1]) * 1000) / 1000;
}

function normal(name: string): string {
  return name.trim().toLocaleLowerCase('uk').replace(/\s+/g, ' ');
}

// The item an ingredient was taken from: the same name first, then a name
// that starts with the other one ("yogurt" and "yogurt greek 2%").
// Among several, the one that spoils first.
export function findItem(name: string, items: FridgeItem[]): FridgeItem | null {
  const wanted = normal(name);
  const byExpiry = [...items].sort((first, second) =>
    (first.expiresAt ?? '9999').localeCompare(second.expiresAt ?? '9999'),
  );
  return (
    byExpiry.find((item) => normal(item.name) === wanted) ??
    byExpiry.find((item) => {
      const have = normal(item.name);
      return have.startsWith(`${wanted} `) || wanted.startsWith(`${have} `);
    }) ??
    null
  );
}

function amountFor(ingredient: ChefIngredient, item: FridgeItem): number | null {
  const unit = toProductUnit(ingredient.unit);
  if (ingredient.quantity === null || ingredient.quantity <= 0 || !unit) return null;
  const amount = convertAmount(ingredient.quantity, unit, item.unit);
  if (amount === null) return null;
  return Math.min(amount, item.quantity);
}

export function toWriteOffRows(recipe: ChefRecipe, items: FridgeItem[]): WriteOffRow[] {
  return recipe.ingredients.map((ingredient, index) => {
    const item = ingredient.inFridge ? findItem(ingredient.name, items) : null;
    return {
      key: `${index}-${ingredient.name}`,
      ingredient,
      item,
      amount: item ? amountFor(ingredient, item) : null,
    };
  });
}

// "All": every row from the fridge that has an amount.
export function allLines(rows: WriteOffRow[]): WriteOffLineInput[] {
  return rows.flatMap((row) =>
    row.item && row.amount !== null ? [{ item: row.item.id, amount: row.amount }] : [],
  );
}

// Reads "150", "0,5" or "150 g"; null for anything that is not a positive number.
export function parseAmount(text: string): number | null {
  const match = text
    .trim()
    .replace(',', '.')
    .match(/^\d+(\.\d+)?/);
  if (!match) return null;
  const value = Number(match[0]);
  return value > 0 ? value : null;
}
