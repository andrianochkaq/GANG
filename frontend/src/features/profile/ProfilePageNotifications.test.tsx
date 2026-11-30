import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../i18n';
import { createMockNotificationsApi } from '../../api/notificationsMock';
import type {
  NotificationSettings,
  NotificationSettingsPatch,
  NotificationsApi,
  PushSubscriptionData,
} from '../../api/notificationsTypes';
import { APP_PATHS } from '../../routes/paths';
import ProfilePageNotifications from './ProfilePageNotifications';

const apis = vi.hoisted(() => ({
  notifications: null as unknown as NotificationsApi,
}));

vi.mock('../../api/notifications', () => ({
  notificationsApi: {
    getSettings: () => apis.notifications.getSettings(),
    updateSettings: (patch: NotificationSettingsPatch) => apis.notifications.updateSettings(patch),
    getVapidPublicKey: () => apis.notifications.getVapidPublicKey(),
    savePushSubscription: (subscription: PushSubscriptionData) =>
      apis.notifications.savePushSubscription(subscription),
    deletePushSubscription: (endpoint: string) =>
      apis.notifications.deletePushSubscription(endpoint),
  },
}));

const BROWSER_LABEL = 'Сповіщення в браузері';
const TELEGRAM_LABEL = 'Сповіщення в Telegram';
const ENDPOINT = 'https://push.example/abc';

function useMockApi(initial: Partial<NotificationSettings> = {}) {
  apis.notifications = createMockNotificationsApi(0, initial);
}

// A browser that can do web push. The question the person is asked is
// answered with `answer`.
function stubBrowser(permission: NotificationPermission, answer: NotificationPermission) {
  const requestPermission = vi.fn().mockResolvedValue(answer);
  vi.stubGlobal('Notification', { permission, requestPermission });
  vi.stubGlobal('PushManager', class {});
  const subscription = {
    endpoint: ENDPOINT,
    toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: 'key-one', auth: 'key-two' } }),
    unsubscribe: vi.fn().mockResolvedValue(true),
  };
  const registration = {
    pushManager: {
      getSubscription: vi.fn().mockResolvedValue(subscription),
      subscribe: vi.fn().mockResolvedValue(subscription),
    },
  };
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      register: vi.fn().mockResolvedValue(registration),
      ready: Promise.resolve(registration),
      getRegistration: vi.fn().mockResolvedValue(registration),
    },
  });
  return { requestPermission, subscription };
}

function renderNotifications() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<ProfilePageNotifications />} />
          <Route path={APP_PATHS.profileTelegramLink} element={<p>Екран прив’язки</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function isOn(element: HTMLElement): boolean {
  return element.getAttribute('aria-checked') === 'true';
}

beforeEach(() => {
  useMockApi();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

describe('ProfilePageNotifications', () => {
  it('starts with both channels off and shows the iPhone note', async () => {
    stubBrowser('default', 'granted');
    renderNotifications();
    expect(isOn(await screen.findByRole('switch', { name: BROWSER_LABEL }))).toBe(false);
    expect(isOn(screen.getByRole('switch', { name: TELEGRAM_LABEL }))).toBe(false);
    expect(screen.getByText(/На iPhone сповіщення в браузері працюють/)).toBeTruthy();
  });

  it('shows the channels the user saved, both on', async () => {
    stubBrowser('granted', 'granted');
    useMockApi({ isWebPushEnabled: true, isTelegramEnabled: true, isTelegramAvailable: true });
    renderNotifications();
    expect(isOn(await screen.findByRole('switch', { name: BROWSER_LABEL }))).toBe(true);
    expect(isOn(screen.getByRole('switch', { name: TELEGRAM_LABEL }))).toBe(true);
  });

  it('asks permission, subscribes and saves when browser notifications are turned on', async () => {
    const { requestPermission } = stubBrowser('default', 'granted');
    renderNotifications();
    const browserSwitch = await screen.findByRole('switch', { name: BROWSER_LABEL });
    fireEvent.click(browserSwitch);
    await waitFor(() => expect(isOn(browserSwitch)).toBe(true));
    expect(requestPermission).toHaveBeenCalledTimes(1);
    const saved = await apis.notifications.getSettings();
    expect(saved.isWebPushEnabled).toBe(true);
    expect(saved.hasPushSubscription).toBe(true);
  });

  it('keeps the switch off and explains when the permission is denied', async () => {
    stubBrowser('default', 'denied');
    renderNotifications();
    const browserSwitch = await screen.findByRole('switch', { name: BROWSER_LABEL });
    fireEvent.click(browserSwitch);
    expect(await screen.findByText(/Браузер не дозволив сповіщення/)).toBeTruthy();
    expect(isOn(browserSwitch)).toBe(false);
    expect((await apis.notifications.getSettings()).isWebPushEnabled).toBe(false);
  });

  it('explains at once when the browser already blocks notifications', async () => {
    stubBrowser('denied', 'denied');
    renderNotifications();
    expect(await screen.findByText(/Браузер не дозволив сповіщення/)).toBeTruthy();
  });

  it('forgets this browser when browser notifications are turned off', async () => {
    stubBrowser('granted', 'granted');
    useMockApi({ isWebPushEnabled: true });
    const deleteSpy = vi.spyOn(apis.notifications, 'deletePushSubscription');
    renderNotifications();
    const browserSwitch = await screen.findByRole('switch', { name: BROWSER_LABEL });
    fireEvent.click(browserSwitch);
    await waitFor(() => expect(isOn(browserSwitch)).toBe(false));
    await waitFor(() => expect(deleteSpy).toHaveBeenCalledWith(ENDPOINT));
    expect((await apis.notifications.getSettings()).isWebPushEnabled).toBe(false);
  });

  it('has no browser switch where the browser cannot do push', async () => {
    renderNotifications();
    expect(await screen.findByText('Цей браузер не підтримує сповіщення.')).toBeTruthy();
    expect(screen.queryByRole('switch', { name: BROWSER_LABEL })).toBeNull();
  });

  it('turns Telegram on and saves it when Telegram is linked', async () => {
    stubBrowser('default', 'granted');
    useMockApi({ isTelegramAvailable: true });
    renderNotifications();
    const telegramSwitch = await screen.findByRole('switch', { name: TELEGRAM_LABEL });
    fireEvent.click(telegramSwitch);
    await waitFor(() => expect(isOn(telegramSwitch)).toBe(true));
    expect((await apis.notifications.getSettings()).isTelegramEnabled).toBe(true);
  });

  it('opens the linking flow when Telegram is not linked', async () => {
    stubBrowser('default', 'granted');
    renderNotifications();
    fireEvent.click(await screen.findByRole('switch', { name: TELEGRAM_LABEL }));
    expect(await screen.findByText('Екран прив’язки')).toBeTruthy();
    expect((await apis.notifications.getSettings()).isTelegramEnabled).toBe(false);
  });
});
