import { z } from 'zod';

import { toAuthApiError } from './authErrors';
import { apiClient } from './client';
import { fridgePath } from './fridgesHttp';
import type { ShoppingList, ShoppingListsApi } from './shoppingListsTypes';

export function shoppingListsPath(fridgeId: string): string {
  return `${fridgePath(fridgeId)}shopping-lists/`;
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

export const httpShoppingListsApi: ShoppingListsApi = {
  async listLists(fridgeId) {
    try {
      // Not paginated (ShoppingListViewSet.pagination_class = None).
      const response = await apiClient.get(shoppingListsPath(fridgeId));
      return z.array(z.unknown()).parse(response.data).map(toShoppingList);
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
};
