import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../i18n';
import { createMockAuthApi, resetAuthMock } from '../../api/authMock';
import { fridgeItemsApi } from '../../api/fridgeItems';
import { resetFridgeItemsMock } from '../../api/fridgeItemsMock';
import type { FridgeItem } from '../../api/fridgeItemsTypes';
import { resetFridgesMock } from '../../api/fridgesMock';
import { useAuthStore } from '../../store/authStore';
import { renderAppAt } from '../auth/authTestUtils';
import { addDays } from './productFormat';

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

const FRIDGE_ID = '11111111-1111-4111-8111-111111111111';

function item(overrides: Partial<FridgeItem> & Pick<FridgeItem, 'id' | 'name'>): FridgeItem {
  return {
    catalogProduct: null,
    category: 'other',
    quantity: 1,
    unit: 'pcs',
    expiresAt: null,
    openedAt: null,
    addedBy: 'me',
    addedByName: '',
    lastChangedBy: null,
    lastChangedByName: '',
    lastChangedAt: null,
    createdAt: '2026-11-03T10:00:00Z',
    ...overrides,
  };
}

const YOGURT = item({
  id: 'y',
  name: 'Йогурт грецький',
  category: 'dairy',
  quantity: 400,
  unit: 'g',
  expiresAt: addDays(1),
});
const SPINACH = item({
  id: 's',
  name: 'Шпинат',
  category: 'vegetables',
  quantity: 30,
  unit: 'g',
  expiresAt: addDays(2),
});
const TOMATOES = item({
  id: 't',
  name: 'Помідори',
  category: 'vegetables',
  quantity: 0.5,
  unit: 'kg',
  expiresAt: addDays(5),
  addedBy: 'someone',
  addedByName: 'Олексій',
});
const EGGS = item({ id: 'e', name: 'Яйця', category: 'meat-fish', quantity: 6 });

async function openAt(path = '/fridge') {
  await createMockAuthApi(0).loginEmail('marta@example.com', 'freecook26');
  const router = renderAppAt(path);
  return router;
}

async function openFridge() {
  const router = await openAt();
  await screen.findByRole('heading', { level: 1, name: 'Що всередині' });
  await screen.findByRole('tab', { name: /Категорії/ });
  return router;
}

function getCard(name: string) {
  const link = screen.getByRole('link', { name: `Редагувати: ${name}` });
  return link.closest('.fc-product') as HTMLElement;
}

function qtyOf(name: string) {
  return getCard(name).querySelector('.fc-product__qty')?.textContent;
}

