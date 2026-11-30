import { isAuthMockEnabled } from './auth';
import { httpNotificationsApi } from './notificationsHttp';
import { createMockNotificationsApi } from './notificationsMock';
import type { NotificationsApi } from './notificationsTypes';

// VITE_AUTH_MOCK=true runs the notification settings without the backend.
export const notificationsApi: NotificationsApi = isAuthMockEnabled(import.meta.env.VITE_AUTH_MOCK)
  ? createMockNotificationsApi()
  : httpNotificationsApi;
