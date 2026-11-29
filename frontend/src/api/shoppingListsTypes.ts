import type { FridgeItem, ProductUnit } from './fridgeItemsTypes';

// A shopping list of a fridge as GET /api/fridges/<id>/shopping-lists/
// gives it (ShoppingListSerializer): how many items it has and how many
// of them are bought.
export type ShoppingList = {
  id: string;
  name: string;
  isArchived: boolean;
  itemCount: number;
  boughtCount: number;
};

// One line of a list (ShoppingItemSerializer).
export type ShoppingItem = {
  id: string;
  name: string;
  // Catalog link, or null for a name typed by hand.
  catalogProduct: string | null;
  quantity: number;
  unit: ProductUnit;
  isBought: boolean;
  // The user id of whoever ticked it off; null when not bought or the account is gone.
  boughtBy: string | null;
  position: number;
  createdAt: string;
};

// A list together with its items, in their order (ShoppingListDetailSerializer).
export type ShoppingListDetail = ShoppingList & { items: ShoppingItem[] };

export type NewShoppingItem = {
  name: string;
  quantity: number;
  unit: ProductUnit;
  catalogProduct?: string | null;
};

// How a new list starts (ShoppingListCreateSerializer): empty, from the
// items that run out first (Use First), or a copy of another list.
export const SHOPPING_LIST_STARTS = ['empty', 'use_first', 'copy'] as const;
export type ShoppingListStart = (typeof SHOPPING_LIST_STARTS)[number];

export type NewShoppingList = {
  name: string;
  start: ShoppingListStart;
  // Required when start is "copy".
  copyFrom?: string;
};

// The backend has no DELETE for lists: a list that is no longer needed is
// archived, and an archived list can only be read.
export type ShoppingListPatch = { name?: string; isArchived?: boolean };

export type ShoppingItemPatch = { isBought: boolean };

export interface ShoppingListsApi {
  listLists(fridgeId: string): Promise<ShoppingList[]>;
  getList(fridgeId: string, listId: string): Promise<ShoppingListDetail>;
  createList(fridgeId: string, list: NewShoppingList): Promise<ShoppingListDetail>;
  updateList(
    fridgeId: string,
    listId: string,
    patch: ShoppingListPatch,
  ): Promise<ShoppingListDetail>;
  addItem(fridgeId: string, listId: string, item: NewShoppingItem): Promise<ShoppingItem>;
  updateItem(
    fridgeId: string,
    listId: string,
    itemId: string,
    patch: ShoppingItemPatch,
  ): Promise<ShoppingItem>;
  deleteItem(fridgeId: string, listId: string, itemId: string): Promise<void>;
  // Puts the bought items into the fridge and takes them off the list;
  // gives back the fridge items they became.
  moveBought(fridgeId: string, listId: string): Promise<FridgeItem[]>;
}

// ShoppingListCreateSerializer.name and ShoppingItem.name on the backend.
export const LIST_NAME_MAX_LENGTH = 100;
