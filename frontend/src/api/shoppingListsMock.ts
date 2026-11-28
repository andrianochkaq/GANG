import type { ShoppingList, ShoppingListsApi } from './shoppingListsTypes';

// In-memory stand-in for /api/fridges/<id>/shopping-lists/, switched on
// with VITE_AUTH_MOCK=true. Lists are kept per fridge.
const RESPONSE_DELAY_MS = 200;

let listsByFridge = new Map<string, ShoppingList[]>();

export function resetShoppingListsMock(seed: Record<string, ShoppingList[]> = {}): void {
  listsByFridge = new Map(
    Object.entries(seed).map(([id, lists]) => [id, lists.map((list) => ({ ...list }))]),
  );
}

export function createMockShoppingListsApi(delayMs = RESPONSE_DELAY_MS): ShoppingListsApi {
  return {
    async listLists(fridgeId) {
      if (delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
      return (listsByFridge.get(fridgeId) ?? []).map((list) => ({ ...list }));
    },
  };
}
