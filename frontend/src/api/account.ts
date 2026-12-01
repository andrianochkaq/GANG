import { httpAccountApi } from './accountHttp';
import { createMockAccountApi } from './accountMock';
import type { AccountApi } from './accountTypes';
import { isAuthMockEnabled } from './auth';

// VITE_AUTH_MOCK=true runs the account screen without the backend.
export const accountApi: AccountApi = isAuthMockEnabled(import.meta.env.VITE_AUTH_MOCK)
  ? createMockAccountApi()
  : httpAccountApi;
