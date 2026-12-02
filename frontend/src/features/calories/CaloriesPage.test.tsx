import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../i18n';
import CaloriesPage from './CaloriesPage';
import { toDateKey } from './caloriesDate';
import { foodTestState, renderCalories, resetFoodApi } from './caloriesTestUtils';

vi.mock('../../api/food', async () => {
  const { delegatingFoodApi } = await import('./caloriesTestUtils');
  return { foodApi: delegatingFoodApi };
});

// No saved recipes: the add-food sheet lists none (FC-806).
vi.mock('../../api/recipes', () => ({
  recipesApi: { listRecipes: () => Promise.resolve([]) },
}));

// No fridge in these tests, so the product field is a plain text field.
vi.mock('../fridges/useFridges', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../fridges/useFridges')>()),
  useCurrentFridge: () => undefined,
}));

async function openSheetWithCustomFood(name: string) {
  fireEvent.click(await screen.findByRole('button', { name: 'Додати їжу' }));
  fireEvent.change(screen.getByLabelText('Продукт'), { target: { value: name } });
  fireEvent.click(screen.getByRole('button', { name: 'Далі' }));
}

describe('CaloriesPage', () => {
  beforeEach(() => resetFoodApi());
  afterEach(cleanup);

  it('shows an empty day against the goals, in words', async () => {
    renderCalories(<CaloriesPage />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Калорії' })).toBeTruthy();
    expect(await screen.findByRole('img', { name: 'Калорії за день: 0 % від цілі' })).toBeTruthy();
    expect(screen.getByText(/з 1 800 ккал/)).toBeTruthy();
    // The ring and the three bars all say «замало»; the word carries the status.
    expect(screen.getAllByText('замало')).toHaveLength(4);
    for (const meal of ['Сніданок', 'Обід', 'Вечеря', 'Перекус']) {
      expect(screen.getByRole('heading', { level: 3, name: meal })).toBeTruthy();
    }
    expect(screen.getByText('Разом')).toBeTruthy();
  });

  it('adds food by name and grams, and the ring and bars follow at once', async () => {
    renderCalories(<CaloriesPage />);
    await openSheetWithCustomFood('Яблуко');

    fireEvent.change(screen.getByLabelText('Калорійність на 100 г, ккал'), {
      target: { value: '52' },
    });
    fireEvent.change(screen.getByLabelText('Вага, г'), { target: { value: '150' } });
    fireEvent.click(screen.getByRole('button', { name: 'Додати' }));

    expect(await screen.findByText('Яблуко')).toBeTruthy();
    expect(screen.getByText('150 г · 78 ккал')).toBeTruthy();
    expect(screen.getByText('78')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Калорії за день: 4 % від цілі' })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('adds food in pieces of a known weight', async () => {
    renderCalories(<CaloriesPage />);
    await openSheetWithCustomFood('Печиво');

    fireEvent.click(screen.getByRole('radio', { name: 'У штуках' }));
    fireEvent.change(screen.getByLabelText('Кількість, шт.'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Вага однієї штуки, г'), { target: { value: '50' } });
    fireEvent.change(screen.getByLabelText('Калорійність на 100 г, ккал'), {
      target: { value: '450' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Додати' }));

    expect(await screen.findByText('100 г · 450 ккал')).toBeTruthy();
  });

  it('asks for a weight before it adds anything', async () => {
    renderCalories(<CaloriesPage />);
    await openSheetWithCustomFood('Хліб');

    fireEvent.click(screen.getByRole('button', { name: 'Додати' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Вкажіть вагу від 0,1 до 10 000 г.',
    );
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('asks for the calories of a product that is not in the catalog', async () => {
    renderCalories(<CaloriesPage />);
    await openSheetWithCustomFood('Хліб');

    fireEvent.change(screen.getByLabelText('Вага, г'), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: 'Додати' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Вкажіть калорійність на 100 г числом.',
    );
  });

  it('closes the sheet with Esc and the cancel button', async () => {
    renderCalories(<CaloriesPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Додати їжу' }));
    expect(screen.getByRole('dialog')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Додати їжу' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Скасувати' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('removes an entry from the diary', async () => {
    await foodTestState.api.addEntry({
      day: toDateKey(new Date()),
      meal: 'lunch',
      amountG: 100,
      name: 'Сир',
      kcalPer100g: 300,
    });
    renderCalories(<CaloriesPage />);
    expect(await screen.findByText('Сир')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Видалити «Сир»' }));

    await waitFor(() => expect(screen.queryByText('Сир')).toBeNull());
    expect(screen.getByRole('img', { name: 'Калорії за день: 0 % від цілі' })).toBeTruthy();
  });

  it('switches the day and never goes past today', async () => {
    renderCalories(<CaloriesPage />);
    expect(await screen.findByText('Сьогодні')).toBeTruthy();
    const next = screen.getByRole('button', { name: 'Наступний день' });
    expect(next.hasAttribute('disabled')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Попередній день' }));

    expect(await screen.findByText('Вчора')).toBeTruthy();
    expect(next.hasAttribute('disabled')).toBe(false);
    fireEvent.click(next);
    expect(await screen.findByText('Сьогодні')).toBeTruthy();
  });

  it('says there is no goal and offers no remainder', async () => {
    resetFoodApi({ kcal: null, proteinG: null, fatG: null, carbsG: null });
    renderCalories(<CaloriesPage />);

    expect(await screen.findByText('Ціль калорій ще не задано.')).toBeTruthy();
    expect(screen.queryByText('Залишилось')).toBeNull();
    expect(screen.queryByText('замало')).toBeNull();
  });
});
