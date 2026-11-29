import type { TFunction } from 'i18next';

import { getAuthErrorMessageKey } from '../../api/authErrors';
import type { ProductUnit } from '../../api/fridgeItemsTypes';
import { isProductUnit } from '../../api/fridgeItemsTypes';
import type { ShoppingItem, ShoppingList } from '../../api/shoppingListsTypes';
import { activeLists } from '../home/homeFormat';

// Items still to buy keep the order of the list; bought ones go below it,
// crossed out (board Shopping3: «Треба купити · N», «Куплено · N»).
export function splitItems(items: readonly ShoppingItem[]): {
  toBuy: ShoppingItem[];
  bought: ShoppingItem[];
} {
  const byPosition = [...items].sort((first, second) => first.position - second.position);
  return {
    toBuy: byPosition.filter((item) => !item.isBought),
    bought: byPosition.filter((item) => item.isBought),
  };
}

// The list on screen: the one the person picked while it still exists,
// otherwise the first one that is still in use.
export function pickCurrentList(
  lists: readonly ShoppingList[],
  selectedId: string | null,
): ShoppingList | undefined {
  const open = activeLists(lists);
  return open.find((list) => list.id === selectedId) ?? open[0];
}

// Lists that can be copied into a new one: every other list of the fridge,
// the newest first (the backend gives them oldest first). Archived ones
// count: «a previous list» is usually one that was done with.
export function copyCandidates(
  lists: readonly ShoppingList[],
  currentId: string | undefined,
): ShoppingList[] {
  return lists.filter((list) => list.id !== currentId).reverse();
}

// A catalog suggestion's unit, or pieces for one the app does not know.
export function toProductUnit(unit: string): ProductUnit {
  return isProductUnit(unit) ? unit : 'pcs';
}

// How much a new line asks for: a usual shop for the unit, to change later.
export function defaultQuantity(unit: ProductUnit): number {
  switch (unit) {
    case 'g':
    case 'ml':
      return 500;
    default:
      return 1;
  }
}

// A sentence for a failed request: our own for a known code, the backend's
// Ukrainian detail for another, and a general one when nothing is known.
export function errorText(t: TFunction, error: unknown): string {
  const message = getAuthErrorMessageKey(error);
  return message.key === 'auth.errors.unknown'
    ? t('shopping.actionError')
    : t(message.key, { detail: message.detail });
}
