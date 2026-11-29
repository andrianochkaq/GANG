import { isAuthMockEnabled } from './auth';
import { httpReceiptsApi } from './receiptsHttp';
import { createMockReceiptsApi } from './receiptsMock';
import type { ReceiptsApi } from './receiptsTypes';

// VITE_AUTH_MOCK=true runs the receipt upload without the backend.
export const receiptsApi: ReceiptsApi = isAuthMockEnabled(import.meta.env.VITE_AUTH_MOCK)
  ? createMockReceiptsApi()
  : httpReceiptsApi;
