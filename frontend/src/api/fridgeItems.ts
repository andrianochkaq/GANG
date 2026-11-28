import { isAuthMockEnabled } from './auth';
import { httpFridgeItemsApi } from './fridgeItemsHttp';
import { createMockFridgeItemsApi } from './fridgeItemsMock';
import type { FridgeItemsApi } from './fridgeItemsTypes';

// VITE_AUTH_MOCK=true runs the fridge items without the backend.
export const fridgeItemsApi: FridgeItemsApi = isAuthMockEnabled(import.meta.env.VITE_AUTH_MOCK)
  ? createMockFridgeItemsApi()
  : httpFridgeItemsApi;
