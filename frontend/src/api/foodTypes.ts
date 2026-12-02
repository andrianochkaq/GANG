// The food diary (GET/POST /api/food-logs/, FC-604).
export const FOOD_MEALS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export type FoodMeal = (typeof FOOD_MEALS)[number];

// Calories and grams of protein, fat and carbohydrates.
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

// Goal minus total; negative when the goal is passed, null without a goal.
export type FoodRemaining = FoodGoals;

export type FoodEntry = {
  id: string;
  day: string;
  meal: FoodMeal;
  name: string;
  amountG: number;
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  isApproximate: boolean;
};

export type FoodDay = {
  date: string;
  entries: FoodEntry[];
};

export type FoodMealTotals = {
  meal: FoodMeal;
  totals: FoodTotals;
};

export type FoodSummary = {
  date: string;
  totals: FoodTotals;
  goals: FoodGoals;
  remaining: FoodRemaining;
  // Every meal is listed, even an empty one, in the order of the day.
  meals: FoodMealTotals[];
};

type NewFoodEntryBase = {
  day: string;
  meal: FoodMeal;
  amountG: number;
};

// A recipe of the Recipe Journal (FC-804): the backend counts the calories
// from its catalog ingredients, so only the servings are sent.
export type NewFoodRecipeEntry = {
  day: string;
  meal: FoodMeal;
  recipe: string;
  servings: number;
};

// A product of the catalog brings its own values; a custom name needs the
// calories per 100 g.
export type NewFoodEntry =
  | (NewFoodEntryBase & { catalogProduct: string })
  | (NewFoodEntryBase & { name: string; kcalPer100g: number })
  | NewFoodRecipeEntry;

// FoodLogCreateSerializer.servings on the backend: one decimal place.
export const MIN_RECIPE_SERVINGS = 0.1;
export const MAX_RECIPE_SERVINGS = 100;
// FoodLogCreateSerializer.amount_g on the backend.
export const MIN_FOOD_AMOUNT_G = 0.1;
export const MAX_FOOD_AMOUNT_G = 10000;
// FoodLogCreateSerializer.name max_length on the backend.
export const FOOD_NAME_MAX_LENGTH = 120;

// One contract for the real backend and the mock used with
// VITE_AUTH_MOCK=true. Screens only talk to this interface.
export interface FoodApi {
  getDay(date: string): Promise<FoodDay>;
  getSummary(date: string): Promise<FoodSummary>;
  addEntry(entry: NewFoodEntry): Promise<FoodEntry>;
  removeEntry(entryId: string): Promise<void>;
}
