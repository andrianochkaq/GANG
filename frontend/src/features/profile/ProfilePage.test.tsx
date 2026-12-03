import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../i18n';
import { createMockCalorieSettingsApi } from '../../api/calorieSettingsMock';
import type { CalorieSettingsApi } from '../../api/calorieSettingsTypes';
import { createMockProfileApi, resetProfileMock } from '../../api/profileMock';
import type { ProfileApi, ProfilePatch } from '../../api/profileTypes';
import { useAuthStore } from '../../store/authStore';
import { useThemeStore } from '../../store/themeStore';
import { DEFAULT_THEME_ID } from '../../theme/themes';
import { resetWaterApi, waterTestState } from '../water/waterTestUtils';
import ProfilePage from './ProfilePage';

const apis = vi.hoisted(() => ({
  profile: null as unknown as ProfileApi,
  calories: null as unknown as CalorieSettingsApi,
  logout: vi.fn(),
}));

vi.mock('../../api/profile', () => ({
  profileApi: {
    getProfile: () => apis.profile.getProfile(),
    updateProfile: (patch: ProfilePatch) => apis.profile.updateProfile(patch),
  },
}));
vi.mock('../../api/calorieSettings', () => ({
  calorieSettingsApi: {
    getSettings: () => apis.calories.getSettings(),
    updateSettings: (patch: Parameters<CalorieSettingsApi['updateSettings']>[0]) =>
      apis.calories.updateSettings(patch),
  },
}));
vi.mock('../../api/water', async () => {
  const utils = await import('../water/waterTestUtils');
  return { waterApi: utils.delegatingWaterApi };
});
vi.mock('../../api/notifications', async () => {
  const { createMockNotificationsApi } = await import('../../api/notificationsMock');
  return { notificationsApi: createMockNotificationsApi(0) };
});
vi.mock('../../api/fridges', () => ({
  fridgesApi: {
    listFridges: async () => [
      {
        id: 'f1',
        name: 'Домашній',
        role: 'owner',
        memberCount: 2,
        productCount: 5,
        isCurrent: true,
      },
    ],
  },
}));
vi.mock('../../api/members', () => ({
  membersApi: {
    listMembers: async () => [
      {
        id: 'm1',
        name: 'Максим',
        role: 'member',
        status: 'pending',
        isYou: false,
        joinedAt: '2026-11-30T12:00:00Z',
      },
    ],
  },
}));
vi.mock('../../api/recipes', () => ({
  recipesApi: {
    listRecipes: async () => [
      {
        id: 'r1',
        title: 'Борщ',
        servings: 4,
        minutes: 60,
        photoUrl: '',
        source: 'own',
        createdAt: '',
      },
    ],
  },
}));
vi.mock('../../api/auth', () => ({
  isAuthMockEnabled: () => true,
  authApi: { logout: () => apis.logout() },
}));

function renderProfile() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function isOn(element: HTMLElement): boolean {
  return element.getAttribute('aria-checked') === 'true';
}

beforeEach(() => {
  resetProfileMock();
  apis.profile = createMockProfileApi(0);
  apis.calories = createMockCalorieSettingsApi(0);
  apis.logout = vi.fn().mockResolvedValue(undefined);
  resetWaterApi({ isEnabled: true });
  useThemeStore.setState({ themeId: DEFAULT_THEME_ID });
  useAuthStore.setState({ accessToken: 'token', status: 'authenticated' });
});

afterEach(() => {
  cleanup();
});

describe('ProfilePage', () => {
  it('shows the sections and the journal count', async () => {
    renderProfile();
    expect(await screen.findByRole('heading', { name: 'Функції' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Холодильники' })).toBeTruthy();
    expect(await screen.findByText('Домашній')).toBeTruthy();
    expect(await screen.findByText('1 рецепт')).toBeTruthy();
  });

  it('shows a badge when someone waits for an answer on a link', async () => {
    renderProfile();
    expect(await screen.findByText('1 запит')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Учасники і запрошення/ }).getAttribute('href')).toBe(
      '/profile/members',
    );
  });

  it('hides change password for an account without an email', async () => {
    renderProfile();
    await screen.findByRole('heading', { name: 'Функції' });
    expect(screen.queryByText('Змінити пароль')).toBeNull();
  });

  it('shows change password when the profile has an email', async () => {
    await apis.profile.updateProfile({ email: 'marta@example.com' });
    renderProfile();
    expect(await screen.findByText('Змінити пароль')).toBeTruthy();
    expect(screen.getByText('marta@example.com')).toBeTruthy();
  });

  it('saves the calorie switch at once and hides the goal mode', async () => {
    renderProfile();
    const calorieSwitch = await screen.findByRole('switch', { name: 'Лічильник калорій' });
    expect(isOn(calorieSwitch)).toBe(true);
    expect(screen.getByRole('radiogroup', { name: 'Як рахувати ціль' })).toBeTruthy();
    fireEvent.click(calorieSwitch);
    await waitFor(() => expect(isOn(calorieSwitch)).toBe(false));
    expect(screen.queryByRole('radiogroup', { name: 'Як рахувати ціль' })).toBeNull();
    expect((await apis.calories.getSettings()).isEnabled).toBe(false);
  });

  it('saves the goal mode at once', async () => {
    renderProfile();
    fireEvent.click(await screen.findByRole('radio', { name: 'За вагою' }));
    await waitFor(async () => {
      expect((await apis.calories.getSettings()).mode).toBe('automatic');
    });
  });

  it('saves the water switch at once', async () => {
    renderProfile();
    const waterSwitch = await screen.findByRole('switch', { name: 'Водний баланс' });
    fireEvent.click(waterSwitch);
    await waitFor(() => expect(isOn(waterSwitch)).toBe(false));
    expect((await waterTestState.api.getSettings()).isEnabled).toBe(false);
  });

  it('changes the app colour and saves it', async () => {
    renderProfile();
    fireEvent.click(await screen.findByRole('button', { name: /Колір застосунку/ }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Океан' }));
    await waitFor(async () => {
      expect((await apis.profile.getProfile()).themeColor).not.toBe(DEFAULT_THEME_ID);
    });
  });

  it('ends the session on log out', async () => {
    renderProfile();
    fireEvent.click(await screen.findByRole('button', { name: 'Вийти' }));
    await waitFor(() => expect(useAuthStore.getState().status).toBe('anonymous'));
    expect(apis.logout).toHaveBeenCalledTimes(1);
  });
});