describe('FridgePage', () => {
  beforeEach(() => {
    resetAuthMock();
    useAuthStore.setState({ accessToken: null, status: 'unknown' });
    resetFridgesMock([
      {
        id: FRIDGE_ID,
        name: 'Наш холодильник',
        role: 'owner',
        memberCount: 3,
        productCount: 4,
        isCurrent: true,
      },
    ]);
    resetFridgeItemsMock({ [FRIDGE_ID]: [YOGURT, SPINACH, TOMATOES, EGGS] });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows the count and who sees the fridge', async () => {
    await openFridge();
    expect(screen.getByText('4 продукти · бачать усі 3 учасники')).toBeTruthy();
  });

  it('groups by category in catalog order with counts, and groups collapse', async () => {
    await openFridge();
    const toggles = screen.getAllByRole('button', { expanded: true });
    expect(toggles.map((button) => button.textContent)).toEqual([
      'Молочне1 продукт',
      'М’ясо та риба1 продукт',
      'Овочі2 продукти',
    ]);

    fireEvent.click(toggles[2]);
    expect(toggles[2].getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Шпинат')).toBeNull();
    fireEvent.click(toggles[2]);
    expect(screen.getByText('Шпинат')).toBeTruthy();
  });

  it('lists all items, the ones that spoil first on top, with expiry badges', async () => {
    await openFridge();
    fireEvent.click(screen.getByRole('tab', { name: 'Усі · 4' }));

    const names = within(screen.getByRole('list', { name: /Усі продукти/ }))
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(names).toEqual(['Йогурт грецький', 'Шпинат', 'Помідори', 'Яйця']);
    expect(getCard('Йогурт грецький').querySelector('.fc-badge--urgent')?.textContent).toBe(
      'Вжити: до завтра',
    );
    expect(getCard('Шпинат').querySelector('.fc-badge--soon')?.textContent).toBe('Вжити: 2 дні');
    expect(getCard('Помідори').querySelector('.fc-badge--ok')?.textContent).toBe('Вжити: 5 днів');
    expect(getCard('Яйця').querySelector('.fc-badge')).toBeNull();
  });

  it('+ shows the new amount before the backend answers', async () => {
    // The backend never answers: what shows can only come from the list itself.
    vi.spyOn(fridgeItemsApi, 'updateItem').mockReturnValue(new Promise(() => undefined));
    await openFridge();

    fireEvent.click(screen.getByRole('button', { name: 'Збільшити кількість: Йогурт грецький' }));

    await waitFor(() => expect(qtyOf('Йогурт грецький')).toBe('450 г'));
    expect(fridgeItemsApi.updateItem).toHaveBeenCalledWith(FRIDGE_ID, 'y', { quantity: 450 });
  });

  it('+ saves the new amount, so a reload shows it', async () => {
    await openFridge();

    fireEvent.click(screen.getByRole('button', { name: 'Збільшити кількість: Помідори' }));

    await waitFor(() => expect(qtyOf('Помідори')).toBe('0,6 кг'));
    await waitFor(async () =>
      expect(
        (await fridgeItemsApi.listItems(FRIDGE_ID)).find((row) => row.id === 't')?.quantity,
      ).toBe(0.6),
    );
  });

  it('− uses the last bit up and «Повернути» brings back the old amount', async () => {
    await openFridge();

    fireEvent.click(screen.getByRole('button', { name: 'Зменшити кількість: Шпинат' }));

    expect(await screen.findByText('«Шпинат» закінчився')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Редагувати: Шпинат' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Повернути' }));

    await screen.findByRole('link', { name: 'Редагувати: Шпинат' });
    expect(qtyOf('Шпинат')).toBe('30 г');
    const saved = await fridgeItemsApi.listItems(FRIDGE_ID);
    expect(saved.find((row) => row.name === 'Шпинат')).toMatchObject({
      quantity: 30,
      category: 'vegetables',
      expiresAt: SPINACH.expiresAt,
    });
  });

  it('asks before deleting; «Скасувати» keeps the item', async () => {
    const remove = vi.spyOn(fridgeItemsApi, 'deleteItem');
    await openFridge();

    fireEvent.click(screen.getByRole('button', { name: 'Видалити: Яйця' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Видалити «Яйця»?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Скасувати' }));

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(remove).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Редагувати: Яйця' })).toBeTruthy();
  });

  it('deletes after the question and «Повернути» restores the same quantity', async () => {
    await openFridge();

    fireEvent.click(screen.getByRole('button', { name: 'Видалити: Йогурт грецький' }));
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Видалити' }),
    );

    expect(await screen.findByText('«Йогурт грецький» видалено')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Редагувати: Йогурт грецький' })).toBeNull();
    expect(
      (await fridgeItemsApi.listItems(FRIDGE_ID)).some((row) => row.name === 'Йогурт грецький'),
    ).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Повернути' }));
    await screen.findByRole('link', { name: 'Редагувати: Йогурт грецький' });
    expect(qtyOf('Йогурт грецький')).toBe('400 г');
  });

  it('rolls a change back and explains when the backend refuses', async () => {
    vi.spyOn(fridgeItemsApi, 'updateItem').mockRejectedValueOnce(new Error('offline'));
    await openFridge();

    fireEvent.click(screen.getByRole('button', { name: 'Збільшити кількість: Яйця' }));

    expect(await screen.findByText('Не вдалося зберегти зміну. Спробуйте ще раз.')).toBeTruthy();
    expect(qtyOf('Яйця')).toBe('6 шт');
  });

  it('searches by name or category and clears the search', async () => {
    await openFridge();
    const search = screen.getByRole('combobox', { name: 'Пошук продукту' });

    fireEvent.change(search, { target: { value: 'овочі' } });
    fireEvent.keyDown(search, { key: 'Enter' });

    expect(screen.getByText('Знайдено 2 продукти за «овочі»')).toBeTruthy();
    const results = within(screen.getByRole('list', { name: 'Результати пошуку' }))
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(results).toEqual(['Шпинат', 'Помідори']);

    fireEvent.click(screen.getByRole('button', { name: 'Скинути пошук' }));
    expect(screen.getByRole('tab', { name: 'Категорії · 3' })).toBeTruthy();
  });

  it('shows an empty fridge with a way to add', async () => {
    resetFridgeItemsMock({});
    await openAt();
    expect(await screen.findByText('Холодильник порожній')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: /Додати продукт/ }).length).toBeGreaterThan(0);
  });

  it('marks the Fridge tab active and opens from the home screen', async () => {
    const router = await openAt('/');
    fireEvent.click(await screen.findByRole('link', { name: 'Відкрити холодильник' }));
    await screen.findByRole('heading', { level: 1, name: 'Що всередині' });
    expect(router.getPathname()).toBe('/fridge');
    const nav = screen.getAllByRole('navigation', { name: 'Основна навігація' })[1];
    expect(
      within(nav).getByRole('link', { name: 'Холодильник' }).getAttribute('aria-current'),
    ).toBe('page');
  });
});

