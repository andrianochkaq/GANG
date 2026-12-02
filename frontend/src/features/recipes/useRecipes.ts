import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';

import { foodApi } from '../../api/food';
import type { FoodMeal } from '../../api/foodTypes';
import { recipesApi } from '../../api/recipes';
import type {
  RecipeDetail,
  RecipeFilter,
  RecipeInput,
  RecipeSummary,
} from '../../api/recipesTypes';
import { FOOD_KEY } from '../calories/useCalories';
import { RECIPES_KEY } from '../chef/useChef';
import { toIsoDate } from '../fridge/productFormat';
import { getAvailability } from './recipeAvailability';
import type { IngredientAvailability } from './recipeAvailability';
import { useCurrentFridge } from '../fridges/useFridges';
import { useFridgeItems } from '../fridge/useFridgeItems';

// A requested photo takes a while: the recipe is read again this often
// while its photo is pending.
export const PHOTO_POLL_MS = 3_000;

export function recipeListKey(filter: RecipeFilter) {
  return [...RECIPES_KEY, 'list', filter.search ?? '', filter.source ?? 'all'] as const;
}

export function recipeDetailKey(recipeId: string) {
  return [...RECIPES_KEY, 'detail', recipeId] as const;
}

// The journal list. gcTime 0 drops it with the protected area, so the next
// account never sees it (like the profile). It is read again while any
// photo is pending, so a ready picture replaces the placeholder.
export function useRecipeList(filter: RecipeFilter) {
  return useQuery({
    queryKey: recipeListKey(filter),
    queryFn: () => recipesApi.listRecipes(filter),
    gcTime: 0,
    refetchInterval: (query) =>
      query.state.data?.some((recipe) => recipe.photoStatus === 'pending') ? PHOTO_POLL_MS : false,
  });
}

export function useRecipe(recipeId: string | undefined) {
  return useQuery({
    queryKey: recipeDetailKey(recipeId ?? 'none'),
    queryFn: () => recipesApi.getRecipe(recipeId as string),
    enabled: Boolean(recipeId),
    gcTime: 0,
    refetchInterval: (query) =>
      query.state.data?.photoStatus === 'pending' ? PHOTO_POLL_MS : false,
  });
}

// The ingredients of every recipe on screen, to tell which are at home.
// The list has no ingredients, so each recipe is read once (and kept for
// the detail screen).
export function useRecipeDetails(recipes: readonly RecipeSummary[]) {
  return useQueries({
    queries: recipes.map((recipe) => ({
      queryKey: recipeDetailKey(recipe.id),
      queryFn: () => recipesApi.getRecipe(recipe.id),
      staleTime: 60_000,
      gcTime: 0,
    })),
  });
}

// The ingredients of a recipe against the items of the current fridge.
// Undefined while either is loading; `fridgeId` is undefined without one.
export function useAvailability(recipes: readonly (RecipeDetail | undefined)[]): {
  fridgeId: string | undefined;
  rows: (IngredientAvailability[] | undefined)[];
  isLoading: boolean;
  isError: boolean;
} {
  const fridge = useCurrentFridge();
  const items = useFridgeItems(fridge?.id, { isShared: (fridge?.memberCount ?? 1) > 1 });
  return {
    fridgeId: fridge?.id,
    rows: recipes.map((recipe) =>
      recipe && items.data ? getAvailability(recipe.ingredients, items.data) : undefined,
    ),
    isLoading: !fridge || items.isPending,
    isError: items.isError,
  };
}

// A change to the journal makes every list and detail stale.
function useRefreshRecipes() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: RECIPES_KEY });
}

type SaveVariables = { recipeId: string | null; recipe: RecipeInput };

// Creates a recipe, or changes it when `recipeId` is given.
export function useSaveRecipe() {
  const queryClient = useQueryClient();
  const refresh = useRefreshRecipes();
  return useMutation({
    mutationFn: ({ recipeId, recipe }: SaveVariables) =>
      recipeId ? recipesApi.updateRecipe(recipeId, recipe) : recipesApi.createRecipe(recipe),
    onSuccess: (saved) => {
      queryClient.setQueryData(recipeDetailKey(saved.id), saved);
      void refresh();
    },
  });
}

export function useDeleteRecipe() {
  const refresh = useRefreshRecipes();
  return useMutation({
    mutationFn: (recipeId: string) => recipesApi.deleteRecipe(recipeId),
    onSuccess: () => refresh(),
  });
}

export function useRequestRecipePhoto() {
  const queryClient = useQueryClient();
  const refresh = useRefreshRecipes();
  return useMutation({
    mutationFn: (recipeId: string) => recipesApi.requestRecipePhoto(recipeId),
    onSuccess: (recipe) => {
      queryClient.setQueryData(recipeDetailKey(recipe.id), recipe);
      void refresh();
    },
  });
}

type LogMealVariables = { recipeId: string; meal: FoodMeal; servings: number };

// «Записати як прийом їжі»: the servings go to today's calorie tracker; the
// backend counts the calories from the recipe (FC-804).
export function useLogRecipeMeal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ recipeId, meal, servings }: LogMealVariables) =>
      foodApi.addEntry({ day: toIsoDate(new Date()), meal, recipe: recipeId, servings }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: FOOD_KEY }),
  });
}
