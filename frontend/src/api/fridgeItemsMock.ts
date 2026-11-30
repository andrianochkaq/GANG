import { AuthApiError } from './authErrors';
import type {
  ActivityKind,
  FridgeActivity,
  FridgeItem,
  FridgeItemsApi,
  NewFridgeItem,
  ProductUnit,
  StockReason,
  WriteOff,
} from './fridgeItemsTypes';
import { ACTIVITY_LIMIT } from './fridgeItemsTypes';

// In-memory stand-in for /api/fridges/<id>/items/, switched on with
// VITE_AUTH_MOCK=true. Rows are kept per fridge.
const RESPONSE_DELAY_MS = 200;

let itemsByFridge = new Map<string, FridgeItem[]>();
// Every quantity change, the newest first, as the backend's StockMovement.
let activityByFridge = new Map<string, FridgeActivity[]>();
// Who makes the changes here: the mock has one signed-in user.
export const MOCK_USER = { id: 'mock-user', name: 'Demo' };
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

export function resetFridgeItemsMock(
  seed: Record<string, FridgeItem[]> = {},
  activity: Record<string, FridgeActivity[]> = {},
): void {
  writeOffs = new Map();
  itemsByFridge = new Map(
    Object.entries(seed).map(([id, list]) => [id, list.map((row) => ({ ...row }))]),
  );
  activityByFridge = new Map(
    Object.entries(activity).map(([id, list]) => [id, list.map((row) => ({ ...row }))]),
  );
}

function kindOf(delta: number, after: number): ActivityKind {
  if (after === 0) return 'removed';
  if (delta > 0 && after === delta) return 'added';
  return delta > 0 ? 'increased' : 'decreased';
}

// Logs one change and stamps the item as last changed by the mock user;
// gives the item as it is after the change.
function logChange(
  fridgeId: string,
  item: FridgeItem,
  after: number,
  reason: StockReason = 'manual',
): FridgeItem {
  const delta = Math.round((after - item.quantity) * 1000) / 1000;
  const at = new Date().toISOString();
  const entry: FridgeActivity = {
    id: newId(),
    itemId: after === 0 ? null : item.id,
    itemName: item.name,
    unit: item.unit,
    delta,
    quantityAfter: after,
    reason,
    kind: kindOf(delta, after),
    userId: MOCK_USER.id,
    userName: MOCK_USER.name,
    at,
  };
  activityByFridge.set(fridgeId, [entry, ...(activityByFridge.get(fridgeId) ?? [])]);
  return {
    ...item,
    quantity: after,
    lastChangedBy: MOCK_USER.id,
    lastChangedByName: MOCK_USER.name,
    lastChangedAt: at,
  };
}

function addRow(fridgeId: string, item: NewFridgeItem, reason?: StockReason): FridgeItem {
  const blank: FridgeItem = {
    id: newId(),
    name: item.name,
    catalogProduct: item.catalogProduct ?? null,
    category: item.category ?? 'other',
    quantity: item.quantity,
    unit: item.unit,
    expiresAt: item.expiresAt ?? null,
    openedAt: item.openedAt ?? null,
    addedBy: MOCK_USER.id,
    addedByName: MOCK_USER.name,
    lastChangedBy: null,
    lastChangedByName: '',
    lastChangedAt: null,
    createdAt: new Date().toISOString(),
  };
  const row = logChange(fridgeId, { ...blank, quantity: 0 }, item.quantity, reason);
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
    async addItems(fridgeId, items, reason) {
      await wait(delayMs);
      return items.map((item) => addRow(fridgeId, item, reason));
    },
    async updateItem(fridgeId, itemId, patch) {
      await wait(delayMs);
      const current = find(fridgeId, itemId);
      const { quantity, ...rest } = patch;
      let updated = { ...current, ...rest };
      // Only a quantity change goes to the history, as on the backend.
      if (quantity !== undefined && quantity !== current.quantity) {
        updated = logChange(fridgeId, updated, quantity);
      }
      itemsByFridge.set(
        fridgeId,
        rows(fridgeId).map((row) => (row.id === itemId ? updated : row)),
      );
      return { ...updated };
    },
    async consumeItem(fridgeId, itemId, amount) {
      await wait(delayMs);
      const item = find(fridgeId, itemId);
      const left = Math.max(Math.round((item.quantity - amount) * 1000) / 1000, 0);
      const updated = logChange(fridgeId, item, left);
      if (left === 0) {
        itemsByFridge.set(
          fridgeId,
          rows(fridgeId).filter((row) => row.id !== itemId),
        );
        return { removed: true, item: null };
      }
      itemsByFridge.set(
        fridgeId,
        rows(fridgeId).map((row) => (row.id === itemId ? updated : row)),
      );
      return { removed: false, item: { ...updated } };
    },
    async deleteItem(fridgeId, itemId) {
      await wait(delayMs);
      logChange(fridgeId, find(fridgeId, itemId), 0);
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
    async writeOff(fridgeId, lines, reason) {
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
      // The history only once the whole write-off is valid (all or none).
      for (const line of done) {
        const item = before.find((row) => row.id === line.item) as FridgeItem;
        const left = Math.round((item.quantity - line.quantity) * 1000) / 1000;
        const changed = logChange(fridgeId, item, left, reason);
        if (left > 0) {
          itemsByFridge.set(
            fridgeId,
            rows(fridgeId).map((row) => (row.id === item.id ? changed : row)),
          );
        }
      }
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
      // Each item put back is a change of its own, as on the backend.
      const now = rows(fridgeId);
      const restored = record.before.map((row) => {
        const current = now.find((left) => left.id === row.id) ?? { ...row, quantity: 0 };
        return current.quantity === row.quantity
          ? row
          : logChange(fridgeId, current, row.quantity, 'manual');
      });
      itemsByFridge.set(fridgeId, restored);
      return restored.map((row) => ({ ...row }));
    },
    async listActivity(fridgeId) {
      await wait(delayMs);
      return (activityByFridge.get(fridgeId) ?? [])
        .slice(0, ACTIVITY_LIMIT)
        .map((row) => ({ ...row }));
    },
  };
}
