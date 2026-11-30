import { isAuthMockEnabled } from './auth';
import { httpCalorieSettingsApi } from './calorieSettingsHttp';
import { createMockCalorieSettingsApi } from './calorieSettingsMock';
import type { CalorieSettingsApi } from './calorieSettingsTypes';

// VITE_AUTH_MOCK=true runs the calorie settings without the backend.
export const calorieSettingsApi: CalorieSettingsApi = isAuthMockEnabled(
  import.meta.env.VITE_AUTH_MOCK,
)
  ? createMockCalorieSettingsApi()
  : httpCalorieSettingsApi;
