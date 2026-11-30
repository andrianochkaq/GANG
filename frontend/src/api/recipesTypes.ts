// The Recipe Journal API (/api/recipes/, FC-801 and FC-802).

// Who wrote it: the person, or the AI Chef (RecipeSource).
export type RecipeSource = 'own' | 'chef';

// One recipe of the journal list (RecipeListSerializer).
export type RecipeSummary = {
  id: string;
  title: string;
  servings: number;
  // null when not given.
  minutes: number | null;
  // Empty when there is no photo yet.
  photoUrl: string;
  source: RecipeSource;
  createdAt: string;
};

// `isNew` is false when this card was saved before: the backend gives the
// first copy back (200) instead of a second one (201).
export type SavedChefRecipe = { recipe: RecipeSummary; isNew: boolean };

export interface RecipesApi {
  // Saves one recipe of a Chef answer to the journal (POST from-chef/, FC-802).
  saveChefRecipe(messageId: string, recipeIndex: number): Promise<SavedChefRecipe>;
  // The first page of the journal, the newest first.
  listRecipes(): Promise<RecipeSummary[]>;
}
