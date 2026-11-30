import type { FridgeItem } from '../../api/fridgeItemsTypes';
import { findItem } from '../chef/cookedFormat';

export type LoggedFood = {
  name: string;
  // The catalog product, or null for a name typed by the person.
  catalogProduct: string | null;
};

// The fridge item that a logged food was taken from: the same catalog
// product first, then the same name (findItem). Among several, the one that
// spoils first. Items with nothing left are not offered.
export function findFridgeMatch(items: FridgeItem[], food: LoggedFood): FridgeItem | null {
  const available = items.filter((item) => item.quantity > 0);
  if (food.catalogProduct !== null) {
    const sameProduct = available
      .filter((item) => item.catalogProduct === food.catalogProduct)
      .sort((first, second) =>
        (first.expiresAt ?? '9999').localeCompare(second.expiresAt ?? '9999'),
      );
    if (sameProduct.length > 0) {
      return sameProduct[0];
    }
  }
  return findItem(food.name, available);
}
