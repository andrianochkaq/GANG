import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../i18n';
import type { FridgeItem, WriteOff } from '../../api/fridgeItemsTypes';
import CaloriesPage from './CaloriesPage';
import { renderCalories, resetFoodApi } from './caloriesTestUtils';

const YOGURT_CATALOG_ID = 'catalog-yogurt';

const fridgeState = vi.hoisted(() => ({
  items: [] as FridgeItem[],
  writeOff: vi.fn(),
  undoWriteOff: vi.fn(),
}));

vi.mock('../../api/food', async () => {
  const { delegatingFoodApi } = await import('./caloriesTestUtils');
  return { foodApi: delegatingFoodApi };
});

// No saved recipes: the add-food sheet lists none (FC-806).
vi.mock('../../api/recipes', () => ({
  recipesApi: { listRecipes: () => Promise.resolve([]) },
}));

vi.mock('../../api/fridgeItems', () => ({
  fridgeItemsApi: {
    listItems: () => Promise.resolve(fridgeState.items),
    writeOff: (...args: unknown[]) => fridgeState.writeOff(...args),
    undoWriteOff: (...args: unknown[]) => fridgeState.undoWriteOff(...args),
  },
}));

vi.mock('../../api/products', () => ({
  productsApi: {
    suggestProducts: () =>
      Promise.resolve([
        {
          source: 'catalog',
          name: 'Йогурт грецький',
          unit: 'g',
          category: 'dairy',
          catalogProduct: YOGURT_CATALOG_ID,
        },
        {
          source: 'catalog',
          name: 'Яблуко',
          unit: 'g',
          category: 'fruits',
          catalogProduct: 'catalog-apple',
        },
      ]),
    lookupBarcode: () => Promise.resolve(null),
  },
}));

vi.mock('../fridges/useFridges', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../fridges/useFridges')>()),
  useCurrentFridge: () => ({ id: 'fridge-1' }),
}));

function makeYogurt(): FridgeItem {
  return {
    id: 'item-yogurt',
    name: 'Йогурт грецький',
    catalogProduct: YOGURT_CATALOG_ID,
    category: 'dairy',
    quantity: 400,
    unit: 'g',
    expiresAt: null,
    openedAt: null,
    addedBy: null,
    addedByName: '',
    lastChangedBy: null,
    lastChangedByName: '',
    lastChangedAt: null,
    createdAt: '2026-11-30T08:00:00Z',
  };
}

const WRITTEN_OFF: WriteOff = {
  id: 'write-off-1',
  undoUntil: '2026-11-30T20:00:10Z',
  lines: [
    {
      item: 'item-yogurt',
      name: 'Йогурт грецький',
      quantity: 250,
      unit: 'g',
      isItemRemoved: false,
    },
  ],
};

// Logs «grams» of the product named «name» and waits for the question.
async function logFood(name: string, grams: string) {
  renderCalories(<CaloriesPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Додати їжу' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Продукт' }), {
    target: { value: name.slice(0, 4) },
  });
  fireEvent.click(await screen.findByRole('option', { name: new RegExp(name) }));
  fireEvent.change(screen.getByLabelText('Вага, г'), {
    target: { value: grams },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Додати' }));
}

describe('write off after logging food', () => {
  beforeEach(() => {
    resetFoodApi();
    fridgeState.items = [makeYogurt()];
    fridgeState.writeOff.mockReset().mockResolvedValue(WRITTEN_OFF);
    fridgeState.undoWriteOff.mockReset().mockResolvedValue([]);
  });
  afterEach(cleanup);

  it('asks when the fridge has the food, and «Yes» takes what was eaten', async () => {
    await logFood('Йогурт грецький', '150');

    const dialog = await screen.findByRole('dialog', {
      name: 'Списати з холодильника?',
    });
    expect(within(dialog).getByText('Додано в щоденник')).toBeTruthy();
    expect(
      within(dialog).getByText('Після списання в холодильнику залишиться 250 г.'),
    ).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Списати 150 г' }));

    await waitFor(() =>
      expect(fridgeState.writeOff).toHaveBeenCalledWith(
        'fridge-1',
        [{ item: 'item-yogurt', amount: 150 }],
        'calories',
      ),
    );
    expect(await screen.findByText('Списано з холодильника: Йогурт грецький.')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('«No» leaves the fridge unchanged', async () => {
    await logFood('Йогурт грецький', '150');
    const dialog = await screen.findByRole('dialog', {
      name: 'Списати з холодильника?',
    });

    fireEvent.click(within(dialog).getByRole('radio', { name: 'Ні' }));
    expect(within(dialog).getByText('Холодильник залишиться без змін.')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Готово' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(fridgeState.writeOff).not.toHaveBeenCalled();
    // The food itself is still in the diary: 150 g of 100 kcal per 100 g.
    expect(await screen.findByRole('img', { name: 'Калорії за день: 8 % від цілі' })).toBeTruthy();
  });

  it('«Partially» takes exactly the amount that was entered', async () => {
    await logFood('Йогурт грецький', '150');
    const dialog = await screen.findByRole('dialog', {
      name: 'Списати з холодильника?',
    });

    fireEvent.click(within(dialog).getByRole('radio', { name: 'Частково' }));
    const amount = within(dialog).getByLabelText('Скільки списати, г');
    expect((amount as HTMLInputElement).value).toBe('150');

    fireEvent.change(amount, { target: { value: '80' } });
    expect(
      within(dialog).getByText('Після списання в холодильнику залишиться 320 г.'),
    ).toBeTruthy();
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: 'Більше на 50 г: Йогурт грецький',
      }),
    );
    expect((amount as HTMLInputElement).value).toBe('130');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Списати 130 г' }));

    await waitFor(() =>
      expect(fridgeState.writeOff).toHaveBeenCalledWith(
        'fridge-1',
        [{ item: 'item-yogurt', amount: 130 }],
        'calories',
      ),
    );
  });

  it('does not accept more than is in the fridge', async () => {
    await logFood('Йогурт грецький', '150');
    const dialog = await screen.findByRole('dialog', {
      name: 'Списати з холодильника?',
    });

    fireEvent.click(within(dialog).getByRole('radio', { name: 'Частково' }));
    fireEvent.change(within(dialog).getByLabelText('Скільки списати, г'), {
      target: { value: '500' },
    });

    expect(within(dialog).getByText('Вкажіть число, не більше 400 г.')).toBeTruthy();
    expect(
      (
        within(dialog).getByRole('button', {
          name: 'Готово',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(fridgeState.writeOff).not.toHaveBeenCalled();
  });

  it('does not ask when the fridge does not have the food', async () => {
    await logFood('Яблуко', '100');

    // The apple needs no kcal here (it is in the catalog), so the entry is added.
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByText('Списати з холодильника?')).toBeNull();
    expect(fridgeState.writeOff).not.toHaveBeenCalled();
  });

  it('puts the food back with Undo', async () => {
    await logFood('Йогурт грецький', '150');
    const dialog = await screen.findByRole('dialog', {
      name: 'Списати з холодильника?',
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Списати 150 г' }));
    await screen.findByText('Списано з холодильника: Йогурт грецький.');

    fireEvent.click(screen.getByRole('button', { name: 'Повернути' }));

    await waitFor(() =>
      expect(fridgeState.undoWriteOff).toHaveBeenCalledWith('fridge-1', 'write-off-1'),
    );
  });
});
