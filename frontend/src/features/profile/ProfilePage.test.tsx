import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createMockCalorieSettingsApi } from '../../api/calorieSettingsMock';
import { createMockProfileApi, resetProfileMock } from '../../api/profileMock';
import { useAuthStore } from '../../store/authStore';
import { useThemeStore } from '../../store/themeStore';
import { DEFAULT_THEME_ID } from '../../theme/themes';
import { delegatingWaterApi, resetWaterApi, waterTestState } from '../water/waterTestUtils';
import ProfilePage from './ProfilePage';

const apis = vi.hoisted(() => ({
  profile: undefined as unknown,
  calories: undefined as unknown,
  logout: vi.fn(),
}));

vi.mock('../../api/profile', () => ({
  profileApi: {
    getProfile: () => (apis.profile as { getProfile: () => unknown }).getProfile(),
    updateProfile: (patch: unknown) =>
      (apis.profile as { updateProfile: (p: unknown) => unknown }).updateProfile(patch),
  },
}));
vi.mock('../../api/calorieSettings', () => ({
  calorieSettingsApi: {
    getSettings: () => (apis.calories as { getSettings: () => unknown }).getSettings(),
    updateSettings: (patch: unknown) =>
      (apis.calories as { updateSettings: (p: unknown) => unknown }).updateSettings(patch),
  },
}));
vi.mock('../../api/water', () => ({
  waterApi: {
    getSettings: () => waterTestState.api.getSettings(),
    updateSettings: (patch: unknown) =>
      delegatingWaterApi.updateSettings(patch as Parameters<typeof delegatingWaterApi.updateSettings>[0]),
    getStatus: () => waterTestState.api.getStatus(),
  },
}));
vi.mock('../../api/fridges', () => ({
  fridgesApi: {
    listFridges: async () => [
      { id: 'f1', name: 'Домашній', role: 'owner', memberCount: 2, productCount: 5, isCurrent: true },
    ],
  },
}));
vi.mock('../../api/recipes', () => ({
  recipesApi: {
    listRecipes: async () => [
      { id: 'r1', title: 'Борщ', servings: 4, minutes: 60, photoUrl: '', source: 'own', createdAt: '' },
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
    await (apis.profile as ReturnType<typeof createMockProfileApi>).updateProfile({
      email: 'marta@example.com',
    });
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
    const saved = await (apis.calories as ReturnType<typeof createMockCalorieSettingsApi>).getSettings();
    expect(saved.isEnabled).toBe(false);
  });

  it('saves the goal mode at once', async () => {
    const user = userEvent.setup();
    renderProfile();
    await user.click(await screen.findByRole('radio', { name: 'За вагою' }));
    await waitFor(async () => {
      const saved = await (apis.calories as ReturnType<typeof createMockCalorieSettingsApi>).getSettings();
      expect(saved.mode).toBe('automatic');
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
      const saved = await (apis.profile as ReturnType<typeof createMockProfileApi>).getProfile();
      expect(saved.themeColor).not.toBe(DEFAULT_THEME_ID);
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
