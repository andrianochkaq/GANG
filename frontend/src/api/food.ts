import { isAuthMockEnabled } from './auth';
import { httpFoodApi } from './foodHttp';
import { createMockFoodApi } from './foodMock';
import type { FoodApi } from './foodTypes';

// VITE_AUTH_MOCK=true runs the Calories tab without the backend.
export const foodApi: FoodApi = isAuthMockEnabled(import.meta.env.VITE_AUTH_MOCK)
  ? createMockFoodApi()
  : httpFoodApi;
