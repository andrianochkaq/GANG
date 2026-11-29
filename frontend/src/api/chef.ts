import { isAuthMockEnabled } from './auth';
import { httpChefApi } from './chefHttp';
import { createMockChefApi } from './chefMock';
import type { ChefApi } from './chefTypes';

// VITE_AUTH_MOCK=true runs the AI Chef without the backend.
export const chefApi: ChefApi = isAuthMockEnabled(import.meta.env.VITE_AUTH_MOCK)
  ? createMockChefApi()
  : httpChefApi;
