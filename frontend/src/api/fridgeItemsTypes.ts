// A product in a fridge (GET /api/fridges/<id>/items/, FC-302).
export const PRODUCT_UNITS = ['g', 'kg', 'ml', 'l', 'pcs', 'pack'] as const;
export type ProductUnit = (typeof PRODUCT_UNITS)[number];

export function isProductUnit(value: string): value is ProductUnit {
  return (PRODUCT_UNITS as readonly string[]).includes(value);
}

export type FridgeItem = {
  id: string;
  name: string;
  catalogProduct: string | null;
  // Category slug (backend Category.slug).
  category: string;
  quantity: number;
  unit: ProductUnit;
  // ISO dates (YYYY-MM-DD), or null when not set.
  expiresAt: string | null;
  openedAt: string | null;
  // The user id of whoever added it; null when that account is gone.
  addedBy: string | null;
  // Their name (or nickname); empty when that account is gone (FC-705).
  addedByName: string;
  // Who changed the quantity last, from the stock history; null without
  // history or when that account is gone.
  lastChangedBy: string | null;
  lastChangedByName: string;
  // ISO date-time of that change; null without history.
  lastChangedAt: string | null;
  createdAt: string;
};

export type NewFridgeItem = {
  name: string;
  quantity: number;
  unit: ProductUnit;
  catalogProduct?: string | null;
  category?: string | null;
  expiresAt?: string | null;
  openedAt?: string | null;
};

// The unit cannot change (FridgeItemUpdateSerializer).
export type FridgeItemPatch = Partial<
  Pick<FridgeItem, 'name' | 'category' | 'quantity' | 'expiresAt'>
>;

// Why stock changed (StockReason on the backend); the history keeps it.
export const STOCK_REASONS = ['manual', 'calories', 'recipe', 'receipt', 'shopping'] as const;
export type StockReason = (typeof STOCK_REASONS)[number];

export type ConsumeResult = { removed: boolean; item: FridgeItem | null };

// One line of a write-off: how much to take out of one item. `unit` may be
// any unit that converts to the item's own (g and kg, ml and l).
export type WriteOffLineInput = { item: string; amount: number; unit?: ProductUnit };

export type WriteOffReason = Extract<StockReason, 'recipe' | 'calories' | 'manual'>;

// What a write-off took out (in each item's own unit); it can be undone
// until `undoUntil` (10 seconds).
export type WriteOff = {
  id: string;
  undoUntil: string;
  lines: {
    item: string;
    name: string;
    quantity: number;
    unit: ProductUnit;
    isItemRemoved: boolean;
  }[];
};

// What one change did (FridgeActivitySerializer.kind): a new item, more,
// less, or nothing left.
export const ACTIVITY_KINDS = ['added', 'increased', 'decreased', 'removed'] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

// One change of a quantity in the fridge (GET activity/, FC-705). `itemId`
// is null once the item is removed; `itemName` and `unit` still tell what it was.
export type FridgeActivity = {
  id: string;
  itemId: string | null;
  itemName: string;
  unit: ProductUnit;
  // Signed: what came in (+) or went out (−), in `unit`.
  delta: number;
  quantityAfter: number;
  reason: StockReason;
  kind: ActivityKind;
  // null when that account is gone; then `userName` is empty.
  userId: string | null;
  userName: string;
  at: string;
};

// ACTIVITY_LIMIT on the backend.
export const ACTIVITY_LIMIT = 50;

export interface FridgeItemsApi {
  listItems(fridgeId: string): Promise<FridgeItem[]>;
  addItem(fridgeId: string, item: NewFridgeItem): Promise<FridgeItem>;
  // All of them or none (POST items/bulk/, up to MAX_BULK_ITEMS).
  addItems(fridgeId: string, items: NewFridgeItem[], reason: StockReason): Promise<FridgeItem[]>;
  updateItem(fridgeId: string, itemId: string, patch: FridgeItemPatch): Promise<FridgeItem>;
  consumeItem(fridgeId: string, itemId: string, amount: number): Promise<ConsumeResult>;
  deleteItem(fridgeId: string, itemId: string): Promise<void>;
  // Up to 50 items, the most urgent first (GET items/use-first/).
  listUseFirst(fridgeId: string): Promise<FridgeItem[]>;
  // Several items at once, all of them or none (POST write-off/, FC-505).
  writeOff(fridgeId: string, lines: WriteOffLineInput[], reason: WriteOffReason): Promise<WriteOff>;
  // Puts everything back; gives the items as they are after it.
  undoWriteOff(fridgeId: string, writeOffId: string): Promise<FridgeItem[]>;
  // The last ACTIVITY_LIMIT changes of quantities, the newest first (FC-705).
  listActivity(fridgeId: string): Promise<FridgeActivity[]>;
}

// NAME_MAX_LENGTH and the quantity field of the products serializers.
export const ITEM_NAME_MAX_LENGTH = 120;
export const MIN_ITEM_QUANTITY = 0.001;
export const MAX_ITEM_QUANTITY = 9_999_999;
// FridgeItemBulkSerializer max_length.
export const MAX_BULK_ITEMS = 100;
