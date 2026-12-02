import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../i18n';
import { createMockAuthApi, resetAuthMock } from '../../api/authMock';
import { AuthApiError } from '../../api/authErrors';
import { resetChefMock } from '../../api/chefMock';
import { resetFridgeItemsMock } from '../../api/fridgeItemsMock';
import { resetFridgesMock } from '../../api/fridgesMock';
import { recipesApi } from '../../api/recipes';
import { toRecipeSummary } from '../../api/recipesHttp';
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

async function askForRecipe() {
  await createMockAuthApi(0).loginEmail('marta@example.com', 'freecook26');
  renderAppAt('/chef');
  await screen.findByText('Привітик! Що ти сьогодні хочеш поїсти?');
  fireEvent.change(screen.getByLabelText('Повідомлення AI-кухарю'), {
    target: { value: 'Хочу сирники' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Надіслати' }));
  return screen.findByRole('article', { name: 'Сирники з йогуртом' });
}

describe('Save to Recipe Journal on a Chef card', () => {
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

  it('saves the recipe, shows Saved and puts it in the journal list', async () => {
    const card = await askForRecipe();
    fireEvent.click(within(card).getByRole('button', { name: 'Зберегти в щоденник' }));

    expect(await within(card).findByText('Збережено в щоденнику')).toBeTruthy();
    expect(within(card).queryByRole('button', { name: 'Зберегти в щоденник' })).toBeNull();
    const journal = await recipesApi.listRecipes();
    expect(journal).toHaveLength(1);
    expect(journal[0]).toMatchObject({ title: 'Сирники з йогуртом', source: 'chef' });
  });

  it('says so when the save fails and lets the person try again', async () => {
    const save = vi
      .spyOn(recipesApi, 'saveChefRecipe')
      .mockRejectedValueOnce(new AuthApiError('unknown', { status: 500 }));
    const card = await askForRecipe();
    fireEvent.click(within(card).getByRole('button', { name: 'Зберегти в щоденник' }));

    expect(
      await within(card).findByText('Не вдалося зберегти рецепт. Спробуйте ще раз.'),
    ).toBeTruthy();
    fireEvent.click(within(card).getByRole('button', { name: 'Зберегти в щоденник' }));
    expect(await within(card).findByText('Збережено в щоденнику')).toBeTruthy();
    expect(save).toHaveBeenCalledTimes(2);
  });
});

describe('recipes API mapping', () => {
  it('reads a saved Chef recipe', () => {
    expect(
      toRecipeSummary({
        id: 'r1',
        title: 'Сирники з йогуртом',
        description: '',
        servings: 2,
        cook_time_minutes: 20,
        photo_url: '',
        photo_is_ai_generated: false,
        photo_status: 'pending',
        photo_message: '',
        source: 'chef',
        ingredients: [],
        steps: [],
        created_at: '2026-11-30T10:00:00Z',
        updated_at: '2026-11-30T10:00:00Z',
      }),
    ).toEqual({
      id: 'r1',
      title: 'Сирники з йогуртом',
      servings: 2,
      minutes: 20,
      photoUrl: '',
      isPhotoAiGenerated: false,
      photoStatus: 'pending',
      photoMessage: '',
      kcalPerServing: null,
      source: 'chef',
      createdAt: '2026-11-30T10:00:00Z',
    });
  });
});
