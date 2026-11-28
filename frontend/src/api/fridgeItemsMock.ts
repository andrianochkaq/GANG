import type { FridgeItem, FridgeItemsApi } from './fridgeItemsTypes';

// In-memory stand-in for /api/fridges/<id>/items/, switched on with
// VITE_AUTH_MOCK=true. Rows are kept per fridge.
const RESPONSE_DELAY_MS = 200;

let itemsByFridge = new Map<string, FridgeItem[]>();
let nextId = 1;

function wait(delayMs: number): Promise<void> {
  return delayMs > 0 ? new Promise((resolve) => setTimeout(resolve, delayMs)) : Promise.resolve();
}

function rows(fridgeId: string): FridgeItem[] {
  return itemsByFridge.get(fridgeId) ?? [];
}

function newId(): string {
  return `00000000-0000-4000-9000-${String(nextId++).padStart(12, '0')}`;
}

function byName(first: FridgeItem, second: FridgeItem) {
  return first.name.localeCompare(second.name, 'uk');
}

export function resetFridgeItemsMock(seed: Record<string, FridgeItem[]> = {}): void {
  itemsByFridge = new Map(
    Object.entries(seed).map(([id, list]) => [id, list.map((row) => ({ ...row }))]),
  );
}

export function createMockFridgeItemsApi(delayMs = RESPONSE_DELAY_MS): FridgeItemsApi {
  function find(fridgeId: string, itemId: string): FridgeItem {
    const item = rows(fridgeId).find((row) => row.id === itemId);
    if (!item) {
      throw new Error(`No item ${itemId}`);
    }
    return item;
  }

  return {
    async listItems(fridgeId) {
      await wait(delayMs);
      return rows(fridgeId)
        .map((row) => ({ ...row }))
        .sort(byName);
    },
    async addItem(fridgeId, item) {
      await wait(delayMs);
      const row: FridgeItem = {
        id: newId(),
        name: item.name,
        catalogProduct: item.catalogProduct ?? null,
        category: item.category ?? 'other',
        quantity: item.quantity,
        unit: item.unit,
        expiresAt: item.expiresAt ?? null,
        openedAt: item.openedAt ?? null,
        addedBy: null,
        createdAt: new Date().toISOString(),
      };
      itemsByFridge.set(fridgeId, [...rows(fridgeId), row]);
      return { ...row };
    },
    async updateItem(fridgeId, itemId, patch) {
      await wait(delayMs);
      const updated = { ...find(fridgeId, itemId), ...patch };
      itemsByFridge.set(
        fridgeId,
        rows(fridgeId).map((row) => (row.id === itemId ? updated : row)),
      );
      return { ...updated };
    },
    async consumeItem(fridgeId, itemId, amount) {
      await wait(delayMs);
      const item = find(fridgeId, itemId);
      const left = Math.round((item.quantity - amount) * 1000) / 1000;
      if (left <= 0) {
        itemsByFridge.set(
          fridgeId,
          rows(fridgeId).filter((row) => row.id !== itemId),
        );
        return { removed: true, item: null };
      }
      const updated = { ...item, quantity: left };
      itemsByFridge.set(
        fridgeId,
        rows(fridgeId).map((row) => (row.id === itemId ? updated : row)),
      );
      return { removed: false, item: { ...updated } };
    },
    async deleteItem(fridgeId, itemId) {
      await wait(delayMs);
      find(fridgeId, itemId);
      itemsByFridge.set(
        fridgeId,
        rows(fridgeId).filter((row) => row.id !== itemId),
      );
    },
  };
}
