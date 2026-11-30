import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../i18n';
import { createMockAuthApi, resetAuthMock } from '../../api/authMock';
import { fridgeItemsApi } from '../../api/fridgeItems';
import { resetFridgeItemsMock } from '../../api/fridgeItemsMock';
import type { FridgeItem } from '../../api/fridgeItemsTypes';
import { resetFridgesMock } from '../../api/fridgesMock';
import { resetShoppingListsMock } from '../../api/shoppingListsMock';
import type { ShoppingItem, ShoppingList } from '../../api/shoppingListsTypes';
import { useAuthStore } from '../../store/authStore';
import { renderAppAt } from '../auth/authTestUtils';
import { addDays } from '../fridge/productFormat';
import { SHOPPING_POLL_MS } from './useShoppingList';

vi.mock('../../api/auth', async () => {
  const { createMockAuthApi } = await import('../../api/authMock');
  return { authApi: createMockAuthApi(0), isAuthMockEnabled: () => true };
});

vi.mock('../../api/profile', () => ({
  profileApi: {
    getProfile: () => Promise.resolve({ id: 'me', themeColor: 'white', isOnboardingDone: true }),
    updateProfile: () => Promise.resolve({ themeColor: 'white', isOnboardingDone: true }),
  },
}));

vi.mock('../../api/fridges', async () => {
  const { createMockFridgesApi } = await import('../../api/fridgesMock');
  return { fridgesApi: createMockFridgesApi(0) };
});

vi.mock('../../api/fridgeItems', async () => {
  const { createMockFridgeItemsApi } = await import('../../api/fridgeItemsMock');
  return { fridgeItemsApi: createMockFridgeItemsApi(0) };
});

vi.mock('../../api/products', async () => {
  const { createMockProductsApi } = await import('../../api/productsMock');
  return { productsApi: createMockProductsApi(0) };
});

vi.mock('../../api/shoppingLists', async () => {
  const { createMockShoppingListsApi } = await import('../../api/shoppingListsMock');
  return { shoppingListsApi: createMockShoppingListsApi(0) };
});

const FRIDGE_ID = '11111111-1111-4111-8111-111111111111';

function shoppingList(id: string, name: string): ShoppingList {
  return { id, name, isArchived: false, itemCount: 0, boughtCount: 0 };
}

function shoppingItem(
  overrides: Partial<ShoppingItem> & Pick<ShoppingItem, 'id' | 'name' | 'position'>,
): ShoppingItem {
  return {
    catalogProduct: null,
    quantity: 1,
    unit: 'pcs',
    isBought: false,
    boughtBy: null,
    createdAt: '2026-11-28T10:00:00Z',
    ...overrides,
  };
}

const MILK = shoppingItem({ id: 'milk', name: 'Молоко', position: 0, unit: 'l' });
const BREAD = shoppingItem({ id: 'bread', name: 'Хліб', position: 1, isBought: true });

const YOGURT: FridgeItem = {
  id: 'yogurt',
  name: 'Йогурт грецький',
  catalogProduct: null,
  category: 'dairy',
  quantity: 400,
  unit: 'g',
  expiresAt: addDays(1),
  openedAt: null,
  addedBy: 'me',
  addedByName: '',
  lastChangedBy: null,
  lastChangedByName: '',
  lastChangedAt: null,
  createdAt: '2026-11-03T10:00:00Z',
};

async function openShopping() {
  await createMockAuthApi(0).loginEmail('marta@example.com', 'freecook26');
  renderAppAt('/shopping');
  await screen.findByRole('heading', { level: 1, name: 'Покупки' });
  await screen.findByRole('tab', { name: /На тиждень/ });
}

