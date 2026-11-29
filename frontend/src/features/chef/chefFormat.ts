import type { ChefIngredient, ChefRecipe } from '../../api/chefTypes';
import type { ProductUnit } from '../../api/fridgeItemsTypes';
import type { NewShoppingItem } from '../../api/shoppingListsTypes';
import { formatQuantity } from '../fridge/productFormat';
import { MAX_ITEM_QUANTITY, MIN_ITEM_QUANTITY, PRODUCT_UNITS } from '../../api/fridgeItemsTypes';
import i18n from '../../i18n';

// The Chef writes units in Ukrainian, as the fridge shows them (fridge.units),
// sometimes in a longer form (chef.unitAliases); a shopping list needs ours.
// A unit we cannot map (a spoon, a pinch) gives null.
function unitByName(): Map<string, ProductUnit> {
  const names = new Map<string, ProductUnit>();
  for (const unit of PRODUCT_UNITS) {
    names.set(unit, unit);
    names.set(i18n.t(`fridge.units.${unit}`).toLowerCase(), unit);
    if (i18n.exists(`chef.unitAliases.${unit}`)) {
      names.set(i18n.t(`chef.unitAliases.${unit}`).toLowerCase(), unit);
    }
  }
  return names;
}

export function toProductUnit(unit: string | null): ProductUnit | null {
  if (!unit) return null;
  return unitByName().get(unit.trim().toLowerCase().replace(/\.$/, '')) ?? null;
}

function sameName(first: string, second: string): boolean {
  return first.trim().toLocaleLowerCase('uk') === second.trim().toLocaleLowerCase('uk');
}

// What goes on the shopping list: the missing items only, with the amount
// the recipe asks for when it is in a unit a list can hold.
export function toShoppingItems(recipe: ChefRecipe): NewShoppingItem[] {
  return recipe.missingItems.map((name) => {
    const ingredient = recipe.ingredients.find((row) => sameName(row.name, name));
    const unit = toProductUnit(ingredient?.unit ?? null);
    const quantity = ingredient?.quantity ?? null;
    if (
      unit &&
      quantity !== null &&
      quantity >= MIN_ITEM_QUANTITY &&
      quantity <= MAX_ITEM_QUANTITY
    ) {
      return { name, quantity, unit };
    }
    return { name, quantity: 1, unit: 'pcs' };
  });
}

// The amount as the Chef wrote it ("300" plus the unit), or empty when the
// recipe says "to taste".
export function amountText(ingredient: Pick<ChefIngredient, 'quantity' | 'unit'>): string {
  const parts = [
    ingredient.quantity === null ? '' : formatQuantity(ingredient.quantity),
    ingredient.unit ?? '',
  ];
  return parts.filter(Boolean).join(' ');
}

export function hasMissing(recipe: ChefRecipe): boolean {
  return recipe.missingItems.length > 0;
}
