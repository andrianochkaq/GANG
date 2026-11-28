// A shopping list of a fridge as GET /api/fridges/<id>/shopping-lists/
// gives it (ShoppingListSerializer): how many items it has and how many
// of them are bought. FC-402 builds the lists themselves.
export type ShoppingList = {
  id: string;
  name: string;
  isArchived: boolean;
  itemCount: number;
  boughtCount: number;
};

export interface ShoppingListsApi {
  listLists(fridgeId: string): Promise<ShoppingList[]>;
}
