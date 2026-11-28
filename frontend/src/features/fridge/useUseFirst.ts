import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { fridgeItemsApi } from '../../api/fridgeItems';
import type { FridgeItem } from '../../api/fridgeItemsTypes';
import { fridgeQueryKey } from '../fridges/useFridges';
import { daysUntil } from './productFormat';

// USE_FIRST_SOON_DAYS of services/use_first.py.
export const USE_FIRST_SOON_DAYS = 3;

// How many rows the home block shows (board Main3, FC-406).
export const USE_FIRST_HOME_LIMIT = 2;

export function useFirstKey(fridgeId: string) {
  return fridgeQueryKey(fridgeId, 'use-first');
}

// Urgent: expired, expiring within three days, or opened. The endpoint
// also returns the rest by age; those do not belong in this section.
export function isUrgent(item: FridgeItem, today = new Date()): boolean {
  if (item.openedAt) return true;
  return item.expiresAt !== null && daysUntil(item.expiresAt, today) <= USE_FIRST_SOON_DAYS;
}

// The urgent items in the order the endpoint returned them. With `current`
// (the fridge list), each row shows its latest amount and a removed item
// drops out at once, before the endpoint is asked again.
export function pickUseFirst(order: FridgeItem[], current?: FridgeItem[]): FridgeItem[] {
  const latest = current ? new Map(current.map((item) => [item.id, item])) : null;
  const rows = latest
    ? order.flatMap((item) => {
        const row = latest.get(item.id);
        return row ? [row] : [];
      })
    : order;
  return rows.filter((item) => isUrgent(item));
}

export function useUseFirst(fridgeId: string | undefined, current?: FridgeItem[]) {
  const query = useQuery({
    queryKey: useFirstKey(fridgeId ?? 'none'),
    queryFn: () => fridgeItemsApi.listUseFirst(fridgeId as string),
    enabled: Boolean(fridgeId),
  });
  const items = useMemo(
    () => (query.data ? pickUseFirst(query.data, current) : []),
    [query.data, current],
  );
  return { query, items };
}
