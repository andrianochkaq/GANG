import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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

beforeEach(() => {
  resetProfileMock();
  apis.profile = createMockProfileApi(0);
  apis.calories = createMockCalorieSettingsApi(0);
  apis.logout = vi.fn().mockResolvedValue(undefined);
  resetWaterApi({ isEnabled: true });
  useThemeStore.setState({ themeId: DEFAULT_THEME_ID });
  useAuthStore.setState({ accessToken: 'token', status: 'authenticated' });
});

describe('ProfilePage', () => {
  it('shows the sections and the journal count', async () => {
    renderProfile();
    expect(await screen.findByRole('heading', { name: 'Функції' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Холодильники' })).toBeInTheDocument();
    expect(await screen.findByText('Домашній')).toBeInTheDocument();
    expect(await screen.findByText('1 рецепт')).toBeInTheDocument();
  });

  it('shows change password only for email accounts', async () => {
    renderProfile();
    await screen.findByRole('heading', { name: 'Функції' });
    expect(screen.queryByText('Змінити пароль')).not.toBeInTheDocument();
  });

  it('shows change password when the profile has an email', async () => {
    await apis.profile.updateProfile({ email: 'marta@example.com' });
    renderProfile();
    expect(await screen.findByText('Змінити пароль')).toBeInTheDocument();
    expect(screen.getByText('marta@example.com')).toBeInTheDocument();
  });

  it('saves the calorie switch at once and hides the goal mode', async () => {
    const user = userEvent.setup();
    renderProfile();
    const calorieSwitch = await screen.findByRole('switch', { name: 'Лічильник калорій' });
    expect(calorieSwitch).toBeChecked();
    expect(screen.getByRole('radiogroup', { name: 'Як рахувати ціль' })).toBeInTheDocument();
    await user.click(calorieSwitch);
    await waitFor(() => expect(calorieSwitch).not.toBeChecked());
    expect(screen.queryByRole('radiogroup', { name: 'Як рахувати ціль' })).not.toBeInTheDocument();
    expect((await apis.calories.getSettings()).isEnabled).toBe(false);
  });

  it('saves the goal mode at once', async () => {
    const user = userEvent.setup();
    renderProfile();
    await user.click(await screen.findByRole('radio', { name: 'За вагою' }));
    await waitFor(async () => {
      expect((await apis.calories.getSettings()).mode).toBe('automatic');
    });
  });

  it('saves the water switch at once', async () => {
    const user = userEvent.setup();
    renderProfile();
    const waterSwitch = await screen.findByRole('switch', { name: 'Водний баланс' });
    await user.click(waterSwitch);
    await waitFor(() => expect(waterSwitch).not.toBeChecked());
    expect((await waterTestState.api.getSettings()).isEnabled).toBe(false);
  });

  it('changes the app colour and saves it', async () => {
    const user = userEvent.setup();
    renderProfile();
    await user.click(await screen.findByRole('button', { name: /Колір застосунку/ }));
    const swatches = screen.getAllByRole('radio').filter((item) => item.className === 'fc-swatch');
    const other = swatches.find((item) => item.getAttribute('aria-checked') === 'false');
    expect(other).toBeDefined();
    await user.click(other as HTMLElement);
    await waitFor(async () => {
      expect((await apis.profile.getProfile()).themeColor).not.toBe(DEFAULT_THEME_ID);
    });
  });

  it('ends the session on log out', async () => {
    const user = userEvent.setup();
    renderProfile();
    await user.click(await screen.findByRole('button', { name: 'Вийти' }));
    await waitFor(() => expect(useAuthStore.getState().status).toBe('anonymous'));
    expect(apis.logout).toHaveBeenCalledTimes(1);
  });
});
