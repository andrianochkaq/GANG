import { useTranslation } from 'react-i18next';

import { formatQuantity } from '../fridge/productFormat';
import type { IngredientAvailability } from './recipeAvailability';

type RecipeDetailIngredientProps = {
  row: IngredientAvailability;
  // False while the fridge is loading or could not be read: no status then.
  hasStatus: boolean;
};

// One ingredient of the detail: name, amount, and where it stands against
// the current fridge, always in words (in stock, too little, missing).
export default function RecipeDetailIngredient({ row, hasStatus }: RecipeDetailIngredientProps) {
  const { t } = useTranslation();
  const { ingredient, status } = row;
  const amount =
    ingredient.quantity !== null && ingredient.unit !== null
      ? `${formatQuantity(ingredient.quantity)} ${t(`fridge.units.${ingredient.unit}`)}`
      : '';
  return (
    <li className="fc-recipedetail__ingredient">
      <span className="fc-recipedetail__name">{ingredient.name}</span>
      {amount && <span className="fc-recipedetail__amount">{amount}</span>}
      {hasStatus && (
        <span className={`fc-badge ${status === 'enough' ? 'fc-badge--ok' : 'fc-badge--soon'}`}>
          {t(`recipes.detail.status.${status}`)}
        </span>
      )}
    </li>
  );
}
