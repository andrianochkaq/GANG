import { z } from 'zod';

import { toAuthApiError } from './authErrors';
import { apiClient } from './client';
import type { RecipeSummary, RecipesApi } from './recipesTypes';

export const RECIPES_PATH = '/api/recipes/';
export const RECIPES_FROM_CHEF_PATH = `${RECIPES_PATH}from-chef/`;

// The fields RecipeSerializer and RecipeListSerializer share.
const summarySchema = z.object({
  id: z.string(),
  title: z.string(),
  servings: z.number(),
  cook_time_minutes: z.number().nullable(),
  photo_url: z.string().nullish(),
  source: z.enum(['own', 'chef']),
  created_at: z.string(),
});

export function toRecipeSummary(data: unknown): RecipeSummary {
  const row = summarySchema.parse(data);
  return {
    id: row.id,
    title: row.title,
    servings: row.servings,
    minutes: row.cook_time_minutes,
    photoUrl: row.photo_url ?? '',
    source: row.source,
    createdAt: row.created_at,
  };
}

const pageSchema = z.object({ results: z.array(z.unknown()) });

async function call<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request();
  } catch (error) {
    throw toAuthApiError(error);
  }
}

export const httpRecipesApi: RecipesApi = {
  saveChefRecipe(messageId, recipeIndex) {
    return call(async () => {
      const response = await apiClient.post(RECIPES_FROM_CHEF_PATH, {
        message: messageId,
        recipe_index: recipeIndex,
      });
      // 201: a new journal entry; 200: this card was saved before.
      return { recipe: toRecipeSummary(response.data), isNew: response.status === 201 };
    });
  },
  listRecipes() {
    return call(async () => {
      const response = await apiClient.get(RECIPES_PATH);
      return pageSchema.parse(response.data).results.map(toRecipeSummary);
    });
  },
};