describe('AddProductSheet', () => {
  beforeEach(() => {
    resetAuthMock();
    useAuthStore.setState({ accessToken: null, status: 'unknown' });
    resetFridgesMock([
      {
        id: FRIDGE_ID,
        name: 'Наш холодильник',
        role: 'owner',
        memberCount: 1,
        productCount: 0,
        isCurrent: true,
      },
    ]);
    resetFridgeItemsMock({ [FRIDGE_ID]: [] });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  async function openForm() {
    const router = await openAt('/fridge/add');
    await screen.findByRole('heading', { level: 1, name: 'Додати продукт' });
    await screen.findByText('У «Наш холодильник»');
    return router;
  }

  it('adds a product with category, amount, unit and use-by preset', async () => {
    const add = vi.spyOn(fridgeItemsApi, 'addItem');
    const router = await openForm();

    fireEvent.change(screen.getByRole('combobox', { name: 'Назва' }), {
      target: { value: 'Сир твердий' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Молочне' }));
    fireEvent.change(screen.getByLabelText('Кількість'), { target: { value: '0,25' } });
    fireEvent.change(screen.getByLabelText('Одиниця'), { target: { value: 'kg' } });
    fireEvent.click(screen.getByRole('button', { name: 'Тиждень' }));
    fireEvent.click(screen.getByRole('button', { name: 'Додати в холодильник' }));

    await waitFor(() => expect(router.getPathname()).toBe('/fridge'));
    expect(add).toHaveBeenCalledWith(FRIDGE_ID, {
      name: 'Сир твердий',
      quantity: 0.25,
      unit: 'kg',
      catalogProduct: null,
      category: 'dairy',
      expiresAt: addDays(7),
    });
    expect(await screen.findByRole('link', { name: 'Редагувати: Сир твердий' })).toBeTruthy();
  });

  it('fills category and unit from a suggestion', async () => {
    const add = vi.spyOn(fridgeItemsApi, 'addItem');
    await openForm();
    const name = screen.getByRole('combobox', { name: 'Назва' });

    fireEvent.change(name, { target: { value: 'Моло' } });
    fireEvent.click(await screen.findByRole('option', { name: /Молоко/ }));
    expect((name as HTMLInputElement).value).toBe('Молоко');
    expect(screen.getByRole('button', { name: 'Молочне' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect((screen.getByLabelText('Одиниця') as HTMLSelectElement).value).toBe('l');

    fireEvent.change(screen.getByLabelText('Кількість'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Додати в холодильник' }));
    await waitFor(() =>
      expect(add).toHaveBeenCalledWith(
        FRIDGE_ID,
        expect.objectContaining({ name: 'Молоко', unit: 'l', category: 'dairy' }),
      ),
    );
  });

  it('explains a missing name and a wrong amount', async () => {
    const add = vi.spyOn(fridgeItemsApi, 'addItem');
    await openForm();

    fireEvent.change(screen.getByLabelText('Кількість'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Додати в холодильник' }));

    expect(screen.getByText('Введіть назву продукту.')).toBeTruthy();
    expect(screen.getByText('Вкажіть кількість більше нуля, наприклад 200 або 1,5.')).toBeTruthy();
    expect(add).not.toHaveBeenCalled();
  });

  it('«Додати й ще один» stays on the form, cleared', async () => {
    const router = await openForm();
    const name = screen.getByRole('combobox', { name: 'Назва' });

    fireEvent.change(name, { target: { value: 'Яблука' } });
    fireEvent.change(screen.getByLabelText('Кількість'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Додати й ще один' }));

    expect(await screen.findByText('«Яблука» додано. Можна вводити наступний.')).toBeTruthy();
    expect(router.getPathname()).toBe('/fridge/add');
    expect((name as HTMLInputElement).value).toBe('');
    expect((await fridgeItemsApi.listItems(FRIDGE_ID)).map((row) => row.name)).toEqual(['Яблука']);
  });

  it('offers the barcode scan and the receipt above the manual form', async () => {
    await openForm();
    expect(screen.getByRole('button', { name: 'Сканувати штрихкод' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Фото чека' })).toBeTruthy();
    expect(screen.getByText('або вручну')).toBeTruthy();
  });
});

describe('EditProductPage', () => {
  beforeEach(() => {
    resetAuthMock();
    useAuthStore.setState({ accessToken: null, status: 'unknown' });
    resetFridgesMock([
      {
        id: FRIDGE_ID,
        name: 'Наш холодильник',
        role: 'owner',
        memberCount: 2,
        productCount: 2,
        isCurrent: true,
      },
    ]);
    resetFridgeItemsMock({ [FRIDGE_ID]: [YOGURT, TOMATOES] });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  async function openEdit(itemId: string) {
    const router = await openAt(`/fridge/items/${itemId}`);
    await screen.findByRole('heading', { level: 1, name: 'Редагувати продукт' });
    return router;
  }

  it('shows who added it and when, and the AI Chef link', async () => {
    await openEdit('y');
    expect(await screen.findByText('Додали ви, 3 листопада')).toBeTruthy();
    expect(screen.getByText('вжити до завтра')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Що приготувати з «Йогурт грецький»?' })).toBeTruthy();
    cleanup();

    await openEdit('t');
    expect(await screen.findByText('Додано: Олексій, 3 листопада')).toBeTruthy();
  });

  it('saves only what changed and goes back to the fridge', async () => {
    const update = vi.spyOn(fridgeItemsApi, 'updateItem');
    const router = await openEdit('y');
    const name = await screen.findByLabelText('Назва');

    fireEvent.change(name, { target: { value: 'Йогурт' } });
    fireEvent.click(screen.getByRole('button', { name: 'Збільшити на 50 г' }));
    expect((screen.getByLabelText('Кількість, г') as HTMLInputElement).value).toBe('450');
    fireEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));

    await waitFor(() => expect(router.getPathname()).toBe('/fridge'));
    expect(update).toHaveBeenCalledWith(FRIDGE_ID, 'y', { name: 'Йогурт', quantity: 450 });
    expect(await screen.findByRole('link', { name: 'Редагувати: Йогурт' })).toBeTruthy();
  });

  it('deletes from the edit screen and offers «Повернути» on the fridge', async () => {
    const router = await openEdit('t');

    fireEvent.click(await screen.findByRole('button', { name: 'Видалити з холодильника' }));
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Видалити' }),
    );

    await waitFor(() => expect(router.getPathname()).toBe('/fridge'));
    expect(await screen.findByText('«Помідори» видалено')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Повернути' }));
    await screen.findByRole('link', { name: 'Редагувати: Помідори' });
    expect(qtyOf('Помідори')).toBe('0,5 кг');
  });

  it('explains an item that is not there any more', async () => {
    await openEdit('gone');
    expect(await screen.findByText('Цього продукту вже немає в холодильнику.')).toBeTruthy();
  });
});
