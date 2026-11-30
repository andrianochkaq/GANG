import { AuthApiError } from './authErrors';
import { findMockChefRecipe } from './chefMock';
import type { RecipeSummary, RecipesApi } from './recipesTypes';

// In-memory stand-in for /api/recipes/, switched on with VITE_AUTH_MOCK=true.
// A Chef card is saved once: saving it again gives the first copy back.
const RESPONSE_DELAY_MS = 300;

let recipes: (RecipeSummary & { chefKey: string | null })[] = [];
let nextId = 1;

function wait(delayMs: number): Promise<void> {
  return delayMs > 0 ? new Promise((resolve) => setTimeout(resolve, delayMs)) : Promise.resolve();
}

function newId(): string {
  return `00000000-0000-4000-c000-${String(nextId++).padStart(12, '0')}`;
}

function toSummary(row: (typeof recipes)[number]): RecipeSummary {
  return {
    id: row.id,
    title: row.title,
    servings: row.servings,
    minutes: row.minutes,
    photoUrl: row.photoUrl,
    source: row.source,
    createdAt: row.createdAt,
  };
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
      const saved = {
        id: newId(),
        title: chefRecipe.title,
        servings: chefRecipe.servings,
        minutes: chefRecipe.minutes,
        photoUrl: '',
        source: 'chef' as const,
        createdAt: new Date().toISOString(),
        chefKey,
      };
      recipes = [saved, ...recipes];
      return { recipe: toSummary(saved), isNew: true };
    },
    async listRecipes() {
      await wait(delayMs);
      return recipes.map(toSummary);
    },
  };
}
