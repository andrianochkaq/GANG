import { AuthApiError } from './authErrors';
import { findMockChefRecipe } from './chefMock';
import { isProductUnit } from './fridgeItemsTypes';
import type { RecipeDetail, RecipeIngredient, RecipeSummary, RecipesApi } from './recipesTypes';

// In-memory stand-in for /api/recipes/, switched on with VITE_AUTH_MOCK=true.
// A Chef card is saved once: saving it again gives the first copy back.
const RESPONSE_DELAY_MS = 300;

type MockRecipe = RecipeDetail & { chefKey: string | null };

let recipes: MockRecipe[] = [];
let nextId = 1;

function wait(delayMs: number): Promise<void> {
  return delayMs > 0 ? new Promise((resolve) => setTimeout(resolve, delayMs)) : Promise.resolve();
}

function newId(): string {
  return `00000000-0000-4000-c000-${String(nextId++).padStart(12, '0')}`;
}

function toSummary(row: MockRecipe): RecipeSummary {
  return {
    id: row.id,
    title: row.title,
    servings: row.servings,
    minutes: row.minutes,
    photoUrl: row.photoUrl,
    isPhotoAiGenerated: row.isPhotoAiGenerated,
    photoStatus: row.photoStatus,
    photoMessage: row.photoMessage,
    kcalPerServing: row.kcalPerServing,
    source: row.source,
    createdAt: row.createdAt,
  };
}

function toDetail(row: MockRecipe): RecipeDetail {
  return {
    ...toSummary(row),
    description: row.description,
    ingredients: row.ingredients,
    steps: row.steps,
  };
}

function find(recipeId: string): MockRecipe {
  const row = recipes.find((item) => item.id === recipeId);
  if (!row) throw new AuthApiError('recipe_not_found', { status: 404 });
  return row;
}

function normalise(text: string): string {
  return text.trim().toLocaleLowerCase('uk');
}

export function resetRecipesMock(): void {
  recipes = [];
}

export function createMockRecipesApi(delayMs = RESPONSE_DELAY_MS): RecipesApi {
  return {
    async saveChefRecipe(messageId, recipeIndex) {
      await wait(delayMs);
      const chefKey = `${messageId}:${recipeIndex}`;
      const existing = recipes.find((row) => row.chefKey === chefKey);
      if (existing) return { recipe: toSummary(existing), isNew: false };
      const chefRecipe = findMockChefRecipe(messageId, recipeIndex);
      if (!chefRecipe) throw new AuthApiError('recipe_not_found', { status: 404 });
      const ingredients: RecipeIngredient[] = chefRecipe.ingredients.map((ingredient) => {
        const unit = ingredient.unit && isProductUnit(ingredient.unit) ? ingredient.unit : null;
        return {
          name: ingredient.name,
          catalogProduct: null,
          quantity: unit ? ingredient.quantity : null,
          unit,
        };
      });
      const saved: MockRecipe = {
        id: newId(),
        title: chefRecipe.title,
        description: '',
        servings: chefRecipe.servings,
        minutes: chefRecipe.minutes,
        photoUrl: '',
        isPhotoAiGenerated: false,
        photoStatus: '',
        photoMessage: '',
        kcalPerServing: chefRecipe.kcal,
        source: 'chef',
        createdAt: new Date().toISOString(),
        ingredients,
        steps: chefRecipe.steps,
        chefKey,
      };
      recipes = [saved, ...recipes];
      return { recipe: toSummary(saved), isNew: true };
    },
    async listRecipes(filter) {
      await wait(delayMs);
      const search = normalise(filter?.search ?? '');
      return recipes
        .filter((row) => !filter?.source || row.source === filter.source)
        .filter(
          (row) =>
            !search ||
            normalise(row.title).includes(search) ||
            row.ingredients.some((ingredient) => normalise(ingredient.name).includes(search)),
        )
        .map(toSummary);
    },
    async getRecipe(recipeId) {
      await wait(delayMs);
      return toDetail(find(recipeId));
    },
    async createRecipe(recipe) {
      await wait(delayMs);
      const created: MockRecipe = {
        ...recipe,
        id: newId(),
        minutes: recipe.minutes,
        isPhotoAiGenerated: false,
        photoStatus: '',
        photoMessage: '',
        kcalPerServing: null,
        source: 'own',
        createdAt: new Date().toISOString(),
        chefKey: null,
      };
      recipes = [created, ...recipes];
      return toDetail(created);
    },
    async updateRecipe(recipeId, recipe) {
      await wait(delayMs);
      const current = find(recipeId);
      const updated: MockRecipe = { ...current, ...recipe };
      recipes = recipes.map((row) => (row.id === recipeId ? updated : row));
      return toDetail(updated);
    },
    async deleteRecipe(recipeId) {
      await wait(delayMs);
      find(recipeId);
      recipes = recipes.filter((row) => row.id !== recipeId);
    },
    async requestRecipePhoto(recipeId) {
      await wait(delayMs);
      const current = find(recipeId);
      if (current.photoUrl) throw new AuthApiError('recipe_has_photo', { status: 400 });
      const updated: MockRecipe = { ...current, photoStatus: 'pending' };
      recipes = recipes.map((row) => (row.id === recipeId ? updated : row));
      return toDetail(updated);
    },
  };
}
