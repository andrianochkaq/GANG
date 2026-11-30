import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../i18n';
import { createMockAuthApi, resetAuthMock } from '../../api/authMock';
import { chefApi } from '../../api/chef';
import { resetChefMock } from '../../api/chefMock';
import { fridgeItemsApi } from '../../api/fridgeItems';
import { resetFridgeItemsMock } from '../../api/fridgeItemsMock';
import type { FridgeItem } from '../../api/fridgeItemsTypes';
import { resetFridgesMock } from '../../api/fridgesMock';
import { useAuthStore } from '../../store/authStore';
import { useUserStore } from '../../store/userStore';
import { renderAppAt } from '../auth/authTestUtils';
import { useCookedPromptStore } from './cookedPromptStore';

vi.mock('../../api/auth', async () => {
  const { createMockAuthApi } = await import('../../api/authMock');
  return { authApi: createMockAuthApi(0), isAuthMockEnabled: () => true };
});

const profile = vi.hoisted(() => ({ gender: 'female' as 'female' | 'male' | undefined }));

vi.mock('../../api/profile', () => ({
  profileApi: {
    getProfile: () =>
      Promise.resolve({
        id: 'me',
        themeColor: 'white',
        isOnboardingDone: true,
        gender: profile.gender,
      }),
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

vi.mock('../../api/shoppingLists', async () => {
  const { createMockShoppingListsApi } = await import('../../api/shoppingListsMock');
  return { shoppingListsApi: createMockShoppingListsApi(0) };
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

// The mock recipe takes 300 g of yogurt, 2 eggs and 5 g of sugar from the
// fridge; flour is not there.
const ITEMS = [
  item({ id: 'yogurt', name: 'Йогурт грецький', quantity: 500, unit: 'g' }),
  item({ id: 'eggs', name: 'Яйця', quantity: 10, unit: 'pcs' }),
  item({ id: 'sugar', name: 'Цукор', quantity: 1, unit: 'kg' }),
  item({ id: 'milk', name: 'Молоко', quantity: 1, unit: 'l' }),
];

async function quantities() {
  const rows = await fridgeItemsApi.listItems(FRIDGE_ID);
  return Object.fromEntries(rows.map((row) => [row.id, row.quantity]));
}

// A recipe the Chef showed earlier: its view waits for an answer.
async function seedPendingRecipe() {
  const conversation = await chefApi.startConversation(FRIDGE_ID);
  const pair = await chefApi.sendMessage(conversation.id, 'Хочу сирники');
  return chefApi.recordRecipeView(pair.assistantMessage.id, 0);
}

async function openPrompt(path = '/') {
  await seedPendingRecipe();
  await createMockAuthApi(0).loginEmail('marta@example.com', 'freecook26');
  renderAppAt(path);
  return screen.findByRole('dialog', { name: 'Ти це готувала?' });
}

describe('CookedPrompt', () => {
  beforeEach(() => {
    resetAuthMock();
    useAuthStore.setState({ accessToken: null, status: 'unknown' });
    useUserStore.setState({ gender: null });
    useCookedPromptStore.setState({ queue: [], askedFor: null });
    profile.gender = 'female';
    resetFridgesMock([
      {
        id: FRIDGE_ID,
        name: 'Наш холодильник',
        role: 'owner',
        memberCount: 1,
        productCount: 4,
        isCurrent: true,
      },
    ]);
    resetFridgeItemsMock({ [FRIDGE_ID]: ITEMS });
    resetChefMock();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('asks about a recipe from the last 24 hours when the app opens', async () => {
    const dialog = await openPrompt();
    expect(within(dialog).getByText('Сирники з йогуртом')).toBeTruthy();
    expect((within(dialog).getByRole('radio', { name: 'Так' }) as HTMLInputElement).checked).toBe(
      false,
    );
  });

  it('uses the neutral question without a gender', async () => {
    profile.gender = undefined;
    await seedPendingRecipe();
    await createMockAuthApi(0).loginEmail('marta@example.com', 'freecook26');
    renderAppAt('/');
    expect(await screen.findByRole('dialog', { name: 'Ви це готували?' })).toBeTruthy();
  });

  it('«Ні» answers and leaves the fridge unchanged', async () => {
    const answer = vi.spyOn(chefApi, 'answerRecipeView');
    const writeOff = vi.spyOn(fridgeItemsApi, 'writeOff');
    const dialog = await openPrompt();
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Ні' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Готово' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(answer).toHaveBeenCalledWith(expect.any(String), false);
    expect(writeOff).not.toHaveBeenCalled();
    expect(await quantities()).toEqual({ yogurt: 500, eggs: 10, sugar: 1, milk: 1 });
    expect(await chefApi.listPendingRecipeViews()).toEqual([]);
  });

  it('«Так» and «Усі» take out exactly the recipe amounts', async () => {
    const writeOff = vi.spyOn(fridgeItemsApi, 'writeOff');
    const dialog = await openPrompt();
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Так' }));
    expect((within(dialog).getByRole('radio', { name: 'Усі' }) as HTMLInputElement).checked).toBe(
      true,
    );
    const list = await within(dialog).findByRole('list', { name: 'Що списати' });
    expect(within(list).getByText('300 г')).toBeTruthy();
    expect(within(list).getByText('2 шт')).toBeTruthy();
    expect(within(list).getByText('0,005 кг')).toBeTruthy();
    expect(within(list).getByText('Борошно 60 г')).toBeTruthy();
    expect(within(list).getByText('не з холодильника')).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Списати 3 продукти' }));
    expect(await screen.findByText('Списано 3 продукти.')).toBeTruthy();
    expect(writeOff).toHaveBeenCalledWith(
      FRIDGE_ID,
      [
        { item: 'yogurt', amount: 300 },
        { item: 'eggs', amount: 2 },
        { item: 'sugar', amount: 0.005 },
      ],
      'recipe',
    );
    expect(await quantities()).toEqual({ yogurt: 200, eggs: 8, sugar: 0.995, milk: 1 });
  });

  it('«Частково» takes out only the chosen items and amounts', async () => {
    const dialog = await openPrompt();
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Так' }));
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Частково' }));
    const yogurt = await within(dialog).findByLabelText('Скільки списати: Йогурт грецький, г');
    fireEvent.change(yogurt, { target: { value: '150' } });
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Яйця' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Списати 2 продукти' }));
    expect(await screen.findByText('Списано 2 продукти.')).toBeTruthy();
    expect(await quantities()).toEqual({ yogurt: 350, eggs: 10, sugar: 0.995, milk: 1 });
  });

  it('does not let a part be more than the fridge has', async () => {
    const dialog = await openPrompt();
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Так' }));
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Частково' }));
    const eggs = await within(dialog).findByLabelText('Скільки списати: Яйця, шт');
    fireEvent.change(eggs, { target: { value: '12' } });
    expect(within(dialog).getByText('Вкажіть число, не більше 10 шт.')).toBeTruthy();
    expect(
      (within(dialog).getByRole('button', { name: 'Готово' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('Undo in the toast puts every item back', async () => {
    const dialog = await openPrompt();
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Так' }));
    await within(dialog).findByRole('list', { name: 'Що списати' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Списати 3 продукти' }));
    await screen.findByText('Списано 3 продукти.');
    fireEvent.click(screen.getByRole('button', { name: 'Повернути' }));
    await waitFor(async () =>
      expect(await quantities()).toEqual({ yogurt: 500, eggs: 10, sugar: 1, milk: 1 }),
    );
    expect(screen.queryByText('Списано 3 продукти.')).toBeNull();
  });

  it('the toast goes away after 10 seconds', async () => {
    const dialog = await openPrompt();
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Так' }));
    await within(dialog).findByRole('list', { name: 'Що списати' });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Списати 3 продукти' }));
    await screen.findByText('Списано 3 продукти.');
    act(() => {
      vi.advanceTimersByTime(9_000);
    });
    expect(screen.getByText('Списано 3 продукти.')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(1_500);
    });
    expect(screen.queryByText('Списано 3 продукти.')).toBeNull();
  });

  it('asks only once per session', async () => {
    const dialog = await openPrompt();
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Ні' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Готово' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await seedPendingRecipe();
    cleanup();
    renderAppAt('/fridge');
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
