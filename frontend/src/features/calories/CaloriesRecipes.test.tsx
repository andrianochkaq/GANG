import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../i18n';
import type { RecipeSummary } from '../../api/recipesTypes';
import CaloriesPage from './CaloriesPage';
import { toDateKey } from './caloriesDate';
import { foodTestState, renderCalories, resetFoodApi } from './caloriesTestUtils';

const recipeState = vi.hoisted(() => ({ recipes: [] as RecipeSummary[] }));

vi.mock('../../api/food', async () => {
  const { delegatingFoodApi } = await import('./caloriesTestUtils');
  return { foodApi: delegatingFoodApi };
});

vi.mock('../../api/recipes', () => ({
  recipesApi: {
    listRecipes: (filter?: { search?: string }) => {
      const search = (filter?.search ?? '').toLocaleLowerCase('uk');
      return Promise.resolve(
        recipeState.recipes.filter((recipe) =>
          recipe.title.toLocaleLowerCase('uk').includes(search),
        ),
      );
    },
  },
}));

// No fridge in these tests, so the product field is a plain text field.
vi.mock('../fridges/useFridges', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../fridges/useFridges')>()),
  useCurrentFridge: () => undefined,
}));

function makeRecipe(id: string, title: string, kcalPerServing: number | null): RecipeSummary {
  return {
    id,
    title,
    servings: 4,
    minutes: 40,
    photoUrl: '',
    isPhotoAiGenerated: false,
    photoStatus: '',
    photoMessage: '',
    kcalPerServing,
    source: 'own',
    createdAt: '2026-11-30T10:00:00Z',
  };
}

const BORSCHT = makeRecipe('recipe-borscht', 'Борщ', 350);
const SALAD = makeRecipe('recipe-salad', 'Салат', 120);
const UNKNOWN = makeRecipe('recipe-tea', 'Чай з травами', null);

async function openSheet() {
  fireEvent.click(await screen.findByRole('button', { name: 'Додати їжу' }));
  return screen.getByRole('dialog');
}

describe('CaloriesAddFoodSheet with saved recipes', () => {
  beforeEach(() => {
    resetFoodApi();
    recipeState.recipes = [BORSCHT, SALAD, UNKNOWN];
  });
  afterEach(cleanup);

  it('lists saved recipes with the calories of one serving', async () => {
    renderCalories(<CaloriesPage />);
    const dialog = await openSheet();

    const list = await within(dialog).findByRole('region', { name: 'Збережені рецепти' });
    expect(within(list).getByRole('button', { name: /Борщ/ }).textContent).toContain(
      '350 ккал на порцію',
    );
    expect(within(list).getByRole('button', { name: /Чай з травами/ }).textContent).toContain(
      'Калорії не пораховано',
    );
  });

  it('narrows the recipes down to the typed text', async () => {
    renderCalories(<CaloriesPage />);
    const dialog = await openSheet();
    await within(dialog).findByRole('button', { name: /Салат/ });

    fireEvent.change(within(dialog).getByLabelText('Продукт'), { target: { value: 'бор' } });

    await waitFor(() => expect(within(dialog).queryByRole('button', { name: /Салат/ })).toBeNull());
    expect(await within(dialog).findByRole('button', { name: /Борщ/ })).toBeTruthy();
  });

  it('logs 2 servings of a recipe as twice its calories per serving', async () => {
    const addEntry = vi.spyOn(foodTestState.api, 'addEntry');
    renderCalories(<CaloriesPage />);
    const dialog = await openSheet();

    fireEvent.click(await within(dialog).findByRole('button', { name: /Борщ/ }));
    expect(within(dialog).getByText('Борщ')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Обід' }));
    fireEvent.change(within(dialog).getByLabelText('Кількість порцій'), {
      target: { value: '2' },
    });
    expect(within(dialog).getByText('Разом близько 700 ккал.')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Додати' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(addEntry).toHaveBeenCalledWith({
      day: toDateKey(new Date()),
      meal: 'lunch',
      recipe: 'recipe-borscht',
      servings: 2,
    });
  });

  it('asks for a number of servings within the limits', async () => {
    renderCalories(<CaloriesPage />);
    const dialog = await openSheet();
    fireEvent.click(await within(dialog).findByRole('button', { name: /Салат/ }));

    fireEvent.change(within(dialog).getByLabelText('Кількість порцій'), {
      target: { value: '0' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Додати' }));

    expect((await within(dialog).findByRole('alert')).textContent).toBe(
      'Вкажіть кількість порцій від 0,1 до 100.',
    );
  });

  it('does not log a recipe whose calories are unknown', async () => {
    renderCalories(<CaloriesPage />);
    const dialog = await openSheet();
    fireEvent.click(await within(dialog).findByRole('button', { name: /Чай з травами/ }));

    expect(
      within(dialog).getByText(
        'Не вдалося порахувати калорії: у рецепті немає продуктів із каталогу.',
      ),
    ).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Додати' }).hasAttribute('disabled')).toBe(
      true,
    );
  });

  it('goes back to the search with «Змінити»', async () => {
    renderCalories(<CaloriesPage />);
    const dialog = await openSheet();
    fireEvent.click(await within(dialog).findByRole('button', { name: /Борщ/ }));

    fireEvent.click(within(dialog).getByRole('button', { name: 'Змінити' }));

    expect(within(dialog).getByLabelText('Продукт')).toBeTruthy();
    expect(await within(dialog).findByRole('button', { name: /Салат/ })).toBeTruthy();
  });
});
