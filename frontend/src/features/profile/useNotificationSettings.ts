import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { notificationsApi } from '../../api/notifications';
import type { NotificationSettings, NotificationSettingsPatch } from '../../api/notificationsTypes';
import { subscribeToPush, unsubscribeFromPush } from './webPush';

export const NOTIFICATION_SETTINGS_KEY = ['notifications', 'settings'] as const;

// gcTime 0 drops the settings with the protected area, so the next account
// never sees them (like the profile).
export function useNotificationSettings() {
  return useQuery({
    queryKey: NOTIFICATION_SETTINGS_KEY,
    queryFn: () => notificationsApi.getSettings(),
    gcTime: 0,
  });
}

// Telegram switch: shown at once, put back if the backend refuses.
export function useUpdateNotificationSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (patch: NotificationSettingsPatch) => notificationsApi.updateSettings(patch),
    onMutate: async (patch): Promise<{ previous?: NotificationSettings }> => {
      await queryClient.cancelQueries({ queryKey: NOTIFICATION_SETTINGS_KEY });
      const previous = queryClient.getQueryData<NotificationSettings>(NOTIFICATION_SETTINGS_KEY);
      if (previous) {
        queryClient.setQueryData<NotificationSettings>(NOTIFICATION_SETTINGS_KEY, {
          ...previous,
          ...patch,
        });
      }
      return { previous };
    },
    onError: (_error, _patch, snapshot) => {
      if (snapshot?.previous) {
        queryClient.setQueryData(NOTIFICATION_SETTINGS_KEY, snapshot.previous);
      }
    },
    onSuccess: (settings) => queryClient.setQueryData(NOTIFICATION_SETTINGS_KEY, settings),
  });
}

// Browser switch on: subscribe this browser, give the backend the
// subscription, then turn the channel on. The permission was asked before.
export function useEnableWebPush() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const vapidPublicKey = await notificationsApi.getVapidPublicKey();
      const subscription = await subscribeToPush(vapidPublicKey);
      await notificationsApi.savePushSubscription(subscription);
      return notificationsApi.updateSettings({ isWebPushEnabled: true });
    },
    onSuccess: (settings) => queryClient.setQueryData(NOTIFICATION_SETTINGS_KEY, settings),
  });
}

// Browser switch off: the channel goes off first; forgetting this browser's
// subscription is best effort, since the channel is already off.
export function useDisableWebPush() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const settings = await notificationsApi.updateSettings({ isWebPushEnabled: false });
      try {
        const endpoint = await unsubscribeFromPush();
        if (endpoint) {
          await notificationsApi.deletePushSubscription(endpoint);
        }
      } catch {
        // The backend drops dead subscriptions when a push fails.
      }
      return settings;
    },
    onSuccess: (settings) => queryClient.setQueryData(NOTIFICATION_SETTINGS_KEY, settings),
  });
}
