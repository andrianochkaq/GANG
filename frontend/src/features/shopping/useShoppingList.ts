import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { shoppingListsApi } from '../../api/shoppingLists';
import type {
  NewShoppingItem,
  NewShoppingList,
  ShoppingItem,
  ShoppingList,
  ShoppingListDetail,
  ShoppingListPatch,
} from '../../api/shoppingListsTypes';
import { fridgeQueryKey } from '../fridges/useFridges';
import { shoppingListsKey } from '../home/useShoppingLists';

// Another member's tick shows here within this time while the list is open
// (FC-402: 15 seconds; polling every 10 keeps a margin for a slow answer).
export const SHOPPING_POLL_MS = 10_000;

export function shoppingListKey(fridgeId: string, listId: string) {
  return fridgeQueryKey(fridgeId, 'shopping-list', listId);
}

// The lists of the fridge for the tabs, asked again every few seconds. It
// shares its cache with the home screen's count (useShoppingLists).
export function useLiveShoppingLists(fridgeId: string | undefined) {
  return useQuery({
    queryKey: shoppingListsKey(fridgeId ?? 'none'),
    queryFn: () => shoppingListsApi.listLists(fridgeId as string),
    enabled: Boolean(fridgeId),
    refetchInterval: SHOPPING_POLL_MS,
  });
}

// One list with its items, asked again every few seconds while it is open.
export function useShoppingListDetail(fridgeId: string | undefined, listId: string | undefined) {
  return useQuery({
    queryKey: shoppingListKey(fridgeId ?? 'none', listId ?? 'none'),
    queryFn: () => shoppingListsApi.getList(fridgeId as string, listId as string),
    enabled: Boolean(fridgeId && listId),
    refetchInterval: SHOPPING_POLL_MS,
  });
}

function useRefresh(fridgeId: string) {
  const queryClient = useQueryClient();
  return {
    lists() {
      void queryClient.invalidateQueries({ queryKey: shoppingListsKey(fridgeId) });
    },
    list(listId: string) {
      void queryClient.invalidateQueries({ queryKey: shoppingListKey(fridgeId, listId) });
    },
    // Moved items change the fridge: its products, counts and Use First.
    fridge() {
      void queryClient.invalidateQueries({ queryKey: fridgeQueryKey(fridgeId) });
      void queryClient.invalidateQueries({ queryKey: ['fridges'] });
    },
  };
}

type Snapshot = { previous?: ShoppingListDetail };

function useDetailCache(fridgeId: string, listId: string) {
  const queryClient = useQueryClient();
  const key = shoppingListKey(fridgeId, listId);
  return {
    async apply(change: (items: ShoppingItem[]) => ShoppingItem[]): Promise<Snapshot> {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<ShoppingListDetail>(key);
      if (previous) {
        queryClient.setQueryData<ShoppingListDetail>(key, {
          ...previous,
          items: change(previous.items),
        });
      }
      return { previous };
    },
    rollback(snapshot: Snapshot | undefined) {
      if (snapshot?.previous) {
        queryClient.setQueryData(key, snapshot.previous);
      }
    },
    set(change: (items: ShoppingItem[]) => ShoppingItem[]) {
      queryClient.setQueryData<ShoppingListDetail>(key, (detail) =>
        detail ? { ...detail, items: change(detail.items) } : detail,
      );
    },
  };
}

function replaceItem(items: ShoppingItem[], item: ShoppingItem): ShoppingItem[] {
  return items.some((row) => row.id === item.id)
    ? items.map((row) => (row.id === item.id ? item : row))
    : [...items, item];
}

// The checkbox: the line moves between the groups at once and is checked
// against the backend afterwards (the same for every member).
export function useToggleShoppingItem(fridgeId: string, listId: string) {
  const cache = useDetailCache(fridgeId, listId);
  const refresh = useRefresh(fridgeId);
  return useMutation({
    mutationFn: ({ item, isBought }: { item: ShoppingItem; isBought: boolean }) =>
      shoppingListsApi.updateItem(fridgeId, listId, item.id, { isBought }),
    onMutate: ({ item, isBought }) =>
      cache.apply((items) =>
        items.map((row) => (row.id === item.id ? { ...row, isBought } : row)),
      ),
    onError: (_error, _variables, snapshot) => cache.rollback(snapshot),
    onSuccess: (item) => cache.set((items) => replaceItem(items, item)),
    onSettled: () => {
      refresh.list(listId);
      refresh.lists();
    },
  });
}

export function useAddShoppingItem(fridgeId: string, listId: string) {
  const cache = useDetailCache(fridgeId, listId);
  const refresh = useRefresh(fridgeId);
  return useMutation({
    mutationFn: (item: NewShoppingItem) => shoppingListsApi.addItem(fridgeId, listId, item),
    onSuccess: (item) => cache.set((items) => replaceItem(items, item)),
    onSettled: () => {
      refresh.list(listId);
      refresh.lists();
    },
  });
}

function toSummary(detail: ShoppingListDetail): ShoppingList {
  return {
    id: detail.id,
    name: detail.name,
    isArchived: detail.isArchived,
    itemCount: detail.itemCount,
    boughtCount: detail.boughtCount,
  };
}

export function useCreateShoppingList(fridgeId: string) {
  const queryClient = useQueryClient();
  const refresh = useRefresh(fridgeId);
  return useMutation({
    mutationFn: (list: NewShoppingList) => shoppingListsApi.createList(fridgeId, list),
    onSuccess: (detail) => {
      queryClient.setQueryData(shoppingListKey(fridgeId, detail.id), detail);
      queryClient.setQueryData<ShoppingList[]>(shoppingListsKey(fridgeId), (lists) =>
        lists ? [...lists, toSummary(detail)] : lists,
      );
    },
    onSettled: () => refresh.lists(),
  });
}

// Rename, or delete (the backend archives: the list leaves the tabs).
export function useUpdateShoppingList(fridgeId: string) {
  const queryClient = useQueryClient();
  const refresh = useRefresh(fridgeId);
  return useMutation({
    mutationFn: ({ listId, patch }: { listId: string; patch: ShoppingListPatch }) =>
      shoppingListsApi.updateList(fridgeId, listId, patch),
    onSuccess: (detail) => {
      queryClient.setQueryData(shoppingListKey(fridgeId, detail.id), detail);
      queryClient.setQueryData<ShoppingList[]>(shoppingListsKey(fridgeId), (lists) =>
        lists?.map((list) => (list.id === detail.id ? toSummary(detail) : list)),
      );
    },
    onSettled: () => refresh.lists(),
  });
}

// «Перенести куплене в холодильник»: the bought lines leave the list and
// become products of the fridge.
export function useMoveBoughtItems(fridgeId: string, listId: string) {
  const refresh = useRefresh(fridgeId);
  return useMutation({
    mutationFn: () => shoppingListsApi.moveBought(fridgeId, listId),
    onSettled: () => {
      refresh.fridge();
      refresh.list(listId);
      refresh.lists();
    },
  });
}
