import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { waterApi } from '../../api/water';
import type { WaterSettings, WaterSettingsPatch, WaterStatus } from '../../api/waterTypes';
import {
  addWaterToStatus,
  changeStatusGoal,
  getEffectiveGoalMl,
  removeWaterFromStatus,
} from './waterStatus';

export const WATER_STATUS_KEY = ['water', 'status'] as const;
export const WATER_SETTINGS_KEY = ['water', 'settings'] as const;

// The pace of the day moves with the clock, so «behind» is asked again.
export const WATER_POLL_MS = 60_000;

// The water settings. gcTime 0 drops them with the protected area, so the
// next account never sees them (like the profile).
export function useWaterSettings() {
  return useQuery({
    queryKey: WATER_SETTINGS_KEY,
    queryFn: () => waterApi.getSettings(),
    gcTime: 0,
  });
}

// Today's water. The page and the header button read this one query, so a
// drink shows in both at once.
export function useWaterStatus(isEnabled: boolean) {
  return useQuery({
    queryKey: WATER_STATUS_KEY,
    queryFn: () => waterApi.getStatus(),
    enabled: isEnabled,
    refetchInterval: WATER_POLL_MS,
    gcTime: 0,
  });
}

type StatusSnapshot = { previous?: WaterStatus };
type SettingsSnapshot = { previous?: WaterSettings };

// A drink is in the total before the backend answers; a failed request
// takes it back.
export function useAddWater() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (amountMl: number) => waterApi.addEntry(amountMl),
    onMutate: async (amountMl): Promise<StatusSnapshot> => {
      await queryClient.cancelQueries({ queryKey: WATER_STATUS_KEY });
      const previous = queryClient.getQueryData<WaterStatus>(WATER_STATUS_KEY);
      if (previous) {
        queryClient.setQueryData<WaterStatus>(
          WATER_STATUS_KEY,
          addWaterToStatus(previous, {
            id: `pending-${Date.now()}`,
            amountMl,
            loggedAt: new Date().toISOString(),
          }),
        );
      }
      return { previous };
    },
    onError: (_error, _amountMl, snapshot) => {
      if (snapshot?.previous) {
        queryClient.setQueryData(WATER_STATUS_KEY, snapshot.previous);
      }
    },
    onSuccess: (result) => queryClient.setQueryData(WATER_STATUS_KEY, result.status),
  });
}

// Takes a drink back: from the log row or from the undo action of the toast.
export function useRemoveWater() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (entryId: string) => waterApi.removeEntry(entryId),
    onMutate: async (entryId): Promise<StatusSnapshot> => {
      await queryClient.cancelQueries({ queryKey: WATER_STATUS_KEY });
      const previous = queryClient.getQueryData<WaterStatus>(WATER_STATUS_KEY);
      if (previous) {
        queryClient.setQueryData<WaterStatus>(
          WATER_STATUS_KEY,
          removeWaterFromStatus(previous, entryId),
        );
      }
      return { previous };
    },
    onError: (_error, _entryId, snapshot) => {
      if (snapshot?.previous) {
        queryClient.setQueryData(WATER_STATUS_KEY, snapshot.previous);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: WATER_STATUS_KEY });
    },
  });
}

// Settings save at once (no Save button). The switch for the header and the
// goal change in the cache first, so the header button and the goal on the
// page follow without waiting.
export function useUpdateWaterSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (patch: WaterSettingsPatch) => waterApi.updateSettings(patch),
    onMutate: async (patch): Promise<SettingsSnapshot> => {
      await queryClient.cancelQueries({ queryKey: WATER_SETTINGS_KEY });
      const previous = queryClient.getQueryData<WaterSettings>(WATER_SETTINGS_KEY);
      if (previous) {
        const next = { ...previous, ...patch };
        queryClient.setQueryData<WaterSettings>(WATER_SETTINGS_KEY, next);
        queryClient.setQueryData<WaterStatus | undefined>(WATER_STATUS_KEY, (status) =>
          status ? changeStatusGoal(status, getEffectiveGoalMl(next)) : status,
        );
      }
      return { previous };
    },
    onError: (_error, _patch, snapshot) => {
      if (snapshot?.previous) {
        queryClient.setQueryData(WATER_SETTINGS_KEY, snapshot.previous);
      }
    },
    onSuccess: (settings) => queryClient.setQueryData(WATER_SETTINGS_KEY, settings),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: WATER_STATUS_KEY });
    },
  });
}
