import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../i18n';
import { createMockAuthApi, resetAuthMock } from '../../api/authMock';
import { resetFridgeItemsMock } from '../../api/fridgeItemsMock';
import type { FridgeItem } from '../../api/fridgeItemsTypes';
import { resetFridgesMock } from '../../api/fridgesMock';
import { toShoppingList } from '../../api/shoppingListsHttp';
import { resetShoppingListsMock } from '../../api/shoppingListsMock';
import type { ShoppingList } from '../../api/shoppingListsTypes';
import { useAuthStore } from '../../store/authStore';
import { renderAppAt } from '../auth/authTestUtils';
import { addDays } from '../fridge/productFormat';
import { countSpoilingSoon, displayName, greetingPart, initialsOf } from './homeFormat';

const profile = vi.hoisted(() => ({
  value: { id: 'me', name: 'Марта Коваль', themeColor: 'white', isOnboardingDone: true } as Record<
    string,
    unknown
  >,
}));

vi.mock('../../api/auth', async () => {
  const { createMockAuthApi } = await import('../../api/authMock');
  return { authApi: createMockAuthApi(0), isAuthMockEnabled: () => true };
});

vi.mock('../../api/profile', () => ({
  profileApi: {
    getProfile: () => Promise.resolve(profile.value),
    updateProfile: () => Promise.resolve(profile.value),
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

vi.mock('../../api/shoppingLists', async () => {
  const { createMockShoppingListsApi } = await import('../../api/shoppingListsMock');
  return { shoppingListsApi: createMockShoppingListsApi(0) };
});

const OURS = '11111111-1111-4111-8111-111111111111';
const DACHA = '22222222-2222-4222-8222-222222222222';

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

function list(overrides: Partial<ShoppingList> & Pick<ShoppingList, 'id' | 'name'>): ShoppingList {
  return { isArchived: false, itemCount: 0, boughtCount: 0, ...overrides };
}

const OUR_ITEMS = [
  item({ id: 'y', name: 'Йогурт', quantity: 400, unit: 'g', expiresAt: addDays(1) }),
  item({ id: 's', name: 'Шпинат', quantity: 150, unit: 'g', expiresAt: addDays(2) }),
  item({ id: 'm', name: 'Молоко', unit: 'l', expiresAt: addDays(-1) }),
  item({ id: 't', name: 'Помідори', expiresAt: addDays(6) }),
  item({ id: 'e', name: 'Яйця', quantity: 6 }),
];

async function openHome() {
  await createMockAuthApi(0).loginEmail('marta@example.com', 'freecook26');
  const router = renderAppAt('/');
  await screen.findByRole('heading', { level: 1, name: /^Добр/ });
  return router;
}

function stat(label: RegExp) {
  const term = screen.getByText(label, { selector: 'dt' });
  return term.parentElement?.querySelector('dd')?.textContent;
}

describe('HomePage', () => {
  beforeEach(() => {
    resetAuthMock();
    useAuthStore.setState({ accessToken: null, status: 'unknown' });
    profile.value = {
      id: 'me',
      name: 'Марта Коваль',
      themeColor: 'white',
      isOnboardingDone: true,
    };
    resetFridgesMock([
      {
        id: OURS,
        name: 'Наш холодильник',
        role: 'owner',
        memberCount: 3,
        productCount: 5,
        isCurrent: true,
      },
      {
        id: DACHA,
        name: 'На дачі',
        role: 'member',
        memberCount: 2,
        productCount: 1,
        isCurrent: false,
      },
    ]);
    resetFridgeItemsMock({
      [OURS]: OUR_ITEMS,
      [DACHA]: [item({ id: 'r', name: 'Рис', expiresAt: addDays(40) })],
    });
    resetShoppingListsMock({
      [OURS]: [
        list({ id: 'w', name: 'На тиждень', itemCount: 5, boughtCount: 2 }),
        list({ id: 'h', name: 'На вихідні', itemCount: 5 }),
        list({ id: 'a', name: 'Старий', itemCount: 4, isArchived: true }),
      ],
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('greets by the time of day', () => {
    expect(greetingPart(new Date(2026, 10, 28, 7))).toBe('morning');
    expect(greetingPart(new Date(2026, 10, 28, 13))).toBe('day');
    expect(greetingPart(new Date(2026, 10, 28, 19))).toBe('evening');
    expect(greetingPart(new Date(2026, 10, 28, 2))).toBe('night');
  });

  it('greets by the name, a chosen nickname, never a generated one', () => {
    expect(displayName({ name: 'Марта', nickname: 'marta' })).toBe('Марта');
    expect(displayName({ nickname: 'marta' })).toBe('marta');
    expect(displayName({ nickname: 'user_0123456789ab' })).toBe('');
    expect(displayName(undefined)).toBe('');
  });

  it('makes initials and counts what spoils soon', () => {
    expect(initialsOf(' марта  коваль ')).toBe('МК');
    expect(initialsOf('Олексій')).toBe('О');
    expect(countSpoilingSoon(OUR_ITEMS)).toBe(3);
  });

  it('greets by name and shows the current fridge with its members', async () => {
    await openHome();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/, Марта Коваль$/);
    expect(await screen.findByRole('link', { name: 'Наш холодильник · 3 учасники' })).toBeTruthy();
  });

  it('counts products and those spoiling soon from the fridge', async () => {
    await openHome();
    await waitFor(() => expect(stat(/^продукт/)).toBe('5'));
    expect(stat(/^скоро зіпсу/)).toBe('3');
  });

  it('shows the two most urgent items with «Усі»', async () => {
    await openHome();
    const block = (await screen.findByRole('heading', { name: 'Використайте першими' })).closest(
      'section',
    ) as HTMLElement;
    expect(
      within(block)
        .getAllByRole('listitem')
        .map((row) => row.textContent),
    ).toEqual(['Молоко · 1 лВжити: прострочено', 'Йогурт · 400 гВжити: до завтра']);
  });

  it('sums up the active shopping lists', async () => {
    await openHome();
    const card = await screen.findByRole('link', { name: /Покупки · 2 списки/ });
    expect(card.textContent).toContain('На тиждень: ще 3 · На вихідні: ще 5');
    expect(card.textContent).not.toContain('Старий');
  });

  it('says when there are no shopping lists', async () => {
    resetShoppingListsMock({});
    await openHome();
    expect(await screen.findByText('Списків поки немає')).toBeTruthy();
  });

  it('opens the profile from the initials and the fridge from «Відкрити»', async () => {
    const router = await openHome();
    const avatar = screen.getByRole('link', { name: 'Профіль: Марта Коваль' });
    expect(avatar.textContent).toBe('МК');
    fireEvent.click(screen.getByRole('link', { name: 'Відкрити холодильник' }));
    await waitFor(() => expect(router.getPathname()).toBe('/fridge'));
  });

  it('greets without a name and shows the profile icon', async () => {
    profile.value = { id: 'me', themeColor: 'white', isOnboardingDone: true };
    await openHome();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/^Добр\S+ \S+$/);
    expect(screen.getAllByRole('link', { name: 'Профіль' }).length).toBeGreaterThan(0);
  });

  it('switching fridge updates the whole screen', async () => {
    const router = await openHome();
    await waitFor(() => expect(stat(/^продукт/)).toBe('5'));

    fireEvent.click(await screen.findByRole('link', { name: 'Наш холодильник · 3 учасники' }));
    await waitFor(() => expect(router.getPathname()).toBe('/fridges'));
    const row = (await screen.findByText('На дачі')).closest('li') as HTMLElement;
    fireEvent.click(within(row).getAllByRole('button')[0]);

    await waitFor(() => expect(router.getPathname()).toBe('/'));
    await screen.findByRole('link', { name: 'На дачі · 2 учасники' });
    await waitFor(() => expect(stat(/^продукт/)).toBe('1'));
    expect(stat(/^скоро зіпсу/)).toBe('0');
    expect(screen.queryByRole('heading', { name: 'Використайте першими' })).toBeNull();
    expect(await screen.findByText('Списків поки немає')).toBeTruthy();
  });

  it('reads the lists the backend sends', () => {
    expect(
      toShoppingList({
        id: 'w',
        name: 'На тиждень',
        is_archived: false,
        created_by: 'u',
        created_at: '2026-11-28T10:00:00Z',
        item_count: 5,
        bought_count: 2,
      }),
    ).toEqual({ id: 'w', name: 'На тиждень', isArchived: false, itemCount: 5, boughtCount: 2 });
  });
});
