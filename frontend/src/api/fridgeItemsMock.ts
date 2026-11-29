import type { FridgeItem, FridgeItemsApi, NewFridgeItem } from './fridgeItemsTypes';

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

// The order of services/use_first.py: expired, expiring within three days
// (earliest first), opened, then the rest by the day they were added.
const SOON_DAYS = 3;

function isoInDays(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function tierOf(item: FridgeItem, today: string, soon: string): number {
  if (item.expiresAt && item.expiresAt < today) return 0;
  if (item.expiresAt && item.expiresAt <= soon) return 1;
  if (item.openedAt) return 2;
  return 3;
}

export function resetFridgeItemsMock(seed: Record<string, FridgeItem[]> = {}): void {
  itemsByFridge = new Map(
    Object.entries(seed).map(([id, list]) => [id, list.map((row) => ({ ...row }))]),
  );
}

function addRow(fridgeId: string, item: NewFridgeItem): FridgeItem {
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
      return addRow(fridgeId, item);
    },
    async addItems(fridgeId, items) {
      await wait(delayMs);
      return items.map((item) => addRow(fridgeId, item));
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
    async listUseFirst(fridgeId) {
      await wait(delayMs);
      const today = isoInDays(0);
      const soon = isoInDays(SOON_DAYS);
      const sortKey = (item: FridgeItem): [number, string, string] => {
        const tier = tierOf(item, today, soon);
        return [tier, tier <= 1 ? (item.expiresAt ?? '') : '', item.createdAt];
      };
      return rows(fridgeId)
        .map((row) => ({ ...row }))
        .sort((first, second) => {
          const [firstTier, firstDate, firstAdded] = sortKey(first);
          const [secondTier, secondDate, secondAdded] = sortKey(second);
          if (firstTier !== secondTier) return firstTier - secondTier;
          if (firstDate !== secondDate) return firstDate < secondDate ? -1 : 1;
          if (firstAdded !== secondAdded) return firstAdded < secondAdded ? -1 : 1;
          return 0;
        })
        .slice(0, 50);
    },
  };
}
