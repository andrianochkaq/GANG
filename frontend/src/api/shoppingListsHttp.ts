import { z } from 'zod';

import { toAuthApiError } from './authErrors';
import { apiClient } from './client';
import { toFridgeItem, toQuantityText } from './fridgeItemsHttp';
import { isProductUnit } from './fridgeItemsTypes';
import { fridgePath } from './fridgesHttp';
import type {
  NewShoppingItem,
  NewShoppingList,
  ShoppingItem,
  ShoppingItemPatch,
  ShoppingList,
  ShoppingListDetail,
  ShoppingListPatch,
  ShoppingListsApi,
} from './shoppingListsTypes';

export function shoppingListsPath(fridgeId: string): string {
  return `${fridgePath(fridgeId)}shopping-lists/`;
}

export function shoppingListPath(fridgeId: string, listId: string): string {
  return `${shoppingListsPath(fridgeId)}${encodeURIComponent(listId)}/`;
}

export function shoppingItemsPath(fridgeId: string, listId: string): string {
  return `${shoppingListPath(fridgeId, listId)}items/`;
}

export function shoppingItemPath(fridgeId: string, listId: string, itemId: string): string {
  return `${shoppingItemsPath(fridgeId, listId)}${encodeURIComponent(itemId)}/`;
}

const listSchema = z.object({
  id: z.string(),
  name: z.string(),
  is_archived: z.boolean(),
  item_count: z.number(),
  bought_count: z.number(),
});

export function toShoppingList(data: unknown): ShoppingList {
  const list = listSchema.parse(data);
  return {
    id: list.id,
    name: list.name,
    isArchived: list.is_archived,
    itemCount: list.item_count,
    boughtCount: list.bought_count,
  };
}

const itemSchema = z.object({
  id: z.string(),
  name: z.string(),
  catalog_product: z.string().nullable(),
  // DecimalField comes as a string ("2.000").
  quantity: z.union([z.string(), z.number()]).transform(Number),
  unit: z.string().transform((value) => (isProductUnit(value) ? value : 'pcs')),
  is_bought: z.boolean(),
  bought_by: z.string().nullable(),
  position: z.number(),
  created_at: z.string(),
});

export function toShoppingItem(data: unknown): ShoppingItem {
  const item = itemSchema.parse(data);
  return {
    id: item.id,
    name: item.name,
    catalogProduct: item.catalog_product,
    quantity: item.quantity,
    unit: item.unit,
    isBought: item.is_bought,
    boughtBy: item.bought_by,
    position: item.position,
    createdAt: item.created_at,
  };
}

export function toShoppingListDetail(data: unknown): ShoppingListDetail {
  const { items } = z.object({ items: z.array(z.unknown()) }).parse(data);
  return { ...toShoppingList(data), items: items.map(toShoppingItem) };
}

export function toNewItemBody(item: NewShoppingItem): Record<string, unknown> {
  const body: Record<string, unknown> = {
    name: item.name,
    quantity: toQuantityText(item.quantity),
    unit: item.unit,
  };
  if (item.catalogProduct) body.catalog_product = item.catalogProduct;
  return body;
}

export function toNewListBody(list: NewShoppingList): Record<string, unknown> {
  const body: Record<string, unknown> = { name: list.name, start: list.start };
  if (list.start === 'copy' && list.copyFrom) body.copy_from = list.copyFrom;
  return body;
}

export function toListPatchBody(patch: ShoppingListPatch): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (patch.name !== undefined) body.name = patch.name;
  if (patch.isArchived !== undefined) body.is_archived = patch.isArchived;
  return body;
}

export function toItemPatchBody(patch: ShoppingItemPatch): Record<string, unknown> {
  return { is_bought: patch.isBought };
}

async function call<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request();
  } catch (error) {
    throw toAuthApiError(error);
  }
}

export const httpShoppingListsApi: ShoppingListsApi = {
  listLists(fridgeId) {
    // Not paginated (ShoppingListViewSet.pagination_class = None).
    return call(async () => {
      const response = await apiClient.get(shoppingListsPath(fridgeId));
      return z.array(z.unknown()).parse(response.data).map(toShoppingList);
    });
  },
  getList(fridgeId, listId) {
    return call(async () => {
      const response = await apiClient.get(shoppingListPath(fridgeId, listId));
      return toShoppingListDetail(response.data);
    });
  },
  createList(fridgeId, list) {
    return call(async () => {
      const response = await apiClient.post(shoppingListsPath(fridgeId), toNewListBody(list));
      return toShoppingListDetail(response.data);
    });
  },
  updateList(fridgeId, listId, patch) {
    return call(async () => {
      const response = await apiClient.patch(
        shoppingListPath(fridgeId, listId),
        toListPatchBody(patch),
      );
      return toShoppingListDetail(response.data);
    });
  },
  addItem(fridgeId, listId, item) {
    return call(async () => {
      const response = await apiClient.post(
        shoppingItemsPath(fridgeId, listId),
        toNewItemBody(item),
      );
      return toShoppingItem(response.data);
    });
  },
  updateItem(fridgeId, listId, itemId, patch) {
    return call(async () => {
      const response = await apiClient.patch(
        shoppingItemPath(fridgeId, listId, itemId),
        toItemPatchBody(patch),
      );
      return toShoppingItem(response.data);
    });
  },
  deleteItem(fridgeId, listId, itemId) {
    return call(async () => {
      await apiClient.delete(shoppingItemPath(fridgeId, listId, itemId));
    });
  },
  moveBought(fridgeId, listId) {
    return call(async () => {
      const response = await apiClient.post(`${shoppingListPath(fridgeId, listId)}move-bought/`);
      const { items } = z.object({ items: z.array(z.unknown()) }).parse(response.data);
      return items.map(toFridgeItem);
    });
  },
};
