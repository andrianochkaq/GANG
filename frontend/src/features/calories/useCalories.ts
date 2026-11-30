import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { caloriesApi } from '../../api/calories';
import type { CaloriesSettings, FoodDay, FoodEntry, NewFoodEntry } from '../../api/caloriesTypes';
import { removeEntryFromDay } from './caloriesFormat';

export const CALORIES_SETTINGS_KEY = ['calories', 'settings'] as const;
const CALORIES_DAY_KEY = ['calories', 'day'] as const;

export function caloriesDayKey(date: string) {
  return [...CALORIES_DAY_KEY, date] as const;
}

// The calorie settings. The nav and the Profile switch read this one query,
// so turning the tracker off removes the tab at once. gcTime 0 drops it with
// the protected area, so the next account never sees it (like the profile).
export function useCaloriesSettings() {
  return useQuery({
    queryKey: CALORIES_SETTINGS_KEY,
    queryFn: () => caloriesApi.getSettings(),
    gcTime: 0,
  });
}

type SettingsSnapshot = { previous?: CaloriesSettings };

// Saves at once: the cache changes first (so the tab follows without waiting)
// and a failed request takes it back.
export function useUpdateCaloriesSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<CaloriesSettings>) => caloriesApi.updateSettings(patch),
    onMutate: async (patch): Promise<SettingsSnapshot> => {
      await queryClient.cancelQueries({ queryKey: CALORIES_SETTINGS_KEY });
      const previous = queryClient.getQueryData<CaloriesSettings>(CALORIES_SETTINGS_KEY);
      queryClient.setQueryData<CaloriesSettings>(CALORIES_SETTINGS_KEY, {
        ...(previous ?? { isEnabled: true }),
        ...patch,
      });
      return { previous };
    },
    onError: (_error, _patch, snapshot) => {
      if (snapshot?.previous) {
        queryClient.setQueryData(CALORIES_SETTINGS_KEY, snapshot.previous);
      }
    },
    onSuccess: (settings) => queryClient.setQueryData(CALORIES_SETTINGS_KEY, settings),
  });
}

// The entries and totals of one day.
export function useFoodDay(date: string, isEnabled: boolean) {
  return useQuery({
    queryKey: caloriesDayKey(date),
    queryFn: () => caloriesApi.getDay(date),
    enabled: isEnabled,
    gcTime: 0,
  });
}

// An added entry changes the totals, so every shown day is asked again; the
// rings and bars follow without a reload.
export function useAddFood() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (entry: NewFoodEntry) => caloriesApi.addEntry(entry),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CALORIES_DAY_KEY }),
  });
}

type DaySnapshot = { previous?: FoodDay; key: ReturnType<typeof caloriesDayKey> };

// A removed entry leaves the diary and the totals before the backend answers;
// a failed request puts it back.
export function useRemoveFood(date: string) {
  const queryClient = useQueryClient();
  const key = caloriesDayKey(date);
  return useMutation({
    mutationFn: (entry: FoodEntry) => caloriesApi.removeEntry(entry.id),
    onMutate: async (entry): Promise<DaySnapshot> => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<FoodDay>(key);
      if (previous) {
        queryClient.setQueryData<FoodDay>(key, removeEntryFromDay(previous, entry.id));
      }
      return { previous, key };
    },
    onError: (_error, _entry, snapshot) => {
      if (snapshot?.previous) {
        queryClient.setQueryData(snapshot.key, snapshot.previous);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: CALORIES_DAY_KEY });
    },
  });
}
