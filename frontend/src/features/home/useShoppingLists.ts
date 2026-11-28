import { useQuery } from '@tanstack/react-query';

import { shoppingListsApi } from '../../api/shoppingLists';
import { fridgeQueryKey } from '../fridges/useFridges';

export function shoppingListsKey(fridgeId: string) {
  return fridgeQueryKey(fridgeId, 'shopping-lists');
}

// The lists of the current fridge; switching fridge asks again
// (fridgeQueryKey is cleared by useSelectFridge).
export function useShoppingLists(fridgeId: string | undefined) {
  return useQuery({
    queryKey: shoppingListsKey(fridgeId ?? 'none'),
    queryFn: () => shoppingListsApi.listLists(fridgeId as string),
    enabled: Boolean(fridgeId),
  });
}
