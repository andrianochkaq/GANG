import { focusManager } from '@tanstack/react-query';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { TFunction } from 'i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import i18n from '../../i18n';
import { createMockAuthApi, resetAuthMock } from '../../api/authMock';
import { fridgeItemsApi } from '../../api/fridgeItems';
import { toFridgeActivity, toFridgeItem } from '../../api/fridgeItemsHttp';
import { MOCK_USER, resetFridgeItemsMock } from '../../api/fridgeItemsMock';
import type { FridgeActivity, FridgeItem } from '../../api/fridgeItemsTypes';
import { resetFridgesMock } from '../../api/fridgesMock';
import { useAuthStore } from '../../store/authStore';
import { renderAppAt } from '../auth/authTestUtils';
import { actionText, isChangedAfterAdding, whenText, whoText } from './activityFormat';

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
const t = i18n.t.bind(i18n) as TFunction;

function entry(overrides: Partial<FridgeActivity> & Pick<FridgeActivity, 'id'>): FridgeActivity {
  return {
    itemId: null,
    itemName: 'Молоко',
    unit: 'l',
    delta: -1,
    quantityAfter: 0,
    reason: 'manual',
    kind: 'removed',
    userId: 'oleksii',
    userName: 'Олексій',
    at: new Date().toISOString(),
    ...overrides,
  };
}

const MILK: FridgeItem = {
  id: 'milk',
  name: 'Молоко',
  catalogProduct: null,
  category: 'dairy',
  quantity: 1,
  unit: 'l',
  expiresAt: null,
  openedAt: null,
  addedBy: 'me',
  addedByName: 'Марта',
  lastChangedBy: 'oleksii',
  lastChangedByName: 'Олексій',
  lastChangedAt: '2026-11-03T12:00:00Z',
  createdAt: '2026-11-03T10:00:00Z',
};

function seedFridge(memberCount: number) {
  resetFridgesMock([
    {
      id: FRIDGE_ID,
      name: 'Наш холодильник',
      role: 'owner',
      memberCount,
      productCount: 1,
      isCurrent: true,
    },
  ]);
}

async function openAt(path: string) {
  await createMockAuthApi(0).loginEmail('marta@example.com', 'freecook26');
  return renderAppAt(path);
}

describe('ActivityFeed', () => {
  beforeEach(() => {
    resetAuthMock();
    useAuthStore.setState({ accessToken: null, status: 'unknown' });
    seedFridge(2);
    resetFridgeItemsMock({ [FRIDGE_ID]: [MILK] });
  });

  afterEach(() => {
    cleanup();
  });

  it('shows who removed milk, though it is gone from the fridge', async () => {
    resetFridgeItemsMock(
      { [FRIDGE_ID]: [] },
      {
        [FRIDGE_ID]: [
          entry({ id: 'a2' }),
          entry({
            id: 'a1',
            itemId: 'eggs',
            itemName: 'Яйця',
            unit: 'pcs',
            delta: 10,
            quantityAfter: 10,
            kind: 'added',
            reason: 'receipt',
            userId: 'me',
            userName: 'Марта',
          }),
        ],
      },
    );
    await openAt('/fridge/activity');

    const list = await screen.findByRole('list', { name: 'Зміни в холодильнику, спершу нові' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText('Молоко')).toBeTruthy();
    expect(within(rows[0]).getByText('Видалено · Олексій')).toBeTruthy();
    // A removed item has no edit screen to open.
    expect(within(rows[0]).queryByRole('link')).toBeNull();
    // The signed-in user's own change reads «ви»; the reason shows when not manual.
    expect(within(rows[1]).getByText('Додано 10 шт · чек · ви')).toBeTruthy();
    expect(within(rows[1]).getByRole('link').getAttribute('href')).toBe('/fridge/items/eggs');
  });

  it('lists a delete made in the fridge, newest first', async () => {
    await fridgeItemsApi.deleteItem(FRIDGE_ID, 'milk');
    await openAt('/fridge/activity');

    const list = await screen.findByRole('list', { name: 'Зміни в холодильнику, спершу нові' });
    const [latest] = within(list).getAllByRole('listitem');
    expect(within(latest).getByText('Молоко')).toBeTruthy();
    expect(within(latest).getByText(`Видалено · ${MOCK_USER.name}`)).toBeTruthy();
  });

  it('says so when nothing changed yet', async () => {
    await openAt('/fridge/activity');
    expect(await screen.findByText(/Змін ще немає/)).toBeTruthy();
  });

  it('opens from the fridge header', async () => {
    await openAt('/fridge');
    fireEvent.click(await screen.findByRole('link', { name: 'Історія змін' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Історія змін' })).toBeTruthy();
  });
});

describe('ProductCard authors', () => {
  beforeEach(() => {
    resetAuthMock();
    useAuthStore.setState({ accessToken: null, status: 'unknown' });
    resetFridgeItemsMock({ [FRIDGE_ID]: [MILK] });
  });

  afterEach(() => {
    cleanup();
  });

  it('shows who changed it last in a shared fridge', async () => {
    seedFridge(2);
    await openAt('/fridge');
    expect(await screen.findByText('Змінено: Олексій, 3 листопада')).toBeTruthy();
  });

  it('shows no author when only the user sees the fridge', async () => {
    seedFridge(1);
    await openAt('/fridge');
    await screen.findByRole('link', { name: 'Редагувати: Молоко' });
    expect(screen.queryByText(/Змінено:/)).toBeNull();
  });

  it('shows who changed it last on the edit screen', async () => {
    seedFridge(2);
    await openAt('/fridge/items/milk');
    expect(await screen.findByText('Додали ви, 3 листопада')).toBeTruthy();
    expect(screen.getByText('Останні зміни: Олексій, 3 листопада')).toBeTruthy();
  });

  it('shows the removal to another member once the list loads again', async () => {
    seedFridge(2);
    await openAt('/fridge');
    await screen.findByRole('link', { name: 'Редагувати: Молоко' });
    // Member A deletes the milk; member B's open fridge refetches (on focus
    // here; every FRIDGE_POLL_MS while it stays open).
    await fridgeItemsApi.deleteItem(FRIDGE_ID, 'milk');
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: 'Редагувати: Молоко' })).toBeNull(),
    );
  });
});

