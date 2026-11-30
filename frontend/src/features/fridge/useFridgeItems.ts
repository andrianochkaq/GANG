import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { fridgeItemsApi } from '../../api/fridgeItems';
import type { FridgeItem, FridgeItemPatch, NewFridgeItem } from '../../api/fridgeItemsTypes';
import { fridgeQueryKey } from '../fridges/useFridges';

export function fridgeItemsKey(fridgeId: string) {
  return fridgeQueryKey(fridgeId, 'items');
}

export function fridgeActivityKey(fridgeId: string) {
  return fridgeQueryKey(fridgeId, 'activity');
}

// In a shared fridge another member's change shows here within this time
// while the screen is open (FC-707), as the shopping list does.
export const FRIDGE_POLL_MS = 10_000;

// Everything in the fridge. Each change below shows at once in this cache
// and is checked against the backend afterwards, so a reload shows the same.
// `isShared` polls, so what other members change shows without a reload.
export function useFridgeItems(fridgeId: string | undefined, { isShared = false } = {}) {
  return useQuery({
    queryKey: fridgeItemsKey(fridgeId ?? 'none'),
    queryFn: () => fridgeItemsApi.listItems(fridgeId as string),
    enabled: Boolean(fridgeId),
    refetchInterval: isShared ? FRIDGE_POLL_MS : false,
  });
}

// The last 50 changes of the fridge, the newest first (FC-705, FC-707).
export function useFridgeActivity(fridgeId: string | undefined) {
  return useQuery({
    queryKey: fridgeActivityKey(fridgeId ?? 'none'),
    queryFn: () => fridgeItemsApi.listActivity(fridgeId as string),
    enabled: Boolean(fridgeId),
    refetchInterval: FRIDGE_POLL_MS,
  });
}

type Snapshot = { previous?: FridgeItem[] };

function useOptimistic(fridgeId: string) {
  const queryClient = useQueryClient();
  const key = fridgeItemsKey(fridgeId);
  return {
    async apply(change: (items: FridgeItem[]) => FridgeItem[]): Promise<Snapshot> {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<FridgeItem[]>(key);
      if (previous) {
        queryClient.setQueryData<FridgeItem[]>(key, change(previous));
      }
      return { previous };
    },
    rollback(snapshot: Snapshot | undefined) {
      if (snapshot?.previous) {
        queryClient.setQueryData(key, snapshot.previous);
      }
    },
    set(change: (items: FridgeItem[]) => FridgeItem[]) {
      queryClient.setQueryData<FridgeItem[]>(key, (items) => (items ? change(items) : items));
    },
    refresh() {
      // The fridge list shows product counts too.
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: ['fridges'] });
      void queryClient.invalidateQueries({ queryKey: fridgeQueryKey(fridgeId, 'use-first') });
      void queryClient.invalidateQueries({ queryKey: fridgeActivityKey(fridgeId) });
    },
  };
}

function replaceItem(items: FridgeItem[], item: FridgeItem): FridgeItem[] {
  return items.some((row) => row.id === item.id)
    ? items.map((row) => (row.id === item.id ? item : row))
    : [...items, item];
}

function withoutItem(items: FridgeItem[], itemId: string): FridgeItem[] {
  return items.filter((row) => row.id !== itemId);
}

function round(quantity: number): number {
  return Math.round(quantity * 1000) / 1000;
}

// + on the stepper and the edit form: the new amount left.
export function useUpdateItem(fridgeId: string) {
  const cache = useOptimistic(fridgeId);
  return useMutation({
    mutationFn: ({ itemId, patch }: { itemId: string; patch: FridgeItemPatch }) =>
      fridgeItemsApi.updateItem(fridgeId, itemId, patch),
    onMutate: ({ itemId, patch }) =>
      cache.apply((items) => items.map((row) => (row.id === itemId ? { ...row, ...patch } : row))),
    onError: (_error, _variables, snapshot) => cache.rollback(snapshot),
    onSuccess: (item) => cache.set((items) => replaceItem(items, item)),
    onSettled: () => cache.refresh(),
  });
}

// − on the stepper: takes an amount out; the backend removes an item used up.
export function useConsumeItem(fridgeId: string) {
  const cache = useOptimistic(fridgeId);
  return useMutation({
    mutationFn: ({ item, amount }: { item: FridgeItem; amount: number }) =>
      fridgeItemsApi.consumeItem(fridgeId, item.id, amount),
    onMutate: ({ item, amount }) => {
      const left = round(item.quantity - amount);
      return cache.apply((items) =>
        left <= 0
          ? withoutItem(items, item.id)
          : items.map((row) => (row.id === item.id ? { ...row, quantity: left } : row)),
      );
    },
    onError: (_error, _variables, snapshot) => cache.rollback(snapshot),
    onSuccess: (result, { item }) =>
      cache.set((items) =>
        result.item ? replaceItem(items, result.item) : withoutItem(items, item.id),
      ),
    onSettled: () => cache.refresh(),
  });
}

export function useDeleteItem(fridgeId: string) {
  const cache = useOptimistic(fridgeId);
  return useMutation({
    mutationFn: (item: FridgeItem) => fridgeItemsApi.deleteItem(fridgeId, item.id),
    onMutate: (item) => cache.apply((items) => withoutItem(items, item.id)),
    onError: (_error, _item, snapshot) => cache.rollback(snapshot),
    onSettled: () => cache.refresh(),
  });
}

export function useAddItem(fridgeId: string) {
  const cache = useOptimistic(fridgeId);
  return useMutation({
    mutationFn: (item: NewFridgeItem) => fridgeItemsApi.addItem(fridgeId, item),
    // The backend may raise an item that was there instead of adding a row.
    onSuccess: (item) => cache.set((items) => replaceItem(items, item)),
    onSettled: () => cache.refresh(),
  });
}

// Undo: adds the removed item back with everything it had, quantity included.
export function toRestoredItem(item: FridgeItem): NewFridgeItem {
  return {
    name: item.name,
    quantity: item.quantity,
    unit: item.unit,
    catalogProduct: item.catalogProduct,
    category: item.category,
    expiresAt: item.expiresAt,
    openedAt: item.openedAt,
  };
}