describe('ShoppingPage', () => {
  beforeEach(() => {
    resetAuthMock();
    useAuthStore.setState({ accessToken: null, status: 'unknown' });
    resetFridgesMock([
      {
        id: FRIDGE_ID,
        name: 'Наш холодильник',
        role: 'owner',
        memberCount: 3,
        productCount: 1,
        isCurrent: true,
      },
    ]);
    resetFridgeItemsMock({ [FRIDGE_ID]: [YOGURT] });
    resetShoppingListsMock(
      { [FRIDGE_ID]: [shoppingList('week', 'На тиждень'), shoppingList('party', 'Вечірка')] },
      { week: [MILK, BREAD] },
    );
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows the lists as tabs with what is left, and the items in two groups', async () => {
    await openShopping();

    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['На тиждень · 1', 'Вечірка · 0']);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(await screen.findByRole('heading', { name: 'Треба купити · 1' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Куплено · 1' })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: /Молоко/ })).toHaveProperty('checked', false);
    expect(screen.getByRole('checkbox', { name: /Хліб/ })).toHaveProperty('checked', true);
  });

  it('moves an item to «Куплено» when it is ticked, and offers the fridge', async () => {
    await openShopping();

    fireEvent.click(await screen.findByRole('checkbox', { name: /Молоко/ }));

    expect(await screen.findByRole('heading', { name: 'Куплено · 2' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /Треба купити/ })).toBeNull();
    expect(screen.getByText('Куплено 2 продукти. Додати їх до холодильника?')).toBeTruthy();
  });

  it('adds a product typed by hand to the end of the list', async () => {
    await openShopping();

    const field = await screen.findByRole('combobox', { name: 'Додати продукт до списку' });
    fireEvent.change(field, { target: { value: 'Сіль' } });
    fireEvent.keyDown(field, { key: 'Enter' });

    expect(await screen.findByRole('checkbox', { name: /Сіль/ })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Треба купити · 2' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'На тиждень · 2' })).toBeTruthy();
  });

  it('puts the bought items into the fridge when the banner is accepted', async () => {
    await openShopping();

    fireEvent.click(await screen.findByRole('button', { name: 'Додати' }));

    expect(await screen.findByText('Додано до холодильника: 1 продукт')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('heading', { name: /Куплено ·/ })).toBeNull());
    const products = await fridgeItemsApi.listItems(FRIDGE_ID);
    expect(products.map((product) => product.name).sort()).toEqual(['Йогурт грецький', 'Хліб']);
    expect(screen.getByRole('tab', { name: 'На тиждень · 1' })).toBeTruthy();
  });

  it('puts the bought items into the fridge with the main button too', async () => {
    await openShopping();

    const button = await screen.findByRole('button', { name: 'Перенести куплене в холодильник' });
    expect(button).toHaveProperty('disabled', false);
    fireEvent.click(button);

    expect(await screen.findByText('Додано до холодильника: 1 продукт')).toBeTruthy();
    await waitFor(() => expect(button).toHaveProperty('disabled', true));
  });

  it('starts a new empty list and opens it', async () => {
    await openShopping();

    fireEvent.click(screen.getByRole('button', { name: '+ Новий' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новий список' });
    const create = within(dialog).getByRole('button', { name: 'Створити список' });
    expect(create).toHaveProperty('disabled', true);

    fireEvent.change(within(dialog).getByLabelText('Назва списку'), {
      target: { value: 'На вихідні' },
    });
    fireEvent.click(create);

    const tab = await screen.findByRole('tab', { name: 'На вихідні · 0' });
    expect(tab.getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByText('Список порожній')).toBeTruthy();
  });

  it('starts a list from what runs out first in the fridge', async () => {
    await openShopping();

    fireEvent.click(screen.getByRole('button', { name: '+ Новий' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новий список' });
    fireEvent.change(within(dialog).getByLabelText('Назва списку'), {
      target: { value: 'Що закінчується' },
    });
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Те, що закінчується' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Створити список' }));

    expect(await screen.findByRole('checkbox', { name: /Йогурт грецький/ })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Що закінчується · 1' })).toBeTruthy();
  });

  it('copies a previous list with nothing ticked', async () => {
    await openShopping();

    fireEvent.click(screen.getByRole('button', { name: '+ Новий' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новий список' });
    fireEvent.change(within(dialog).getByLabelText('Назва списку'), {
      target: { value: 'Копія' },
    });
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Копія списку' }));
    fireEvent.change(within(dialog).getByLabelText('Який список скопіювати'), {
      target: { value: 'week' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Створити список' }));

    expect(await screen.findByRole('tab', { name: 'Копія · 2' })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: /Хліб/ })).toHaveProperty('checked', false);
  });

  it('closes the new list sheet with Esc', async () => {
    await openShopping();

    fireEvent.click(screen.getByRole('button', { name: '+ Новий' }));
    await screen.findByRole('dialog', { name: 'Новий список' });
    fireEvent.keyDown(document, { key: 'Escape' });

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('renames the list', async () => {
    await openShopping();

    fireEvent.click(screen.getByRole('button', { name: 'Дії зі списком' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Перейменувати' }));
    const field = await screen.findByLabelText('Назва списку');
    fireEvent.change(field, { target: { value: 'Субота' } });
    fireEvent.click(screen.getByRole('button', { name: 'Зберегти' }));

    expect(await screen.findByRole('tab', { name: 'Субота · 1' })).toBeTruthy();
    expect(screen.queryByRole('tab', { name: /На тиждень/ })).toBeNull();
  });

  it('deletes the list after a question and shows the next one', async () => {
    await openShopping();

    fireEvent.click(screen.getByRole('button', { name: 'Дії зі списком' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Видалити список' }));
    const question = await screen.findByRole('alertdialog');
    fireEvent.click(within(question).getByRole('button', { name: 'Видалити' }));

    await waitFor(() => expect(screen.queryByRole('tab', { name: /На тиждень/ })).toBeNull());
    const tab = await screen.findByRole('tab', { name: 'Вечірка · 0' });
    expect(tab.getAttribute('aria-selected')).toBe('true');
  });

  it('keeps the list when the question is cancelled', async () => {
    await openShopping();

    fireEvent.click(screen.getByRole('button', { name: 'Дії зі списком' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Видалити список' }));
    const question = await screen.findByRole('alertdialog');
    fireEvent.click(within(question).getByRole('button', { name: 'Скасувати' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByRole('tab', { name: /На тиждень/ })).toBeTruthy();
  });

  it('switches between lists', async () => {
    await openShopping();

    fireEvent.click(screen.getByRole('tab', { name: /Вечірка/ }));

    expect(await screen.findByText('Список порожній')).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: /Молоко/ })).toBeNull();
  });

  it('asks for a first list when the fridge has none', async () => {
    resetShoppingListsMock({ [FRIDGE_ID]: [] });
    await createMockAuthApi(0).loginEmail('marta@example.com', 'freecook26');
    renderAppAt('/shopping');

    expect(await screen.findByText('Списків покупок поки немає')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Створити список' }));
    expect(await screen.findByRole('dialog', { name: 'Новий список' })).toBeTruthy();
  });

  it('asks the backend again within 15 seconds, so other members’ ticks show', () => {
    expect(SHOPPING_POLL_MS).toBeLessThanOrEqual(15_000);
  });
});
