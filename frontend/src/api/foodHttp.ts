import { z } from 'zod';

import { toAuthApiError } from './authErrors';
import { apiClient } from './client';
import { FOOD_MEALS } from './foodTypes';
import type {
  FoodApi,
  FoodDay,
  FoodEntry,
  FoodGoals,
  FoodRemaining,
  FoodSummary,
  FoodTotals,
  NewFoodEntry,
} from './foodTypes';

export const FOOD_LOGS_PATH = '/api/food-logs/';
export const FOOD_SUMMARY_PATH = '/api/food-logs/summary/';

// Decimals may arrive as strings ("231.0") or as numbers.
const decimalSchema = z.union([z.string(), z.number()]).transform((value) => Number(value));
const goalSchema = z.number().nullable();

const entrySchema = z.object({
  id: z.string(),
  day: z.string(),
  meal: z.enum(FOOD_MEALS),
  name: z.string(),
  amount_g: decimalSchema,
  kcal: decimalSchema,
  protein_g: decimalSchema,
  fat_g: decimalSchema,
  carbs_g: decimalSchema,
  is_approximate: z.boolean(),
});

const daySchema = z.object({
  date: z.string(),
  entries: z.array(entrySchema),
});

const totalsSchema = z.object({
  kcal: decimalSchema,
  protein_g: decimalSchema,
  fat_g: decimalSchema,
  carbs_g: decimalSchema,
});

const goalsSchema = z.object({
  kcal: goalSchema,
  protein_g: goalSchema,
  fat_g: goalSchema,
  carbs_g: goalSchema,
});

const remainingSchema = z.object({
  kcal: decimalSchema.nullable(),
  protein_g: decimalSchema.nullable(),
  fat_g: decimalSchema.nullable(),
  carbs_g: decimalSchema.nullable(),
});

const summarySchema = z.object({
  date: z.string(),
  totals: totalsSchema,
  goals: goalsSchema,
  remaining: remainingSchema,
  meals: z.array(z.object({ meal: z.enum(FOOD_MEALS), totals: totalsSchema })),
});

function toFoodTotals(data: z.infer<typeof totalsSchema>): FoodTotals {
  return {
    kcal: data.kcal,
    proteinG: data.protein_g,
    fatG: data.fat_g,
    carbsG: data.carbs_g,
  };
}

function toFoodGoals(data: z.infer<typeof goalsSchema> | z.infer<typeof remainingSchema>) {
  return {
    kcal: data.kcal,
    proteinG: data.protein_g,
    fatG: data.fat_g,
    carbsG: data.carbs_g,
  } satisfies FoodGoals & FoodRemaining;
}

function toEntry(data: z.infer<typeof entrySchema>): FoodEntry {
  return {
    id: data.id,
    day: data.day,
    meal: data.meal,
    name: data.name,
    amountG: data.amount_g,
    kcal: data.kcal,
    proteinG: data.protein_g,
    fatG: data.fat_g,
    carbsG: data.carbs_g,
    isApproximate: data.is_approximate,
  };
}

export function toFoodEntry(data: unknown): FoodEntry {
  return toEntry(entrySchema.parse(data));
}

export function toFoodDay(data: unknown): FoodDay {
  const parsed = daySchema.parse(data);
  return { date: parsed.date, entries: parsed.entries.map(toEntry) };
}

export function toFoodSummary(data: unknown): FoodSummary {
  const parsed = summarySchema.parse(data);
  return {
    date: parsed.date,
    totals: toFoodTotals(parsed.totals),
    goals: toFoodGoals(parsed.goals),
    remaining: toFoodGoals(parsed.remaining),
    meals: parsed.meals.map((item) => ({ meal: item.meal, totals: toFoodTotals(item.totals) })),
  };
}

// The backend keeps one decimal place for grams and for values per 100 g.
function roundToTenth(value: number): number {
  return Math.round(value * 10) / 10;
}

export function toFoodEntryBody(entry: NewFoodEntry): Record<string, unknown> {
  if ('recipe' in entry) {
    return {
      day: entry.day,
      meal: entry.meal,
      recipe: entry.recipe,
      servings: roundToTenth(entry.servings),
    };
  }
  const body = { day: entry.day, meal: entry.meal, amount_g: roundToTenth(entry.amountG) };
  if ('catalogProduct' in entry) {
    return { ...body, catalog_product: entry.catalogProduct };
  }
  return { ...body, name: entry.name, kcal_per_100g: roundToTenth(entry.kcalPer100g) };
}

export function foodEntryPath(entryId: string): string {
  return `${FOOD_LOGS_PATH}${encodeURIComponent(entryId)}/`;
}

export const httpFoodApi: FoodApi = {
  async getDay(date) {
    try {
      const response = await apiClient.get(FOOD_LOGS_PATH, { params: { date } });
      return toFoodDay(response.data);
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
  async getSummary(date) {
    try {
      const response = await apiClient.get(FOOD_SUMMARY_PATH, { params: { date } });
      return toFoodSummary(response.data);
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
  async addEntry(entry) {
    try {
      const response = await apiClient.post(FOOD_LOGS_PATH, toFoodEntryBody(entry));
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
