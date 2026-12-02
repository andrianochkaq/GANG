import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { recipesApi } from '../../api/recipes';
import type { RecipeFilter, RecipeSummary } from '../../api/recipesTypes';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { SUGGESTION_DEBOUNCE_MS } from '../fridges/useProductSuggestions';
import { recipeListKey } from '../recipes/useRecipes';
import { formatNumber } from './caloriesFormat';

type CaloriesRecipeOptionsProps = {
  // The text typed in the product field; empty shows the newest recipes.
  searchText: string;
  onSelect: (recipe: RecipeSummary) => void;
};

// The sheet lists only a few recipes; the search narrows the rest down.
export const RECIPE_OPTIONS_LIMIT = 5;

// Saved recipes of the Recipe Journal under the product field of the add-food
// sheet (FC-806). The list follows the typed text by title or ingredient and
// hides itself while it first loads, fails or finds nothing. While a new
// search loads, the last list stays, so it does not blink as the person types.
export default function CaloriesRecipeOptions({
  searchText,
  onSelect,
}: CaloriesRecipeOptionsProps) {
  const { t } = useTranslation();
  const search = useDebouncedValue(searchText.trim(), SUGGESTION_DEBOUNCE_MS);
  const filter: RecipeFilter = search ? { search } : {};
  const { data } = useQuery({
    queryKey: recipeListKey(filter),
    queryFn: () => recipesApi.listRecipes(filter),
    gcTime: 0,
    placeholderData: keepPreviousData,
  });
  const recipes = (data ?? []).slice(0, RECIPE_OPTIONS_LIMIT);

  if (recipes.length === 0) {
    return null;
  }

  return (
    <section className="fc-field" aria-labelledby="calories-add-recipes">
      <h3 id="calories-add-recipes" className="fc-field__label">
        {t('calories.add.recipes')}
      </h3>
      <div className="fc-list">
        {recipes.map((recipe) => (
          <button
            key={recipe.id}
            type="button"
            className="fc-listrow"
            style={{ width: '100%', textAlign: 'left' }}
            onClick={() => onSelect(recipe)}
          >
            <span className="fc-listrow__main">
              <span className="fc-listrow__title">{recipe.title}</span>
              <span className="fc-listrow__meta">
                {recipe.kcalPerServing === null
                  ? t('calories.add.recipeKcalUnknown')
                  : t('calories.add.recipeKcal', { kcal: formatNumber(recipe.kcalPerServing) })}
              </span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
