import { isAuthMockEnabled } from './auth';
import { httpInvitesApi } from './invitesHttp';
import { createMockInvitesApi } from './invitesMock';
import type { InvitesApi } from './invitesTypes';

// VITE_AUTH_MOCK=true runs the join screen without the backend.
export const invitesApi: InvitesApi = isAuthMockEnabled(import.meta.env.VITE_AUTH_MOCK)
  ? createMockInvitesApi()
  : httpInvitesApi;
