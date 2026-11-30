import { z } from 'zod';

import { toAuthApiError } from './authErrors';
import type {
  CalorieSettings,
  CalorieSettingsApi,
  CalorieSettingsPatch,
} from './calorieSettingsTypes';
import { apiClient } from './client';

export const CALORIE_SETTINGS_PATH = '/api/me/profile/';

const calorieSettingsSchema = z.object({
  is_calories_enabled: z.boolean(),
  calories_mode: z.string(),
});

export function toCalorieSettings(data: unknown): CalorieSettings {
  const parsed = calorieSettingsSchema.parse(data);
  return {
    isEnabled: parsed.is_calories_enabled,
    mode: parsed.calories_mode === 'automatic' ? 'automatic' : 'manual',
  };
}

// PATCH only sends the fields that changed, in the API's snake_case.
export function toCalorieSettingsRequestBody(patch: CalorieSettingsPatch): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (patch.isEnabled !== undefined) {
    body.is_calories_enabled = patch.isEnabled;
  }
  if (patch.mode !== undefined) {
    body.calories_mode = patch.mode;
  }
  return body;
}

export const httpCalorieSettingsApi: CalorieSettingsApi = {
  async getSettings() {
    try {
      const response = await apiClient.get(CALORIE_SETTINGS_PATH);
      return toCalorieSettings(response.data);
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
  async updateSettings(patch) {
    try {
      const response = await apiClient.patch(
        CALORIE_SETTINGS_PATH,
        toCalorieSettingsRequestBody(patch),
      );
      return toCalorieSettings(response.data);
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
};
