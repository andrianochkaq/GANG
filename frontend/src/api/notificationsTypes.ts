// The channels a user wants, and whether each can work
// (GET /api/notifications/settings/).
export type NotificationSettings = {
  isWebPushEnabled: boolean;
  isTelegramEnabled: boolean;
  // false until the account is linked to Telegram.
  isTelegramAvailable: boolean;
  // false when the server has no VAPID keys, so browsers cannot subscribe.
  isWebPushConfigured: boolean;
  hasPushSubscription: boolean;
};

export type NotificationSettingsPatch = {
  isWebPushEnabled?: boolean;
  isTelegramEnabled?: boolean;
};

// A browser's push subscription as subscription.toJSON() gives it.
export type PushSubscriptionData = {
  endpoint: string;
  p256dhKey: string;
  authKey: string;
};

// One contract for the real backend (FC-608) and the mock used with
// VITE_AUTH_MOCK=true. Screens only talk to this interface.
export interface NotificationsApi {
  getSettings(): Promise<NotificationSettings>;
  updateSettings(patch: NotificationSettingsPatch): Promise<NotificationSettings>;
  getVapidPublicKey(): Promise<string>;
  savePushSubscription(subscription: PushSubscriptionData): Promise<void>;
  deletePushSubscription(endpoint: string): Promise<void>;
}
