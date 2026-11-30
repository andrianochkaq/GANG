import type { PushSubscriptionData } from '../../api/notificationsTypes';

export const SERVICE_WORKER_PATH = '/sw.js';

export type PushPermission = NotificationPermission | 'unsupported';

// iPhone Safari has none of these until the site is added to the home screen.
export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'PushManager' in window &&
    'serviceWorker' in navigator
  );
}

export function getPushPermission(): PushPermission {
  return isPushSupported() ? Notification.permission : 'unsupported';
}

// The browser asks the person once. Call this first in the click handler:
// Safari only shows the question for a direct tap.
export async function requestPushPermission(): Promise<PushPermission> {
  if (!isPushSupported()) {
    return 'unsupported';
  }
  return Notification.requestPermission();
}

// The VAPID key comes as URL-safe base64; subscribe() wants bytes.
export function urlBase64ToUint8Array(base64Url: string) {
  const padding = '='.repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) {
    bytes[index] = raw.charCodeAt(index);
  }
  return bytes;
}

// Registers the service worker and subscribes this browser to push.
export async function subscribeToPush(vapidPublicKey: string): Promise<PushSubscriptionData> {
  await navigator.serviceWorker.register(SERVICE_WORKER_PATH);
  const registration = await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    }));
  const json = subscription.toJSON();
  const p256dhKey = json.keys?.p256dh;
  const authKey = json.keys?.auth;
  if (!json.endpoint || !p256dhKey || !authKey) {
    throw new Error('The browser gave an incomplete push subscription.');
  }
  return { endpoint: json.endpoint, p256dhKey, authKey };
}

// Forgets this browser's subscription; returns its address so the backend
// can forget it too, or null when there was none.
export async function unsubscribeFromPush(): Promise<string | null> {
  if (!isPushSupported()) {
    return null;
  }
  const registration = await navigator.serviceWorker.getRegistration(SERVICE_WORKER_PATH);
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) {
    return null;
  }
  const { endpoint } = subscription;
  await subscription.unsubscribe();
  return endpoint;
}
