import { z } from 'zod';

import { toAuthApiError } from './authErrors';
import { apiClient } from './client';
import { isProductUnit } from './fridgeItemsTypes';
import type { RecipeDetail, RecipeInput, RecipeSummary, RecipesApi } from './recipesTypes';

export const RECIPES_PATH = '/api/recipes/';
export const RECIPES_FROM_CHEF_PATH = `${RECIPES_PATH}from-chef/`;

// Decimals may arrive as strings ("320.5", "0.500") or as numbers.
const decimalSchema = z.union([z.string(), z.number()]).transform((value) => Number(value));

// The fields RecipeSerializer and RecipeListSerializer share.
const summarySchema = z.object({
  id: z.string(),
  title: z.string(),
  servings: z.number(),
  cook_time_minutes: z.number().nullable(),
  photo_url: z.string().nullish(),
  photo_is_ai_generated: z.boolean().default(false),
  photo_status: z.enum(['', 'pending', 'ready', 'failed', 'limit_reached']).default(''),
  photo_message: z.string().default(''),
  kcal_per_serving: decimalSchema.nullish(),
  source: z.enum(['own', 'chef']),
  created_at: z.string(),
});

const ingredientSchema = z.object({
  name: z.string(),
  catalog_product: z.string().nullish(),
  quantity: decimalSchema.nullish(),
  unit: z
    .string()
    .nullish()
    .transform((value) => (value && isProductUnit(value) ? value : null)),
});

const detailSchema = summarySchema.extend({
  description: z.string().default(''),
  ingredients: z.array(ingredientSchema),
  steps: z.array(z.object({ text: z.string() })),
});

function toSummaryFields(row: z.infer<typeof summarySchema>): RecipeSummary {
  return {
    id: row.id,
    title: row.title,
    servings: row.servings,
    minutes: row.cook_time_minutes,
    photoUrl: row.photo_url ?? '',
    isPhotoAiGenerated: row.photo_is_ai_generated,
    photoStatus: row.photo_status,
    photoMessage: row.photo_message,
    kcalPerServing: row.kcal_per_serving ?? null,
    source: row.source,
    createdAt: row.created_at,
  };
}

export function toRecipeSummary(data: unknown): RecipeSummary {
  return toSummaryFields(summarySchema.parse(data));
}

export function toRecipeDetail(data: unknown): RecipeDetail {
  const row = detailSchema.parse(data);
  return {
    ...toSummaryFields(row),
    description: row.description,
    ingredients: row.ingredients.map((ingredient) => ({
      name: ingredient.name,
      catalogProduct: ingredient.catalog_product ?? null,
      quantity: ingredient.quantity ?? null,
      unit: ingredient.unit ?? null,
    })),
    steps: row.steps.map((step) => step.text),
  };
}

// The backend keeps up to three decimal places in an amount.
function roundAmount(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function toRecipeBody(recipe: RecipeInput): Record<string, unknown> {
  return {
    title: recipe.title,
    description: recipe.description,
    servings: recipe.servings,
    cook_time_minutes: recipe.minutes,
    photo_url: recipe.photoUrl,
    ingredients: recipe.ingredients.map((ingredient) => ({
      name: ingredient.name,
      catalog_product: ingredient.catalogProduct,
      quantity: ingredient.quantity === null ? null : roundAmount(ingredient.quantity),
      unit: ingredient.quantity === null ? '' : (ingredient.unit ?? ''),
    })),
    steps: recipe.steps.map((text) => ({ text })),
  };
}

export function recipePath(recipeId: string): string {
  return `${RECIPES_PATH}${encodeURIComponent(recipeId)}/`;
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
  listRecipes(filter) {
    return call(async () => {
      const search = filter?.search?.trim();
      const params = {
        ...(search ? { search } : {}),
        ...(filter?.source ? { source: filter.source } : {}),
      };
      const response = await apiClient.get(RECIPES_PATH, { params });
      return pageSchema.parse(response.data).results.map(toRecipeSummary);
    });
  },
  getRecipe(recipeId) {
    return call(async () => toRecipeDetail((await apiClient.get(recipePath(recipeId))).data));
  },
  createRecipe(recipe) {
    return call(async () =>
      toRecipeDetail((await apiClient.post(RECIPES_PATH, toRecipeBody(recipe))).data),
    );
  },
  updateRecipe(recipeId, recipe) {
    return call(async () =>
      toRecipeDetail((await apiClient.patch(recipePath(recipeId), toRecipeBody(recipe))).data),
    );
  },
  deleteRecipe(recipeId) {
    return call(async () => {
      await apiClient.delete(recipePath(recipeId));
    });
  },
  requestRecipePhoto(recipeId) {
    return call(async () =>
      toRecipeDetail((await apiClient.post(`${recipePath(recipeId)}generate-photo/`)).data),
    );
  },
};
