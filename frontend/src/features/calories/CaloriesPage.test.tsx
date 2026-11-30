import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../i18n';
import type { ProductSuggestion } from '../../api/productsTypes';
import CaloriesPage from './CaloriesPage';
import { caloriesTestState, renderCalories, resetCaloriesApi } from './caloriesTestUtils';
import { getTodayKey } from './caloriesFormat';

vi.mock('../../api/calories', async () => {
  const { delegatingCaloriesApi } = await import('./caloriesTestUtils');
  return { caloriesApi: delegatingCaloriesApi };
});

vi.mock('../../api/fridges', () => ({
  fridgesApi: {
    listFridges: () =>
      Promise.resolve([
        {
          id: 'fridge-1',
          name: 'Наш холодильник',
          role: 'owner',
          memberCount: 1,
          productCount: 0,
          isCurrent: true,
        },
      ]),
  },
}));

const SUGGESTIONS: ProductSuggestion[] = [
  {
    source: 'catalog',
    name: 'Молоко',
    unit: 'l',
    category: 'dairy',
    catalogProduct: 'milk-id',
    gramsPerPiece: null,
  },
  {
    source: 'catalog',
    name: 'Яйце',
    unit: 'pcs',
    category: 'egg',
    catalogProduct: 'egg-id',
    gramsPerPiece: 60,
  },
  {
    source: 'fridge',
    name: 'Домашній сир',
    unit: 'g',
    category: 'dairy',
    catalogProduct: null,
    gramsPerPiece: null,
  },
];

vi.mock('../../api/products', () => ({
  productsApi: {
    suggestProducts: (_fridgeId: string, text: string) =>
      Promise.resolve(
        SUGGESTIONS.filter((row) => row.name.toLowerCase().startsWith(text.toLowerCase())),
      ),
    lookupBarcode: () => Promise.resolve(null),
  },
}));

const PRODUCTS = {
  'milk-id': { name: 'Молоко', kcal: 60, proteinG: 3, fatG: 2.5, carbsG: 5 },
  'egg-id': { name: 'Яйце', kcal: 150, proteinG: 13, fatG: 11, carbsG: 1 },
};

async function findRing() {
  return screen.findByRole('progressbar', { name: /^З’їдено/ });
}

// Opens the sheet, finds a product by its first letters and picks it.
async function pickProduct(text: string, name: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Додати їжу' }));
  const dialog = await screen.findByRole('dialog', { name: 'Додати їжу' });
  fireEvent.change(await within(dialog).findByRole('combobox'), { target: { value: text } });
  fireEvent.click(await within(dialog).findByRole('option', { name: new RegExp(name) }));
  return dialog;
}

describe('CaloriesPage', () => {
  beforeEach(() => resetCaloriesApi({ isEnabled: true }, PRODUCTS));
  afterEach(cleanup);

  it('shows an empty day against the goals, with the status in words', async () => {
    renderCalories(<CaloriesPage />);

    expect(await findRing()).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Калорії' })).toBeTruthy();
    expect(screen.getByText(/з 2\s000 ккал/)).toBeTruthy();
    expect(screen.getByText(/Залишилось 2\s000 ккал · замало/)).toBeTruthy();
    expect(screen.getAllByText('замало').length).toBeGreaterThanOrEqual(3);
    expect(screen.getByText('Сьогодні ще нічого не записано.')).toBeTruthy();
  });

  it('adds a product in grams and updates the ring, bars and diary without a reload', async () => {
    renderCalories(<CaloriesPage />);
    await findRing();

    const dialog = await pickProduct('Мол', 'Молоко');
    fireEvent.change(within(dialog).getByLabelText('Кількість'), { target: { value: '250' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Додати 250 г' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const table = await screen.findByRole('table');
    expect(within(table).getByText('Молоко')).toBeTruthy();
    expect(within(table).getByText('250 г')).toBeTruthy();
    expect(within(table).getByRole('rowheader', { name: 'Разом' })).toBeTruthy();
    expect(screen.getByText(/Залишилось 1\s850 ккал/)).toBeTruthy();
    expect((await findRing()).getAttribute('aria-valuenow')).toBe('8');
    expect(screen.getByText('7,5 з 100 г')).toBeTruthy();
  });

  it('adds in pieces for a product with a piece weight', async () => {
    renderCalories(<CaloriesPage />);
    await findRing();

    const dialog = await pickProduct('Яй', 'Яйце');
    expect(within(dialog).getByRole('radio', { name: 'шт', checked: true })).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText('Кількість'), { target: { value: '2' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Додати 2 шт · 120 г' }));

    const table = await screen.findByRole('table');
    expect(within(table).getByText('120 г')).toBeTruthy();
    expect(screen.getByText(/Залишилось 1\s820 ккал/)).toBeTruthy();
  });

  it('keeps the add button off until the amount is a number', async () => {
    renderCalories(<CaloriesPage />);
    await findRing();

    const dialog = await pickProduct('Мол', 'Молоко');
    const button = within(dialog).getByRole('button', { name: 'Додати' });
    expect((button as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(within(dialog).getByLabelText('Кількість'), { target: { value: 'abc' } });
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });

  it('says so when the product has no place in the catalog', async () => {
    renderCalories(<CaloriesPage />);
    await findRing();

    await pickProduct('Дом', 'Домашній сир');

    expect(screen.getByRole('alert').textContent).toBe('Цього продукту немає в каталозі калорій.');
  });

  it('closes the sheet with Escape', async () => {
    renderCalories(<CaloriesPage />);
    await findRing();

    fireEvent.click(screen.getByRole('button', { name: 'Додати їжу' }));
    const dialog = await screen.findByRole('dialog', { name: 'Додати їжу' });
    fireEvent.keyDown(dialog, { key: 'Escape' });

    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('removes an entry at once and puts it back with the toast', async () => {
    await caloriesTestState.api.addEntry({
      kind: 'catalog',
      day: getTodayKey(),
      meal: 'lunch',
      catalogProduct: 'milk-id',
      amountG: 500,
    });
    renderCalories(<CaloriesPage />);
    expect(await screen.findByText('Молоко')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Видалити: Молоко' }));
    expect(await screen.findByText('Видалено: Молоко')).toBeTruthy();
    expect(await screen.findByText('Сьогодні ще нічого не записано.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Скасувати' }));
    expect(await screen.findByText('Молоко')).toBeTruthy();
    expect(screen.queryByText('Видалено: Молоко')).toBeNull();
  });

  it('switches the day by the title and never goes past today', async () => {
    renderCalories(<CaloriesPage />);
    await findRing();

    const next = screen.getByRole('button', { name: 'Наступний день' });
    expect((next as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Сьогодні', { selector: 'span' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Попередній день' }));
    expect(await screen.findByText('Вчора')).toBeTruthy();
    expect(await screen.findByText('У цей день нічого не записано.')).toBeTruthy();
    expect((next as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(next);
    expect(await screen.findByText('Сьогодні', { selector: 'span' })).toBeTruthy();
  });
});
