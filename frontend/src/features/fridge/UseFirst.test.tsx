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
import { isUrgent, pickUseFirst } from './useUseFirst';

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

const MILK = item({
  id: 'm',
  name: 'Молоко',
  category: 'dairy',
  unit: 'l',
  expiresAt: addDays(-1),
});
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
  quantity: 50,
  unit: 'g',
  expiresAt: addDays(3),
});
const CHEESE = item({
  id: 'c',
  name: 'Сир',
  category: 'dairy',
  quantity: 200,
  unit: 'g',
  openedAt: '2026-11-20T10:00:00Z',
});
const TOMATOES = item({
  id: 't',
  name: 'Помідори',
  category: 'vegetables',
  quantity: 0.5,
  unit: 'kg',
  expiresAt: addDays(4),
});
const EGGS = item({ id: 'e', name: 'Яйця', category: 'meat-fish', quantity: 6 });

function seed(rows: FridgeItem[]) {
  resetFridgesMock([
    {
      id: FRIDGE_ID,
      name: 'Наш холодильник',
      role: 'owner',
      memberCount: 1,
      productCount: rows.length,
      isCurrent: true,
    },
  ]);
  resetFridgeItemsMock({ [FRIDGE_ID]: rows });
}

async function openAt(path: string) {
  await createMockAuthApi(0).loginEmail('marta@example.com', 'freecook26');
  return renderAppAt(path);
}

async function openUseFirstTab() {
  const router = await openAt('/fridge');
  fireEvent.click(await screen.findByRole('tab', { name: /Використайте першими/ }));
  return router;
}

function tabNames() {
  return within(screen.getByRole('list', { name: 'Використайте першими' }))
    .getAllByRole('link', { name: /^Редагувати:/ })
    .map((link) => link.textContent);
}

describe('Use First', () => {
  beforeEach(() => {
    resetAuthMock();
    useAuthStore.setState({ accessToken: null, status: 'unknown' });
    seed([EGGS, TOMATOES, CHEESE, SPINACH, YOGURT, MILK]);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('is urgent when expired, within three days or opened', () => {
    expect([MILK, YOGURT, SPINACH, CHEESE, TOMATOES, EGGS].map((row) => isUrgent(row))).toEqual([
      true,
      true,
      true,
      true,
      false,
      false,
    ]);
  });

  it('keeps the endpoint order and shows the latest amounts', () => {
    const latest = { ...YOGURT, quantity: 450 };
    expect(pickUseFirst([SPINACH, EGGS, YOGURT], [latest, EGGS])).toEqual([latest]);
  });

  it('a fridge tab lists the urgent items: expired, soonest, then opened', async () => {
    await openUseFirstTab();
    expect(screen.getByRole('tab', { name: 'Використайте першими · 4' })).toBeTruthy();
    expect(tabNames()).toEqual(['Молоко', 'Йогурт грецький', 'Шпинат', 'Сир']);
  });

  it('shows the items in the order the endpoint returns', async () => {
    vi.spyOn(fridgeItemsApi, 'listUseFirst').mockResolvedValue([
      CHEESE,
      SPINACH,
      EGGS,
      MILK,
      YOGURT,
    ]);
    await openUseFirstTab();
    expect(tabNames()).toEqual(['Сир', 'Шпинат', 'Молоко', 'Йогурт грецький']);
  });

  it('each item opens AI Chef with «Приготувати з цим»', async () => {
    const router = await openUseFirstTab();
    const cook = screen.getByRole('link', { name: 'Приготувати з «Шпинат»' });
    expect(cook.textContent).toBe('Приготувати з цим');
    fireEvent.click(cook);
    await waitFor(() => expect(router.getPathname()).toBe('/chef'));
  });

  it('an item used up leaves the tab at once', async () => {
    await openUseFirstTab();
    fireEvent.click(screen.getByRole('button', { name: 'Зменшити кількість: Шпинат' }));
    await waitFor(() => expect(tabNames()).toEqual(['Молоко', 'Йогурт грецький', 'Сир']));
  });

  it('hides the tab and the home block when nothing is urgent', async () => {
    seed([TOMATOES, EGGS]);
    const useFirst = vi.spyOn(fridgeItemsApi, 'listUseFirst');
    await openAt('/');
    await screen.findByRole('link', { name: 'Відкрити холодильник' });
    await waitFor(() => expect(useFirst).toHaveBeenCalled());
    await useFirst.mock.results[0].value;
    expect(screen.queryByRole('heading', { name: 'Використайте першими' })).toBeNull();
    cleanup();

    await openAt('/fridge');
    await screen.findByRole('tab', { name: /Категорії/ });
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Категорії · 2',
      'Усі · 2',
    ]);
  });

  it('home shows the two most urgent and «Усі» opens the fridge tab', async () => {
    const router = await openAt('/');
    const heading = await screen.findByRole('heading', { name: 'Використайте першими' });
    const block = heading.closest('section') as HTMLElement;
    expect(
      within(block)
        .getAllByRole('listitem')
        .map((row) => row.textContent),
    ).toEqual(['Молоко · 1 лВжити: прострочено', 'Йогурт грецький · 400 гВжити: до завтра']);

    fireEvent.click(within(block).getByRole('link', { name: /Усі продукти/ }));
    await waitFor(() => expect(router.getPathname()).toBe('/fridge'));
    const tab = await screen.findByRole('tab', { name: 'Використайте першими · 4' });
    expect(tab.getAttribute('aria-selected')).toBe('true');
  });
});
