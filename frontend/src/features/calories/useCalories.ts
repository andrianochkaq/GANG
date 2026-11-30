import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { foodApi } from '../../api/food';
import type { NewFoodEntry } from '../../api/foodTypes';

export const FOOD_KEY = ['food'] as const;

export function getFoodSummaryKey(date: string) {
  return [...FOOD_KEY, 'summary', date] as const;
}

export function getFoodDayKey(date: string) {
  return [...FOOD_KEY, 'day', date] as const;
}

// The totals and goals of a day. gcTime 0 drops them with the protected
// area, so the next account never sees them (like the profile).
export function useFoodSummary(date: string) {
  return useQuery({
    queryKey: getFoodSummaryKey(date),
    queryFn: () => foodApi.getSummary(date),
    gcTime: 0,
  });
}

export function useFoodDay(date: string) {
  return useQuery({
    queryKey: getFoodDayKey(date),
    queryFn: () => foodApi.getDay(date),
    gcTime: 0,
  });
}

// An entry changes the totals, the meals and the log, so every food query is
// asked again; the ring and the bars follow without a reload.
export function useAddFood() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (entry: NewFoodEntry) => foodApi.addEntry(entry),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: FOOD_KEY }),
  });
}

export function useRemoveFood() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (entryId: string) => foodApi.removeEntry(entryId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: FOOD_KEY }),
  });
}
