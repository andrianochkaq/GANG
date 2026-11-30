import { z } from 'zod';

import { toAuthApiError } from './authErrors';
import { apiClient } from './client';
import { FOOD_MEALS } from './caloriesTypes';
import type {
  CaloriesApi,
  CaloriesSettings,
  FoodDay,
  FoodEntry,
  FoodGoals,
  FoodMeal,
  FoodTotals,
  NewFoodEntry,
} from './caloriesTypes';

export const FOOD_LOGS_PATH = '/api/food-logs/';
export const FOOD_SUMMARY_PATH = '/api/food-logs/summary/';
export const CALORIES_SETTINGS_PATH = '/api/me/profile/';

// Decimals come from the backend as strings ("12.5").
const decimalSchema = z.union([z.string(), z.number()]).transform(Number);
const optionalDecimalSchema = decimalSchema.nullable().optional();

const mealSchema = z.enum(['breakfast', 'lunch', 'dinner', 'snack']);

const entrySchema = z.object({
  id: z.string(),
  day: z.string(),
  meal: mealSchema,
  name: z.string(),
  amount_g: optionalDecimalSchema,
  servings: optionalDecimalSchema,
  kcal: decimalSchema,
  protein_g: decimalSchema,
  fat_g: decimalSchema,
  carbs_g: decimalSchema,
  is_approximate: z.boolean(),
  catalog_product: z.string().nullable().optional(),
  recipe: z.string().nullable().optional(),
  kcal_per_100g: optionalDecimalSchema,
  protein_per_100g: optionalDecimalSchema,
  fat_per_100g: optionalDecimalSchema,
  carbs_per_100g: optionalDecimalSchema,
});

const entryListSchema = z.object({ date: z.string(), entries: z.array(entrySchema) });

const totalsSchema = z.object({
  kcal: decimalSchema,
  protein_g: decimalSchema,
  fat_g: decimalSchema,
  carbs_g: decimalSchema,
});

const goalsSchema = z.object({
  kcal: z.number().nullable(),
  protein_g: z.number().nullable(),
  fat_g: z.number().nullable(),
  carbs_g: z.number().nullable(),
});

const summarySchema = z.object({
  date: z.string(),
  totals: totalsSchema,
  goals: goalsSchema,
  meals: z.array(z.object({ meal: mealSchema, totals: totalsSchema })),
});

const settingsSchema = z.object({ is_calories_enabled: z.boolean() });

export function toFoodEntry(data: unknown): FoodEntry {
  const row = entrySchema.parse(data);
  return {
    id: row.id,
    day: row.day,
    meal: row.meal,
    name: row.name,
    amountG: row.amount_g ?? null,
    servings: row.servings ?? null,
    kcal: row.kcal,
    proteinG: row.protein_g,
    fatG: row.fat_g,
    carbsG: row.carbs_g,
    isApproximate: row.is_approximate,
    catalogProduct: row.catalog_product ?? null,
    recipe: row.recipe ?? null,
    kcalPer100g: row.kcal_per_100g ?? null,
    proteinPer100g: row.protein_per_100g ?? null,
    fatPer100g: row.fat_per_100g ?? null,
    carbsPer100g: row.carbs_per_100g ?? null,
  };
}

function toFoodTotals(row: z.infer<typeof totalsSchema>): FoodTotals {
  return { kcal: row.kcal, proteinG: row.protein_g, fatG: row.fat_g, carbsG: row.carbs_g };
}

function toFoodGoals(row: z.infer<typeof goalsSchema>): FoodGoals {
  return { kcal: row.kcal, proteinG: row.protein_g, fatG: row.fat_g, carbsG: row.carbs_g };
}

export function toFoodDay(entriesData: unknown, summaryData: unknown): FoodDay {
  const list = entryListSchema.parse(entriesData);
  const summary = summarySchema.parse(summaryData);
  const empty: FoodTotals = { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 };
  const meals = Object.fromEntries(FOOD_MEALS.map((meal) => [meal, empty])) as Record<
    FoodMeal,
    FoodTotals
  >;
  for (const row of summary.meals) {
    meals[row.meal] = toFoodTotals(row.totals);
  }
  return {
    date: summary.date,
    entries: list.entries.map((entry) => toFoodEntry(entry)),
    totals: toFoodTotals(summary.totals),
    goals: toFoodGoals(summary.goals),
    meals,
  };
}

export function toCaloriesSettings(data: unknown): CaloriesSettings {
  return { isEnabled: settingsSchema.parse(data).is_calories_enabled };
}

// The POST body in the API's snake_case; a catalog product, a custom food
// or a recipe, never a mix.
export function toNewFoodEntryBody(entry: NewFoodEntry): Record<string, unknown> {
  const base = { day: entry.day, meal: entry.meal };
  if (entry.kind === 'catalog') {
    return { ...base, catalog_product: entry.catalogProduct, amount_g: entry.amountG };
  }
  if (entry.kind === 'recipe') {
    return { ...base, recipe: entry.recipe, servings: entry.servings };
  }
  return {
    ...base,
    name: entry.name,
    amount_g: entry.amountG,
    kcal_per_100g: entry.kcalPer100g,
    protein_per_100g: entry.proteinPer100g,
    fat_per_100g: entry.fatPer100g,
    carbs_per_100g: entry.carbsPer100g,
  };
}

export function foodEntryPath(entryId: string): string {
  return `${FOOD_LOGS_PATH}${encodeURIComponent(entryId)}/`;
}

export const httpCaloriesApi: CaloriesApi = {
  async getSettings() {
    try {
      const response = await apiClient.get(CALORIES_SETTINGS_PATH);
      return toCaloriesSettings(response.data);
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
  async updateSettings(patch) {
    try {
      const body: Record<string, unknown> = {};
      if (patch.isEnabled !== undefined) {
        body.is_calories_enabled = patch.isEnabled;
      }
      const response = await apiClient.patch(CALORIES_SETTINGS_PATH, body);
      return toCaloriesSettings(response.data);
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
  async getDay(date) {
    try {
      const params = { date };
      const [entries, summary] = await Promise.all([
        apiClient.get(FOOD_LOGS_PATH, { params }),
        apiClient.get(FOOD_SUMMARY_PATH, { params }),
      ]);
      return toFoodDay(entries.data, summary.data);
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
  async addEntry(entry) {
    try {
      const response = await apiClient.post(FOOD_LOGS_PATH, toNewFoodEntryBody(entry));
      return toFoodEntry(response.data);
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
  async removeEntry(entryId) {
    try {
      await apiClient.delete(foodEntryPath(entryId));
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
};
