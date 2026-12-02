import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../i18n';
import { createMockAuthApi, resetAuthMock } from '../../api/authMock';
import { resetChefMock } from '../../api/chefMock';
import { resetFridgeItemsMock } from '../../api/fridgeItemsMock';
import { resetFridgesMock } from '../../api/fridgesMock';
import { resetRecipesMock } from '../../api/recipesMock';
import { resetShoppingListsMock } from '../../api/shoppingListsMock';
import { useAuthStore } from '../../store/authStore';
import { renderAppAt } from '../auth/authTestUtils';

vi.mock('../../api/auth', async () => {
  const { createMockAuthApi } = await import('../../api/authMock');
  return { authApi: createMockAuthApi(0), isAuthMockEnabled: () => true };
});

vi.mock('../../api/profile', () => ({
  profileApi: {
    getProfile: () =>
      Promise.resolve({ id: 'me', themeColor: 'white', isOnboardingDone: true, gender: 'female' }),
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

vi.mock('../../api/chef', async () => {
  const { createMockChefApi } = await import('../../api/chefMock');
  return { chefApi: createMockChefApi(0) };
});

vi.mock('../../api/recipes', async () => {
  const { createMockRecipesApi } = await import('../../api/recipesMock');
  return { recipesApi: createMockRecipesApi(0) };
});

const FRIDGE_ID = '11111111-1111-4111-8111-111111111111';

async function openAt(path: string) {
  await createMockAuthApi(0).loginEmail('marta@example.com', 'freecook26');
  renderAppAt(path);
}

describe('Recipe Journal', () => {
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
    resetShoppingListsMock({ [FRIDGE_ID]: [] });
    resetChefMock();
    resetRecipesMock();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows an empty journal with a way to add the first recipe', async () => {
    await openAt('/recipes');

    expect(await screen.findByText('У щоденнику ще немає рецептів.')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Додати рецепт' }).length).toBeGreaterThan(0);
  });

  it('creates, shows, edits and deletes a recipe without leaving the journal', async () => {
    await openAt('/recipes/new');

    fireEvent.change(await screen.findByLabelText('Назва'), { target: { value: 'Борщ' } });
    fireEvent.change(screen.getByLabelText('Інгредієнт 1'), { target: { value: 'Буряк' } });
    fireEvent.change(screen.getByLabelText('Кількість інгредієнта 1'), {
      target: { value: '300' },
    });
    fireEvent.change(screen.getByLabelText('Крок 1'), { target: { value: 'Зваріть бульйон.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Зберегти рецепт' }));

    // The recipe opens, and the ingredient is marked against the empty fridge.
    expect(await screen.findByRole('heading', { level: 1, name: 'Борщ' })).toBeTruthy();
    expect(await screen.findByText('немає')).toBeTruthy();
    expect(screen.getByText('Зваріть бульйон.')).toBeTruthy();

    fireEvent.click(screen.getByRole('link', { name: 'Змінити рецепт' }));
    const title = await screen.findByLabelText('Назва');
    expect((title as HTMLInputElement).value).toBe('Борщ');
    fireEvent.change(title, { target: { value: 'Борщ червоний' } });
    fireEvent.click(screen.getByRole('button', { name: 'Зберегти рецепт' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Борщ червоний' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Видалити рецепт' }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Видалити рецепт' }));
    expect(await screen.findByText('У щоденнику ще немає рецептів.')).toBeTruthy();
  });

  it('refuses a recipe without a title and says why', async () => {
    await openAt('/recipes/new');

    fireEvent.click(await screen.findByRole('button', { name: 'Зберегти рецепт' }));

    expect(await screen.findByText('Вкажіть назву рецепта.')).toBeTruthy();
  });
});
