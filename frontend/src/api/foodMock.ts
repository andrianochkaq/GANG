import { FOOD_MEALS } from './foodTypes';
import type {
  FoodApi,
  FoodEntry,
  FoodGoals,
  FoodSummary,
  FoodTotals,
  NewFoodEntry,
} from './foodTypes';

const RESPONSE_DELAY_MS = 300;

// What a catalog product is worth in the mock, per 100 g.
const MOCK_CATALOG_PER_100G = { kcal: 100, proteinG: 10, fatG: 5, carbsG: 12 };
const MOCK_GOALS: FoodGoals = { kcal: 1800, proteinG: 110, fatG: 60, carbsG: 200 };

function wait(delayMs: number): Promise<void> {
  return delayMs > 0 ? new Promise((resolve) => setTimeout(resolve, delayMs)) : Promise.resolve();
}

function sumTotals(entries: readonly FoodEntry[]): FoodTotals {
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

function subtractGoal(goal: number | null, total: number): number | null {
  return goal === null ? null : goal - total;
}

// In-memory stand-in for the food API (FC-604), switched on with
// VITE_AUTH_MOCK=true.
export function createMockFoodApi(
  delayMs = RESPONSE_DELAY_MS,
  goals: FoodGoals = MOCK_GOALS,
): FoodApi {
  let entries: FoodEntry[] = [];
  let nextId = 1;

  function listDay(date: string): FoodEntry[] {
    return entries.filter((entry) => entry.day === date);
  }

  return {
    async getDay(date) {
      await wait(delayMs);
      return { date, entries: listDay(date) };
    },
    async getSummary(date): Promise<FoodSummary> {
      await wait(delayMs);
      const dayEntries = listDay(date);
      const totals = sumTotals(dayEntries);
      return {
        date,
        totals,
        goals,
        remaining: {
          kcal: subtractGoal(goals.kcal, totals.kcal),
          proteinG: subtractGoal(goals.proteinG, totals.proteinG),
          fatG: subtractGoal(goals.fatG, totals.fatG),
          carbsG: subtractGoal(goals.carbsG, totals.carbsG),
        },
        meals: FOOD_MEALS.map((meal) => ({
          meal,
          totals: sumTotals(dayEntries.filter((entry) => entry.meal === meal)),
        })),
      };
    },
    async addEntry(newEntry: NewFoodEntry) {
      await wait(delayMs);
      if ('recipe' in newEntry) {
        // The mock cannot count a recipe; the real backend does (FC-804).
        const recipeEntry: FoodEntry = {
          id: `mock-food-${nextId}`,
          day: newEntry.day,
          meal: newEntry.meal,
          name: 'Recipe',
          amountG: newEntry.servings * 100,
          kcal: newEntry.servings * MOCK_CATALOG_PER_100G.kcal,
          proteinG: 0,
          fatG: 0,
          carbsG: 0,
          isApproximate: true,
        };
        nextId += 1;
        entries = [...entries, recipeEntry];
        return recipeEntry;
      }
      const factor = newEntry.amountG / 100;
      const per100g =
        'catalogProduct' in newEntry
          ? MOCK_CATALOG_PER_100G
          : { kcal: newEntry.kcalPer100g, proteinG: 0, fatG: 0, carbsG: 0 };
      const entry: FoodEntry = {
        id: `mock-food-${nextId}`,
        day: newEntry.day,
        meal: newEntry.meal,
        name: 'name' in newEntry ? newEntry.name : 'Catalog product',
        amountG: newEntry.amountG,
        kcal: per100g.kcal * factor,
        proteinG: per100g.proteinG * factor,
        fatG: per100g.fatG * factor,
        carbsG: per100g.carbsG * factor,
        isApproximate: false,
      };
      nextId += 1;
      entries = [...entries, entry];
      return entry;
    },
    async removeEntry(entryId) {
      await wait(delayMs);
      entries = entries.filter((entry) => entry.id !== entryId);
    },
  };
}
