import { z } from 'zod';

import { toAuthApiError } from './authErrors';
import { apiClient } from './client';
import type {
  NotificationSettings,
  NotificationSettingsPatch,
  NotificationsApi,
} from './notificationsTypes';

export const NOTIFICATION_SETTINGS_PATH = '/api/notifications/settings/';
export const PUSH_SUBSCRIPTIONS_PATH = '/api/notifications/push-subscriptions/';
export const VAPID_PUBLIC_KEY_PATH = '/api/notifications/vapid-public-key/';

const settingsSchema = z.object({
  is_web_push_enabled: z.boolean(),
  is_telegram_enabled: z.boolean(),
  is_telegram_available: z.boolean(),
  is_web_push_configured: z.boolean(),
  has_push_subscription: z.boolean(),
});

const vapidKeySchema = z.object({ public_key: z.string() });

export function toNotificationSettings(data: unknown): NotificationSettings {
  const parsed = settingsSchema.parse(data);
  return {
    isWebPushEnabled: parsed.is_web_push_enabled,
    isTelegramEnabled: parsed.is_telegram_enabled,
    isTelegramAvailable: parsed.is_telegram_available,
    isWebPushConfigured: parsed.is_web_push_configured,
    hasPushSubscription: parsed.has_push_subscription,
  };
}

// PATCH only sends the fields that changed, in the API's snake_case.
export function toNotificationSettingsBody(
  patch: NotificationSettingsPatch,
): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (patch.isWebPushEnabled !== undefined) {
    body.is_web_push_enabled = patch.isWebPushEnabled;
  }
  if (patch.isTelegramEnabled !== undefined) {
    body.is_telegram_enabled = patch.isTelegramEnabled;
  }
  return body;
}

export const httpNotificationsApi: NotificationsApi = {
  async getSettings() {
    try {
      const response = await apiClient.get(NOTIFICATION_SETTINGS_PATH);
      return toNotificationSettings(response.data);
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
  async updateSettings(patch) {
    try {
      const response = await apiClient.patch(
        NOTIFICATION_SETTINGS_PATH,
        toNotificationSettingsBody(patch),
      );
      return toNotificationSettings(response.data);
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
  async getVapidPublicKey() {
    try {
      const response = await apiClient.get(VAPID_PUBLIC_KEY_PATH);
      return vapidKeySchema.parse(response.data).public_key;
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
  async savePushSubscription(subscription) {
    try {
      await apiClient.post(PUSH_SUBSCRIPTIONS_PATH, {
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dhKey, auth: subscription.authKey },
      });
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
  async deletePushSubscription(endpoint) {
    try {
      await apiClient.delete(PUSH_SUBSCRIPTIONS_PATH, { data: { endpoint } });
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
};
