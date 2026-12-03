import { isAuthMockEnabled } from './auth';
import { httpMembersApi } from './membersHttp';
import { createMockMembersApi } from './membersMock';
import type { MembersApi } from './membersTypes';

// VITE_AUTH_MOCK=true runs the members screen without the backend.
export const membersApi: MembersApi = isAuthMockEnabled(import.meta.env.VITE_AUTH_MOCK)
  ? createMockMembersApi()
  : httpMembersApi;