describe('activity format', () => {
  const now = new Date(2026, 10, 30, 18, 0);

  it('names the user, a member, or a gone account', () => {
    expect(whoText(t, 'me', 'Марта', 'me')).toBe('ви');
    expect(whoText(t, 'o', 'Олексій', 'me')).toBe('Олексій');
    expect(whoText(t, null, '', 'me')).toBe('колишній учасник');
  });

  it('says today, yesterday or the day', () => {
    expect(whenText(t, new Date(2026, 10, 30, 14, 20).toISOString(), 'uk', now)).toBe(
      'сьогодні о 14:20',
    );
    expect(whenText(t, new Date(2026, 10, 29, 9, 5).toISOString(), 'uk', now)).toBe(
      'вчора о 09:05',
    );
    expect(whenText(t, new Date(2026, 9, 3, 9, 5).toISOString(), 'uk', now)).toBe('3 жовтня');
  });

  it('describes each kind of change', () => {
    const base = { unit: 'g' as const, reason: 'manual' as const };
    expect(actionText(t, { ...base, kind: 'added', delta: 400 })).toBe('Додано 400 г');
    expect(actionText(t, { ...base, kind: 'increased', delta: 100 })).toBe('+100 г');
    expect(actionText(t, { ...base, kind: 'decreased', delta: -100 })).toBe('−100 г');
    expect(actionText(t, { ...base, kind: 'removed', delta: -50 })).toBe('Видалено');
    expect(actionText(t, { ...base, kind: 'decreased', delta: -100, reason: 'recipe' })).toBe(
      '−100 г · рецепт',
    );
  });

  it('counts only a later change as a change', () => {
    const createdAt = '2026-11-03T10:00:00Z';
    expect(isChangedAfterAdding({ createdAt, lastChangedAt: null })).toBe(false);
    expect(isChangedAfterAdding({ createdAt, lastChangedAt: '2026-11-03T10:00:01Z' })).toBe(false);
    expect(isChangedAfterAdding({ createdAt, lastChangedAt: '2026-11-03T11:00:00Z' })).toBe(true);
  });
});

describe('fridge activity API mapping', () => {
  it('reads a removed item with no id left', () => {
    expect(
      toFridgeActivity({
        id: 'm1',
        item: null,
        item_name: 'Молоко',
        unit: 'l',
        delta: '-1.000',
        quantity_after: '0.000',
        reason: 'manual',
        kind: 'removed',
        user: 'u1',
        user_name: 'Олексій',
        at: '2026-11-30T10:00:00Z',
      }),
    ).toEqual({
      id: 'm1',
      itemId: null,
      itemName: 'Молоко',
      unit: 'l',
      delta: -1,
      quantityAfter: 0,
      reason: 'manual',
      kind: 'removed',
      userId: 'u1',
      userName: 'Олексій',
      at: '2026-11-30T10:00:00Z',
    });
  });

  it('reads who added and changed an item', () => {
    expect(
      toFridgeItem({
        id: 'i1',
        name: 'Молоко',
        catalog_product: null,
        category: 'dairy',
        quantity: '1.000',
        unit: 'l',
        expires_at: null,
        opened_at: null,
        added_by: 'u1',
        added_by_name: 'Марта',
        last_changed_by: 'u2',
        last_changed_by_name: 'Олексій',
        last_changed_at: '2026-11-30T10:00:00Z',
        created_at: '2026-11-28T10:00:00Z',
      }),
    ).toMatchObject({
      addedByName: 'Марта',
      lastChangedBy: 'u2',
      lastChangedByName: 'Олексій',
      lastChangedAt: '2026-11-30T10:00:00Z',
    });
  });
});
