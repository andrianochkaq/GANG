import { isAuthMockEnabled } from './auth';
import { httpCaloriesApi } from './caloriesHttp';
import { createMockCaloriesApi } from './caloriesMock';
import type { CaloriesApi } from './caloriesTypes';

// VITE_AUTH_MOCK=true runs the Calories tab without the backend.
export const caloriesApi: CaloriesApi = isAuthMockEnabled(import.meta.env.VITE_AUTH_MOCK)
  ? createMockCaloriesApi()
  : httpCaloriesApi;
