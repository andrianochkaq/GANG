import { z } from 'zod';

import { isActivityLevel, isWeightGoal } from '../features/calories/calorieGoals';
import { toAuthApiError } from './authErrors';
import type {
  CalorieSettings,
  CalorieSettingsApi,
  CalorieSettingsPatch,
} from './calorieSettingsTypes';
import { apiClient } from './client';

export const CALORIE_SETTINGS_PATH = '/api/me/profile/';

// DRF sends a decimal (weight_kg) as a string, so a number may arrive as either.
const optionalNumberSchema = z
  .union([z.number(), z.string()])
  .nullable()
  .optional()
  .transform((value) => {
    if (value === null || value === undefined || value === '') {
      return null;
    }
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  });

const calorieSettingsSchema = z.object({
  is_calories_enabled: z.boolean(),
  calories_mode: z.string(),
  gender: z.string().nullable().optional(),
  weight_kg: optionalNumberSchema,
  height_cm: optionalNumberSchema,
  birth_year: optionalNumberSchema,
  activity_level: z.string().nullable().optional(),
  goal: z.string().nullable().optional(),
  kcal_goal: optionalNumberSchema,
  protein_goal_g: optionalNumberSchema,
  fat_goal_g: optionalNumberSchema,
  carbs_goal_g: optionalNumberSchema,
});

export function toCalorieSettings(data: unknown): CalorieSettings {
  const parsed = calorieSettingsSchema.parse(data);
  return {
    isEnabled: parsed.is_calories_enabled,
    mode: parsed.calories_mode === 'automatic' ? 'automatic' : 'manual',
    sex: parsed.gender === 'male' || parsed.gender === 'female' ? parsed.gender : null,
    weightKg: parsed.weight_kg,
    heightCm: parsed.height_cm,
    birthYear: parsed.birth_year,
    activityLevel: isActivityLevel(parsed.activity_level) ? parsed.activity_level : null,
    goal: isWeightGoal(parsed.goal) ? parsed.goal : 'maintain',
    kcalGoal: parsed.kcal_goal,
    proteinGoalG: parsed.protein_goal_g,
    fatGoalG: parsed.fat_goal_g,
    carbsGoalG: parsed.carbs_goal_g,
  };
}

// The API's snake_case names for the fields of a patch.
const REQUEST_FIELDS: Record<keyof CalorieSettingsPatch, string> = {
  isEnabled: 'is_calories_enabled',
  mode: 'calories_mode',
  weightKg: 'weight_kg',
  heightCm: 'height_cm',
  birthYear: 'birth_year',
  activityLevel: 'activity_level',
  goal: 'goal',
  kcalGoal: 'kcal_goal',
  proteinGoalG: 'protein_goal_g',
  fatGoalG: 'fat_goal_g',
  carbsGoalG: 'carbs_goal_g',
};

// PATCH only sends the fields that changed, in the API's snake_case.
export function toCalorieSettingsRequestBody(patch: CalorieSettingsPatch): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  (Object.keys(REQUEST_FIELDS) as Array<keyof CalorieSettingsPatch>).forEach((key) => {
    if (patch[key] !== undefined) {
      body[REQUEST_FIELDS[key]] = patch[key];
    }
  });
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
