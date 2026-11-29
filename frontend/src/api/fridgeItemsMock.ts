import { AuthApiError } from './authErrors';
import type {
  FridgeItem,
  FridgeItemsApi,
  NewFridgeItem,
  ProductUnit,
  WriteOff,
} from './fridgeItemsTypes';

// In-memory stand-in for /api/fridges/<id>/items/, switched on with
// VITE_AUTH_MOCK=true. Rows are kept per fridge.
const RESPONSE_DELAY_MS = 200;

let itemsByFridge = new Map<string, FridgeItem[]>();
let nextId = 1;
// Each write-off keeps the rows as they were, for undo.
let writeOffs = new Map<string, { fridgeId: string; before: FridgeItem[]; until: number }>();
const WRITE_OFF_UNDO_MS = 10_000;

// g and kg, ml and l convert; other pairs do not.
const UNIT_FACTORS: Partial<Record<ProductUnit, [string, number]>> = {
  g: ['mass', 1],
  kg: ['mass', 1000],
  ml: ['volume', 1],
  l: ['volume', 1000],
};

function convert(amount: number, from: ProductUnit, to: ProductUnit): number | null {
  if (from === to) return amount;
  const source = UNIT_FACTORS[from];
  const target = UNIT_FACTORS[to];
  if (!source || !target || source[0] !== target[0]) return null;
  return (amount * source[1]) / target[1];
}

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
  writeOffs = new Map();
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
    async writeOff(fridgeId, lines) {
      await wait(delayMs);
      const before = rows(fridgeId).map((row) => ({ ...row }));
      let next = rows(fridgeId).map((row) => ({ ...row }));
      const done: WriteOff['lines'] = [];
      lines.forEach((line, position) => {
        const item = next.find((row) => row.id === line.item);
        const field = `items.${position}`;
        if (!item) {
          throw new AuthApiError('item_not_found', { status: 400, detail: field });
        }
        const amount = convert(line.amount, line.unit ?? item.unit, item.unit);
        if (amount === null) {
          throw new AuthApiError('unit_conversion', { status: 400, detail: field });
        }
        const left = Math.round((item.quantity - amount) * 1000) / 1000;
        if (left < 0) {
          throw new AuthApiError('quantity_negative', { status: 400, detail: field });
        }
        done.push({
          item: item.id,
          name: item.name,
          quantity: Math.round(amount * 1000) / 1000,
          unit: item.unit,
          isItemRemoved: left === 0,
        });
        next =
          left === 0
            ? next.filter((row) => row.id !== item.id)
            : next.map((row) => (row.id === item.id ? { ...row, quantity: left } : row));
      });
      itemsByFridge.set(fridgeId, next);
      const id = newId();
      const until = Date.now() + WRITE_OFF_UNDO_MS;
      writeOffs.set(id, { fridgeId, before, until });
      return { id, undoUntil: new Date(until).toISOString(), lines: done };
    },
    async undoWriteOff(fridgeId, writeOffId) {
      await wait(delayMs);
      const record = writeOffs.get(writeOffId);
      if (!record || record.fridgeId !== fridgeId) {
        throw new AuthApiError('write_off_not_found', { status: 404 });
      }
      if (Date.now() > record.until) {
        throw new AuthApiError('write_off_undo_expired', { status: 400 });
      }
      writeOffs.delete(writeOffId);
      itemsByFridge.set(fridgeId, record.before);
      return record.before.map((row) => ({ ...row }));
    },
  };
}
