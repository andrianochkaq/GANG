import type { FridgeItem } from '../../api/fridgeItemsTypes';
import { MAX_ITEM_QUANTITY, MIN_ITEM_QUANTITY } from '../../api/fridgeItemsTypes';
import type { RecipeIngredient } from '../../api/recipesTypes';
import type { NewShoppingItem } from '../../api/shoppingListsTypes';
import { convertAmount, findItem } from '../chef/cookedFormat';

// How an ingredient stands against the fridge:
// - enough:  the fridge has it, and the amount covers the recipe (or the
//            amounts cannot be compared, or the recipe gives none);
// - low:     the fridge has it, but less than the recipe needs;
// - missing: the fridge has nothing of it.
export type IngredientStatus = 'enough' | 'low' | 'missing';

export type IngredientAvailability = {
  key: string;
  ingredient: RecipeIngredient;
  item: FridgeItem | null;
  status: IngredientStatus;
  // How much more is needed, in the recipe's unit; null when not known.
  shortfall: number | null;
};

function getShortfall(ingredient: RecipeIngredient, item: FridgeItem): number | null {
  if (ingredient.quantity === null || ingredient.unit === null) return null;
  const have = convertAmount(item.quantity, item.unit, ingredient.unit);
  if (have === null) return null;
  return Math.max(0, Math.round((ingredient.quantity - have) * 1000) / 1000);
}

// Nothing is guessed: a pack of rice and «200 г» cannot be compared, so
// such an ingredient counts as available when the fridge has it at all.
export function getAvailability(
  ingredients: readonly RecipeIngredient[],
  items: readonly FridgeItem[],
): IngredientAvailability[] {
  return ingredients.map((ingredient, index) => {
    const key = `${index}-${ingredient.name}`;
    const item = findItem(ingredient.name, [...items]);
    if (!item) return { key, ingredient, item: null, status: 'missing', shortfall: null };
    const shortfall = getShortfall(ingredient, item);
    const status: IngredientStatus = shortfall !== null && shortfall > 0 ? 'low' : 'enough';
    return { key, ingredient, item, status, shortfall };
  });
}

export function getMissingNames(rows: readonly IngredientAvailability[]): string[] {
  return rows.filter((row) => row.status !== 'enough').map((row) => row.ingredient.name);
}

function isListAmount(quantity: number): boolean {
  return quantity >= MIN_ITEM_QUANTITY && quantity <= MAX_ITEM_QUANTITY;
}

// What goes on the shopping list: what is missing, and for a low item only
// the part that is short. An ingredient with no usable amount is one piece.
export function toMissingShoppingItems(rows: readonly IngredientAvailability[]): NewShoppingItem[] {
  return rows
    .filter((row) => row.status !== 'enough')
    .map((row) => {
      const { ingredient } = row;
      const amount = row.status === 'low' ? row.shortfall : ingredient.quantity;
      if (ingredient.unit !== null && amount !== null && isListAmount(amount)) {
        return { name: ingredient.name, quantity: amount, unit: ingredient.unit };
      }
      return { name: ingredient.name, quantity: 1, unit: 'pcs' as const };
    });
}

export type WriteOffPlanLine = { row: IngredientAvailability; item: FridgeItem; amount: number };

// What cooking takes out of the fridge: every ingredient the fridge has,
// with the recipe's amount in the item's own unit (or all of the item when
// it has less). An ingredient with no amount, or one the item's unit cannot
// take (a spoon of a pack), is left out: nothing is guessed.
export function toWriteOffPlan(rows: readonly IngredientAvailability[]): WriteOffPlanLine[] {
  return rows.flatMap((row) => {
    const { ingredient, item } = row;
    if (!item || ingredient.quantity === null || ingredient.unit === null) return [];
    const amount = convertAmount(ingredient.quantity, ingredient.unit, item.unit);
    if (amount === null || amount <= 0) return [];
    return [{ row, item, amount: Math.min(amount, item.quantity) }];
  });
}
