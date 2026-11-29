import { createMockFridgeItemsApi } from './fridgeItemsMock';
import type { FridgeItem } from './fridgeItemsTypes';
import type {
  ShoppingItem,
  ShoppingList,
  ShoppingListDetail,
  ShoppingListsApi,
} from './shoppingListsTypes';

// In-memory stand-in for /api/fridges/<id>/shopping-lists/, switched on
// with VITE_AUTH_MOCK=true. Lists are kept per fridge, items per list.
const RESPONSE_DELAY_MS = 200;

let listsByFridge = new Map<string, ShoppingList[]>();
let itemsByList = new Map<string, ShoppingItem[]>();
let nextId = 1;

// A list given without items keeps the counts it was given; once it has
// items (or gets some), the counts follow them.
export function resetShoppingListsMock(
  seed: Record<string, ShoppingList[]> = {},
  itemsSeed: Record<string, ShoppingItem[]> = {},
): void {
  listsByFridge = new Map(
    Object.entries(seed).map(([id, lists]) => [id, lists.map((list) => ({ ...list }))]),
  );
  itemsByList = new Map(
    Object.entries(itemsSeed).map(([id, items]) => [id, items.map((item) => ({ ...item }))]),
  );
  nextId = 1;
}

function wait(delayMs: number): Promise<void> {
  return delayMs > 0 ? new Promise((resolve) => setTimeout(resolve, delayMs)) : Promise.resolve();
}

function newId(): string {
  return `00000000-0000-4000-a000-${String(nextId++).padStart(12, '0')}`;
}

function listsOf(fridgeId: string): ShoppingList[] {
  return listsByFridge.get(fridgeId) ?? [];
}

function summaryOf(list: ShoppingList): ShoppingList {
  const items = itemsByList.get(list.id);
  if (!items) {
    return { ...list };
  }
  return {
    ...list,
    itemCount: items.length,
    boughtCount: items.filter((item) => item.isBought).length,
  };
}

function detailOf(list: ShoppingList): ShoppingListDetail {
  return {
    ...summaryOf(list),
    items: (itemsByList.get(list.id) ?? []).map((item) => ({ ...item })),
  };
}

function findList(fridgeId: string, listId: string): ShoppingList {
  const list = listsOf(fridgeId).find((row) => row.id === listId);
  if (!list) {
    throw new Error(`No list ${listId}`);
  }
  return list;
}

function findItem(listId: string, itemId: string): ShoppingItem {
  const item = (itemsByList.get(listId) ?? []).find((row) => row.id === itemId);
  if (!item) {
    throw new Error(`No item ${itemId}`);
  }
  return item;
}

function toListItem(source: Pick<FridgeItem, 'name' | 'catalogProduct' | 'quantity' | 'unit'>) {
  return (position: number): ShoppingItem => ({
    id: newId(),
    name: source.name,
    catalogProduct: source.catalogProduct,
    quantity: source.quantity,
    unit: source.unit,
    isBought: false,
    boughtBy: null,
    position,
    createdAt: new Date().toISOString(),
  });
}

export function createMockShoppingListsApi(delayMs = RESPONSE_DELAY_MS): ShoppingListsApi {
  const fridgeItems = createMockFridgeItemsApi(0);

  return {
    async listLists(fridgeId) {
      await wait(delayMs);
      return listsOf(fridgeId).map(summaryOf);
    },
    async getList(fridgeId, listId) {
      await wait(delayMs);
      return detailOf(findList(fridgeId, listId));
    },
    async createList(fridgeId, input) {
      await wait(delayMs);
      const list: ShoppingList = {
        id: newId(),
        name: input.name,
        isArchived: false,
        itemCount: 0,
        boughtCount: 0,
      };
      let items: ShoppingItem[] = [];
      if (input.start === 'use_first') {
        const urgent = await fridgeItems.listUseFirst(fridgeId);
        items = urgent.map((row, index) => toListItem(row)(index));
      } else if (input.start === 'copy' && input.copyFrom) {
        const source = itemsByList.get(findList(fridgeId, input.copyFrom).id) ?? [];
        items = source.map((row, index) => toListItem(row)(index));
      }
      listsByFridge.set(fridgeId, [...listsOf(fridgeId), list]);
      itemsByList.set(list.id, items);
      return detailOf(list);
    },
    async updateList(fridgeId, listId, patch) {
      await wait(delayMs);
      const updated = { ...findList(fridgeId, listId), ...patch };
      listsByFridge.set(
        fridgeId,
        listsOf(fridgeId).map((row) => (row.id === listId ? updated : row)),
      );
      return detailOf(updated);
    },
    async addItem(fridgeId, listId, input) {
      await wait(delayMs);
      findList(fridgeId, listId);
      const items = itemsByList.get(listId) ?? [];
      const item = toListItem({
        name: input.name,
        catalogProduct: input.catalogProduct ?? null,
        quantity: input.quantity,
        unit: input.unit,
      })(items.length);
      itemsByList.set(listId, [...items, item]);
      return { ...item };
    },
    async updateItem(fridgeId, listId, itemId, patch) {
      await wait(delayMs);
      findList(fridgeId, listId);
      const updated: ShoppingItem = {
        ...findItem(listId, itemId),
        isBought: patch.isBought,
        boughtBy: patch.isBought ? 'me' : null,
      };
      itemsByList.set(
        listId,
        (itemsByList.get(listId) ?? []).map((row) => (row.id === itemId ? updated : row)),
      );
      return { ...updated };
    },
    async deleteItem(fridgeId, listId, itemId) {
      await wait(delayMs);
      findList(fridgeId, listId);
      findItem(listId, itemId);
      itemsByList.set(
        listId,
        (itemsByList.get(listId) ?? []).filter((row) => row.id !== itemId),
      );
    },
    async moveBought(fridgeId, listId) {
      await wait(delayMs);
      findList(fridgeId, listId);
      const items = itemsByList.get(listId) ?? [];
      const bought = items.filter((item) => item.isBought);
      if (bought.length === 0) {
        throw new Error('Nothing bought');
      }
      const added: FridgeItem[] = [];
      for (const item of bought) {
        added.push(
          await fridgeItems.addItem(fridgeId, {
            name: item.name,
            quantity: item.quantity,
            unit: item.unit,
            catalogProduct: item.catalogProduct,
          }),
        );
      }
      itemsByList.set(
        listId,
        items.filter((item) => !item.isBought),
      );
      return added;
    },
  };
}
