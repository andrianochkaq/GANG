import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { calorieSettingsApi } from '../../api/calorieSettings';
import type { CalorieSettings, CalorieSettingsPatch } from '../../api/calorieSettingsTypes';
import type { Profile } from '../../api/profileTypes';
import { PROFILE_QUERY_KEY } from '../onboarding/useProfile';

export const CALORIE_SETTINGS_KEY = ['calories', 'settings'] as const;

// gcTime 0 drops the settings with the protected area, so the next account
// never sees them (like the profile).
export function useCalorieSettings() {
  return useQuery({
    queryKey: CALORIE_SETTINGS_KEY,
    queryFn: () => calorieSettingsApi.getSettings(),
    gcTime: 0,
  });
}

type SettingsSnapshot = { previous?: CalorieSettings };

function setProfileCalories(
  profile: Profile | undefined,
  isEnabled: boolean,
): Profile | undefined {
  return profile ? { ...profile, caloriesEnabled: isEnabled } : profile;
}

// Saves at once: the switch moves before the backend answers and goes back
// if the request fails. The Calories tab follows through the profile cache.
export function useUpdateCalorieSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (patch: CalorieSettingsPatch) => calorieSettingsApi.updateSettings(patch),
    onMutate: async (patch): Promise<SettingsSnapshot> => {
      await queryClient.cancelQueries({ queryKey: CALORIE_SETTINGS_KEY });
      const previous = queryClient.getQueryData<CalorieSettings>(CALORIE_SETTINGS_KEY);
      if (previous) {
        const next = { ...previous, ...patch };
        queryClient.setQueryData<CalorieSettings>(CALORIE_SETTINGS_KEY, next);
        queryClient.setQueryData<Profile | undefined>(PROFILE_QUERY_KEY, (profile) =>
          setProfileCalories(profile, next.isEnabled),
        );
      }
      return { previous };
    },
    onError: (_error, _patch, snapshot) => {
      if (snapshot?.previous) {
        queryClient.setQueryData(CALORIE_SETTINGS_KEY, snapshot.previous);
        queryClient.setQueryData<Profile | undefined>(PROFILE_QUERY_KEY, (profile) =>
          setProfileCalories(profile, snapshot.previous?.isEnabled ?? true),
        );
      }
    },
    onSuccess: (settings) => {
      queryClient.setQueryData(CALORIE_SETTINGS_KEY, settings);
      queryClient.setQueryData<Profile | undefined>(PROFILE_QUERY_KEY, (profile) =>
        setProfileCalories(profile, settings.isEnabled),
      );
    },
  });
}
