import type { NotificationSettings, NotificationsApi } from './notificationsTypes';

const RESPONSE_DELAY_MS = 300;
// Not a real VAPID key: a browser refuses to subscribe with it, so the mock
// only shows the screen; a real subscription needs the backend.
const MOCK_VAPID_PUBLIC_KEY = 'BP4z9KsN0nAbF7Qk1m3Wc5Yx8dJ2hLrT6vUeG0aZqPoXiCyB';

function wait(delayMs: number): Promise<void> {
  return delayMs > 0 ? new Promise((resolve) => setTimeout(resolve, delayMs)) : Promise.resolve();
}

// In-memory stand-in for the notifications API (FC-608), switched on with
// VITE_AUTH_MOCK=true.
export function createMockNotificationsApi(
  delayMs = RESPONSE_DELAY_MS,
  initial: Partial<NotificationSettings> = {},
): NotificationsApi {
  let settings: NotificationSettings = {
    isWebPushEnabled: false,
    isTelegramEnabled: false,
    isTelegramAvailable: false,
    isWebPushConfigured: true,
    hasPushSubscription: false,
    ...initial,
  };
  const endpoints = new Set<string>();

  function current(): NotificationSettings {
    return { ...settings, hasPushSubscription: endpoints.size > 0 };
  }

  return {
    async getSettings() {
      await wait(delayMs);
      return current();
    },
    async updateSettings(patch) {
      await wait(delayMs);
      if (patch.isTelegramEnabled && !settings.isTelegramAvailable) {
        throw new Error('Telegram is not linked');
      }
      settings = { ...settings, ...patch };
      return current();
    },
    async getVapidPublicKey() {
      await wait(delayMs);
      return MOCK_VAPID_PUBLIC_KEY;
    },
    async savePushSubscription(subscription) {
      await wait(delayMs);
      endpoints.add(subscription.endpoint);
    },
    async deletePushSubscription(endpoint) {
      await wait(delayMs);
      endpoints.delete(endpoint);
    },
  };
}
