import { FOOD_MEALS } from './caloriesTypes';
import type {
  CaloriesApi,
  CaloriesSettings,
  FoodDay,
  FoodEntry,
  FoodMeal,
  FoodTotals,
  NewFoodEntry,
} from './caloriesTypes';

const RESPONSE_DELAY_MS = 300;
const GRAMS_BASE = 100;

// The goals of the mock profile; a real profile brings its own.
const MOCK_GOALS = { kcal: 2000, proteinG: 100, fatG: 70, carbsG: 250 };

// What a catalog product gives per 100 g in the mock (the real catalog has it).
const MOCK_PER_100G = { kcal: 100, proteinG: 5, fatG: 3, carbsG: 12 };

// A catalog product the mock knows by its id; any other id gets the default.
export type MockFoodProduct = {
  name: string;
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
};

function wait(delayMs: number): Promise<void> {
  return delayMs > 0 ? new Promise((resolve) => setTimeout(resolve, delayMs)) : Promise.resolve();
}

function sumEntries(entries: FoodEntry[]): FoodTotals {
  return entries.reduce<FoodTotals>(
    (total, entry) => ({
      kcal: total.kcal + entry.kcal,
      proteinG: total.proteinG + entry.proteinG,
      fatG: total.fatG + entry.fatG,
      carbsG: total.carbsG + entry.carbsG,
    }),
    { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 },
  );
}

// In-memory stand-in for the food API (FC-604), switched on with
// VITE_AUTH_MOCK=true.
export function createMockCaloriesApi(
  delayMs = RESPONSE_DELAY_MS,
  initialSettings: Partial<CaloriesSettings> = {},
  products: Record<string, MockFoodProduct> = {},
): CaloriesApi {
  let settings: CaloriesSettings = { isEnabled: true, ...initialSettings };
  let entries: FoodEntry[] = [];
  let nextId = 1;

  function buildEntry(request: NewFoodEntry): FoodEntry {
    const known = request.kind === 'catalog' ? products[request.catalogProduct] : undefined;
    const per100g =
      request.kind === 'custom'
        ? {
            kcal: request.kcalPer100g,
            proteinG: request.proteinPer100g,
            fatG: request.fatPer100g,
            carbsG: request.carbsPer100g,
          }
        : (known ?? MOCK_PER_100G);
    const amountG = request.kind === 'recipe' ? GRAMS_BASE * request.servings : request.amountG;
    const scale = amountG / GRAMS_BASE;
    nextId += 1;
    return {
      id: `mock-food-${nextId}`,
      day: request.day,
      meal: request.meal,
      name: getMockName(request, known),
      amountG: request.kind === 'recipe' ? null : request.amountG,
      servings: request.kind === 'recipe' ? request.servings : null,
      kcal: per100g.kcal * scale,
      proteinG: per100g.proteinG * scale,
      fatG: per100g.fatG * scale,
      carbsG: per100g.carbsG * scale,
      isApproximate: false,
      catalogProduct: request.kind === 'catalog' ? request.catalogProduct : null,
      recipe: request.kind === 'recipe' ? request.recipe : null,
      kcalPer100g: per100g.kcal,
      proteinPer100g: per100g.proteinG,
      fatPer100g: per100g.fatG,
      carbsPer100g: per100g.carbsG,
    };
  }

  function getMockName(request: NewFoodEntry, known?: MockFoodProduct): string {
    if (request.kind === 'custom') {
      return request.name;
    }
    if (request.kind === 'catalog') {
      return known?.name ?? request.catalogProduct;
    }
    return request.recipe;
  }

  return {
    async getSettings() {
      await wait(delayMs);
      return { ...settings };
    },
    async updateSettings(patch) {
      await wait(delayMs);
      settings = { ...settings, ...patch };
      return { ...settings };
    },
    async getDay(date): Promise<FoodDay> {
      await wait(delayMs);
      const dayEntries = entries.filter((entry) => entry.day === date);
      const meals = Object.fromEntries(
        FOOD_MEALS.map((meal) => [
          meal,
          sumEntries(dayEntries.filter((entry) => entry.meal === meal)),
        ]),
      ) as Record<FoodMeal, FoodTotals>;
      return {
        date,
        entries: dayEntries,
        totals: sumEntries(dayEntries),
        goals: { ...MOCK_GOALS },
        meals,
      };
    },
    async addEntry(request) {
      await wait(delayMs);
      const entry = buildEntry(request);
      entries = [...entries, entry];
      return entry;
    },
    async removeEntry(entryId) {
      await wait(delayMs);
      entries = entries.filter((entry) => entry.id !== entryId);
    },
  };
}
