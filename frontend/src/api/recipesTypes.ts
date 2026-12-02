// The Recipe Journal API (/api/recipes/, FC-801 and FC-802).
import type { ProductUnit } from './fridgeItemsTypes';

// Who wrote it: the person, or the AI Chef (RecipeSource).
export type RecipeSource = 'own' | 'chef';

// Where the photo stands (RecipePhotoStatus); empty when nobody asked for one.
export type RecipePhotoStatus = '' | 'pending' | 'ready' | 'failed' | 'limit_reached';

// One recipe of the journal list (RecipeListSerializer).
export type RecipeSummary = {
  id: string;
  title: string;
  servings: number;
  // null when not given.
  minutes: number | null;
  // Empty when there is no photo yet.
  photoUrl: string;
  // True for a picture the model made: the app labels it «Згенеровано AI».
  isPhotoAiGenerated: boolean;
  photoStatus: RecipePhotoStatus;
  // The sentence for `failed` and `limit_reached`; empty otherwise.
  photoMessage: string;
  // Calories of one serving from the catalog ingredients; null when none
  // of the ingredients could be counted.
  kcalPerServing: number | null;
  source: RecipeSource;
  createdAt: string;
};

// The amount and the unit come together or not at all («сіль за смаком»).
export type RecipeIngredient = {
  name: string;
  catalogProduct: string | null;
  quantity: number | null;
  unit: ProductUnit | null;
};

// A whole recipe (RecipeSerializer).
export type RecipeDetail = RecipeSummary & {
  description: string;
  ingredients: RecipeIngredient[];
  // In the order of the recipe.
  steps: string[];
};

// What a person sends to create or change a recipe (RecipeWriteSerializer).
export type RecipeInput = {
  title: string;
  description: string;
  servings: number;
  minutes: number | null;
  photoUrl: string;
  ingredients: RecipeIngredient[];
  steps: string[];
};

// The list filters: search by title or ingredient, and who wrote it.
export type RecipeFilter = { search?: string; source?: RecipeSource };

// RecipeWriteSerializer limits on the backend.
export const RECIPE_TITLE_MAX_LENGTH = 120;
export const RECIPE_MAX_SERVINGS = 100;
export const RECIPE_MAX_MINUTES = 1440;
export const RECIPE_MAX_INGREDIENTS = 50;
export const RECIPE_MAX_STEPS = 50;

// `isNew` is false when this card was saved before: the backend gives the
// first copy back (200) instead of a second one (201).
export type SavedChefRecipe = { recipe: RecipeSummary; isNew: boolean };

export interface RecipesApi {
  // Saves one recipe of a Chef answer to the journal (POST from-chef/, FC-802).
  saveChefRecipe(messageId: string, recipeIndex: number): Promise<SavedChefRecipe>;
  // The first page of the journal, the newest first.
  listRecipes(filter?: RecipeFilter): Promise<RecipeSummary[]>;
  getRecipe(recipeId: string): Promise<RecipeDetail>;
  createRecipe(recipe: RecipeInput): Promise<RecipeDetail>;
  updateRecipe(recipeId: string, recipe: RecipeInput): Promise<RecipeDetail>;
  deleteRecipe(recipeId: string): Promise<void>;
  // Asks for an AI photo of a recipe that has none; the photo comes later
  // (status `pending`), so the recipe is read again until it is ready.
  requestRecipePhoto(recipeId: string): Promise<RecipeDetail>;
}
