import type { TFunction } from 'i18next';

import type { RecipeSummary } from '../../api/recipesTypes';
import { formatQuantity } from '../fridge/productFormat';
import type { IngredientAvailability } from './recipeAvailability';
import { getMissingNames } from './recipeAvailability';

// «1 порція · 15 хв · 320 ккал»: the facts the card shows, « · » between
// them; a fact that is not known is left out.
export function recipeMetaText(t: TFunction, recipe: RecipeSummary): string {
  const parts = [t('recipes.journal.servings', { count: recipe.servings })];
  if (recipe.minutes !== null) {
    parts.push(t('recipes.journal.minutes', { count: recipe.minutes }));
  }
  if (recipe.kcalPerServing !== null) {
    const kcal = formatQuantity(Math.round(recipe.kcalPerServing));
    parts.push(t('recipes.journal.kcal', { kcal }));
  }
  return parts.join(' · ');
}

// «Усі продукти є вдома» or «Бракує: буряк, рукола»; empty while unknown.
export function availabilityText(
  t: TFunction,
  rows: readonly IngredientAvailability[] | undefined,
): string {
  if (!rows) return '';
  const missing = getMissingNames(rows);
  if (missing.length === 0) return t('recipes.journal.allAtHome');
  return t('recipes.journal.missing', { names: missing.join(', ').toLocaleLowerCase('uk') });
}
