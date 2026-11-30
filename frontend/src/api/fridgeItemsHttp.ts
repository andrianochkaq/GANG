import { z } from 'zod';

import { toAuthApiError } from './authErrors';
import { apiClient } from './client';
import type {
  ConsumeResult,
  FridgeActivity,
  FridgeItem,
  ProductUnit,
  WriteOff,
  FridgeItemPatch,
  FridgeItemsApi,
  NewFridgeItem,
} from './fridgeItemsTypes';
import { ACTIVITY_KINDS, STOCK_REASONS, isProductUnit } from './fridgeItemsTypes';
import { fridgePath } from './fridgesHttp';

export function itemsPath(fridgeId: string): string {
  return `${fridgePath(fridgeId)}items/`;
}

export function writeOffPath(fridgeId: string): string {
  return `${fridgePath(fridgeId)}write-off/`;
}

export function activityPath(fridgeId: string): string {
  return `${fridgePath(fridgeId)}activity/`;
}

export function useFirstPath(fridgeId: string): string {
  return `${itemsPath(fridgeId)}use-first/`;
}

export function itemPath(fridgeId: string, itemId: string): string {
  return `${itemsPath(fridgeId)}${encodeURIComponent(itemId)}/`;
}

// The largest page the backend gives (FridgeItemCursorPagination.max_page_size).
const PAGE_SIZE = 200;

const itemSchema = z.object({
  id: z.string(),
  name: z.string(),
  catalog_product: z.string().nullable(),
  category: z.string().nullable(),
  // DecimalField comes as a string ("400.000").
  quantity: z.union([z.string(), z.number()]).transform(Number),
  unit: z.string().transform((value) => (isProductUnit(value) ? value : 'pcs')),
  expires_at: z.string().nullable(),
  opened_at: z.string().nullable(),
  added_by: z.string().nullable(),
  // Who added and changed it (FC-705); optional, so a row without them still reads.
  added_by_name: z.string().nullish(),
  last_changed_by: z.string().nullish(),
  last_changed_by_name: z.string().nullish(),
  last_changed_at: z.string().nullish(),
  created_at: z.string(),
});

export function toFridgeItem(data: unknown): FridgeItem {
  const row = itemSchema.parse(data);
  return {
    id: row.id,
    name: row.name,
    catalogProduct: row.catalog_product,
    category: row.category ?? 'other',
    quantity: row.quantity,
    unit: row.unit,
    expiresAt: row.expires_at,
    openedAt: row.opened_at,
    addedBy: row.added_by,
    addedByName: row.added_by_name ?? '',
    lastChangedBy: row.last_changed_by ?? null,
    lastChangedByName: row.last_changed_by_name ?? '',
    lastChangedAt: row.last_changed_at ?? null,
    createdAt: row.created_at,
  };
}

const activitySchema = z.object({
  id: z.string(),
  item: z.string().nullable(),
  item_name: z.string(),
  unit: z.string().transform((value) => (isProductUnit(value) ? value : 'pcs')),
  // DecimalFields come as strings ("-100.000").
  delta: z.union([z.string(), z.number()]).transform(Number),
  quantity_after: z.union([z.string(), z.number()]).transform(Number),
  reason: z.enum(STOCK_REASONS).catch('manual'),
  kind: z.enum(ACTIVITY_KINDS),
  user: z.string().nullable(),
  user_name: z.string(),
  at: z.string(),
});

export function toFridgeActivity(data: unknown): FridgeActivity {
  const row = activitySchema.parse(data);
  return {
    id: row.id,
    itemId: row.item,
    itemName: row.item_name,
    unit: row.unit,
    delta: row.delta,
    quantityAfter: row.quantity_after,
    reason: row.reason,
    kind: row.kind,
    userId: row.user,
    userName: row.user_name,
    at: row.at,
  };
}

const pageSchema = z.object({ next: z.string().nullable(), results: z.array(z.unknown()) });

// Three decimals, as the backend stores them; no float noise like 0.30000000000000004.
export function toQuantityText(quantity: number): string {
  return String(Math.round(quantity * 1000) / 1000);
}

export function toNewItemBody(item: NewFridgeItem): Record<string, unknown> {
  const body: Record<string, unknown> = {
    name: item.name,
    quantity: toQuantityText(item.quantity),
    unit: item.unit,
  };
  if (item.catalogProduct) body.catalog_product = item.catalogProduct;
  if (item.category) body.category = item.category;
  if (item.expiresAt) body.expires_at = item.expiresAt;
  if (item.openedAt) body.opened_at = item.openedAt;
  return body;
}

