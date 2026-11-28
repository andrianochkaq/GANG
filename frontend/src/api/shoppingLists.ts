import { isAuthMockEnabled } from './auth';
import { httpShoppingListsApi } from './shoppingListsHttp';
import { createMockShoppingListsApi } from './shoppingListsMock';
import type { ShoppingListsApi } from './shoppingListsTypes';

// VITE_AUTH_MOCK=true runs the shopping lists without the backend.
export const shoppingListsApi: ShoppingListsApi = isAuthMockEnabled(import.meta.env.VITE_AUTH_MOCK)
  ? createMockShoppingListsApi()
  : httpShoppingListsApi;
