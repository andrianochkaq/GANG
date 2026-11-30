export type FoodMeal = 'breakfast' | 'lunch' | 'dinner' | 'snack';

// The meals of a day in the order the diary shows them.
export const FOOD_MEALS: readonly FoodMeal[] = ['breakfast', 'lunch', 'dinner', 'snack'];

export type FoodTotals = {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
};

// The goals of the profile; null for a goal that is not set.
export type FoodGoals = {
  kcal: number | null;
  proteinG: number | null;
  fatG: number | null;
  carbsG: number | null;
};

// One food entry (GET /api/food-logs/).
export type FoodEntry = {
  id: string;
  day: string;
  meal: FoodMeal;
  name: string;
  amountG: number | null;
  servings: number | null;
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  isApproximate: boolean;
  catalogProduct: string | null;
  recipe: string | null;
  kcalPer100g: number | null;
  proteinPer100g: number | null;
  fatPer100g: number | null;
  carbsPer100g: number | null;
};

// A day of food: the entries, the totals against the goals and per meal.
export type FoodDay = {
  date: string;
  entries: FoodEntry[];
  totals: FoodTotals;
  goals: FoodGoals;
  meals: Record<FoodMeal, FoodTotals>;
};

type NewFoodEntryBase = {
  day: string;
  meal: FoodMeal;
};

// A new entry is a catalog product, a custom food or a recipe, like the API.
export type NewFoodEntry =
  | (NewFoodEntryBase & { kind: 'catalog'; catalogProduct: string; amountG: number })
  | (NewFoodEntryBase & {
      kind: 'custom';
      name: string;
      amountG: number;
      kcalPer100g: number;
      proteinPer100g: number;
      fatPer100g: number;
      carbsPer100g: number;
    })
  | (NewFoodEntryBase & { kind: 'recipe'; recipe: string; servings: number });

// The calorie part of /api/me/profile/.
export type CaloriesSettings = {
  isEnabled: boolean;
};

// One contract for the real backend (FC-604) and the mock used with
// VITE_AUTH_MOCK=true. Screens only talk to this interface.
export interface CaloriesApi {
  getSettings(): Promise<CaloriesSettings>;
  updateSettings(patch: Partial<CaloriesSettings>): Promise<CaloriesSettings>;
  getDay(date: string): Promise<FoodDay>;
  addEntry(entry: NewFoodEntry): Promise<FoodEntry>;
  removeEntry(entryId: string): Promise<void>;
}