export function toPatchBody(patch: FridgeItemPatch): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (patch.name !== undefined) body.name = patch.name;
  if (patch.category !== undefined) body.category = patch.category;
  if (patch.quantity !== undefined) body.quantity = toQuantityText(patch.quantity);
  if (patch.expiresAt !== undefined) body.expires_at = patch.expiresAt;
  return body;
}

async function call<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request();
  } catch (error) {
    throw toAuthApiError(error);
  }
}

export const httpFridgeItemsApi: FridgeItemsApi = {
  listItems(fridgeId) {
    return call(async () => {
      const items: FridgeItem[] = [];
      let url: string | null = itemsPath(fridgeId);
      let params: Record<string, unknown> | undefined = { page_size: PAGE_SIZE };
      // Cursor pages: follow `next` until the last one.
      while (url) {
        const response = await apiClient.get(url, { params });
        const page = pageSchema.parse(response.data);
        items.push(...page.results.map(toFridgeItem));
        url = page.next;
        params = undefined;
      }
      return items;
    });
  },
  addItem(fridgeId, item) {
    return call(async () => {
      const response = await apiClient.post(itemsPath(fridgeId), toNewItemBody(item));
      return toFridgeItem(response.data);
    });
  },
  addItems(fridgeId, items, reason) {
    return call(async () => {
      const response = await apiClient.post(`${itemsPath(fridgeId)}bulk/`, {
        reason,
        items: items.map(toNewItemBody),
      });
      const data = z.object({ items: z.array(z.unknown()) }).parse(response.data);
      return data.items.map(toFridgeItem);
    });
  },
  updateItem(fridgeId, itemId, patch) {
    return call(async () => {
      const response = await apiClient.patch(itemPath(fridgeId, itemId), toPatchBody(patch));
      return toFridgeItem(response.data);
    });
  },
  consumeItem(fridgeId, itemId, amount) {
    return call(async (): Promise<ConsumeResult> => {
      const response = await apiClient.post(`${itemPath(fridgeId, itemId)}consume/`, {
        amount: toQuantityText(amount),
      });
      const data = z
        .object({ removed: z.boolean(), item: z.unknown().nullable() })
        .parse(response.data);
      return { removed: data.removed, item: data.item ? toFridgeItem(data.item) : null };
    });
  },
  deleteItem(fridgeId, itemId) {
    return call(async () => {
      await apiClient.delete(itemPath(fridgeId, itemId));
    });
  },
  listUseFirst(fridgeId) {
    return call(async () => {
      const response = await apiClient.get(useFirstPath(fridgeId));
      const data = z.object({ items: z.array(z.unknown()) }).parse(response.data);
      return data.items.map(toFridgeItem);
    });
  },
  writeOff(fridgeId, lines, reason) {
    return call(async () => {
      const response = await apiClient.post(writeOffPath(fridgeId), {
        reason,
        items: lines.map((line) => ({
          item: line.item,
          amount: toQuantityText(line.amount),
          ...(line.unit ? { unit: line.unit } : {}),
        })),
      });
      return toWriteOff(response.data);
    });
  },
  undoWriteOff(fridgeId, writeOffId) {
    return call(async () => {
      const response = await apiClient.post(
        `${writeOffPath(fridgeId)}${encodeURIComponent(writeOffId)}/undo/`,
      );
      const data = z.object({ items: z.array(z.unknown()) }).parse(response.data);
      return data.items.map(toFridgeItem);
    });
  },
  listActivity(fridgeId) {
    return call(async () => {
      const response = await apiClient.get(activityPath(fridgeId));
      const data = z.object({ activity: z.array(z.unknown()) }).parse(response.data);
      return data.activity.map(toFridgeActivity);
    });
  },
};

const writeOffSchema = z.object({
  id: z.string(),
  undo_until: z.string(),
  lines: z.array(
    z.object({
      item: z.string(),
      name: z.string(),
      quantity: z.union([z.string(), z.number()]).transform(Number),
      unit: z.string().refine(isProductUnit),
      is_item_removed: z.boolean(),
    }),
  ),
});

export function toWriteOff(data: unknown): WriteOff {
  const parsed = writeOffSchema.parse(data);
  return {
    id: parsed.id,
    undoUntil: parsed.undo_until,
    lines: parsed.lines.map((line) => ({
      item: line.item,
      name: line.name,
      quantity: line.quantity,
      unit: line.unit as ProductUnit,
      isItemRemoved: line.is_item_removed,
    })),
  };
}
