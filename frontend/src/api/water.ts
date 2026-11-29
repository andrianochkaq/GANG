import { isAuthMockEnabled } from './auth';
import { httpWaterApi } from './waterHttp';
import { createMockWaterApi } from './waterMock';
import type { WaterApi } from './waterTypes';

// VITE_AUTH_MOCK=true runs the water page without the backend.
export const waterApi: WaterApi = isAuthMockEnabled(import.meta.env.VITE_AUTH_MOCK)
  ? createMockWaterApi()
  : httpWaterApi;
