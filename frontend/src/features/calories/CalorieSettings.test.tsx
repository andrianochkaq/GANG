import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../i18n';
import { createMockCalorieSettingsApi } from '../../api/calorieSettingsMock';
import type { CalorieSettingsApi } from '../../api/calorieSettingsTypes';
import CalorieSettings from './CalorieSettings';

const apis = vi.hoisted(() => ({
  calories: null as unknown as CalorieSettingsApi,
}));

vi.mock('../../api/calorieSettings', () => ({
  calorieSettingsApi: {
    getSettings: () => apis.calories.getSettings(),
    updateSettings: (patch: Parameters<CalorieSettingsApi['updateSettings']>[0]) =>
      apis.calories.updateSettings(patch),
  },
}));

function renderScreen() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <CalorieSettings />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function readField(name: string): string {
  return (screen.getByLabelText(name) as HTMLInputElement).value;
}

function typeInto(name: string, value: string) {
  fireEvent.change(screen.getByLabelText(name), { target: { value } });
}

function chooseMode(name: string) {
  fireEvent.click(screen.getByRole('radio', { name }));
}

const MEASUREMENTS = {
  weightKg: 65,
  heightCm: 170,
  birthYear: 1996,
  activityLevel: 'moderate',
  goal: 'maintain',
} as const;

beforeEach(() => {
  apis.calories = createMockCalorieSettingsApi(0, {
    mode: 'manual',
    kcalGoal: 1800,
    proteinGoalG: 120,
    fatGoalG: 60,
    carbsGoalG: 180,
    ...MEASUREMENTS,
  });
});

afterEach(() => {
  cleanup();
});

describe('CalorieSettings', () => {
  it('shows the saved manual goals', async () => {
    renderScreen();
    await screen.findByRole('heading', { name: 'Налаштування калорій' });
    expect(readField('Калорії, ккал')).toBe('1800');
    expect(readField('Білки, г')).toBe('120');
  });

  it('updates the shown goals when the weight changes, before saving', async () => {
    const updateSettings = vi.spyOn(apis.calories, 'updateSettings');
    renderScreen();
    await screen.findByRole('heading', { name: 'Налаштування калорій' });
    chooseMode('За вагою і ціллю');

    const preview = screen.getByRole('region', { name: 'Ціль на день' });
    const before = preview.textContent;
    expect(before).toContain('ккал');

    typeInto('Вага, кг', '80');
    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'Ціль на день' }).textContent).not.toBe(before),
    );
    expect(updateSettings).not.toHaveBeenCalled();
  });

  it('keeps the manual goals when the weight changes', async () => {
    renderScreen();
    await screen.findByRole('heading', { name: 'Налаштування калорій' });
    chooseMode('За вагою і ціллю');
    typeInto('Вага, кг', '80');
    chooseMode('Вручну');

    expect(readField('Калорії, ккал')).toBe('1800');
    expect(readField('Білки, г')).toBe('120');
    expect(readField('Жири, г')).toBe('60');
    expect(readField('Вуглеводи, г')).toBe('180');
  });

  it('saves the measurements in automatic mode', async () => {
    renderScreen();
    await screen.findByRole('heading', { name: 'Налаштування калорій' });
    chooseMode('За вагою і ціллю');
    typeInto('Вага, кг', '70,5');
    fireEvent.click(screen.getByRole('button', { name: 'Зберегти' }));

    expect(await screen.findByText('Ціль збережено.')).toBeTruthy();
    const saved = await apis.calories.getSettings();
    expect(saved.mode).toBe('automatic');
    expect(saved.weightKg).toBe(70.5);
    expect(saved.kcalGoal).not.toBeNull();
  });

  it('shows an error under a weight that is out of range and blocks saving', async () => {
    renderScreen();
    await screen.findByRole('heading', { name: 'Налаштування калорій' });
    chooseMode('За вагою і ціллю');
    typeInto('Вага, кг', '5');

    expect(screen.getByText(/Вкажіть вагу від 20 до 500 кг/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Зберегти' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it('asks for the sex in the profile when it is not set', async () => {
    apis.calories = createMockCalorieSettingsApi(0, {
      mode: 'automatic',
      sex: null,
      ...MEASUREMENTS,
    });
    renderScreen();
    await screen.findByRole('heading', { name: 'Налаштування калорій' });
    expect(screen.getByText('Для розрахунку потрібна стать.')).toBeTruthy();
    expect(screen.getByText('Заповніть дані, щоб побачити ціль.')).toBeTruthy();
  });
});
