import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { getAuthErrorMessageKey } from '../../api/authErrors';
import type { RecipeDetail } from '../../api/recipesTypes';
import { formatQuantity } from '../fridge/productFormat';
import { useWriteOff } from '../fridge/useWriteOff';
import { useModalFocus } from '../shopping/useModalFocus';
import type { IngredientAvailability } from './recipeAvailability';
import { toWriteOffPlan } from './recipeAvailability';

type RecipeCookedSheetProps = {
  recipe: RecipeDetail;
  fridgeId: string;
  rows: IngredientAvailability[];
  onDone: () => void;
  onClose: () => void;
};

// The cooked action: shows what the recipe takes out of the current fridge
// and writes it off (the same write-off as "Did you cook this?" in the
// chat, reason `recipe`). Skipping it leaves the fridge as it is.
export default function RecipeCookedSheet({
  recipe,
  fridgeId,
  rows,
  onDone,
  onClose,
}: RecipeCookedSheetProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLFormElement>(null);
  const writeOff = useWriteOff();
  const [error, setError] = useState<string | null>(null);
  const plan = toWriteOffPlan(rows);

  useModalFocus(dialogRef, onClose);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (plan.length === 0) {
      onClose();
      return;
    }
    setError(null);
    try {
      await writeOff.mutateAsync({
        fridgeId,
        lines: plan.map((line) => ({ item: line.item.id, amount: line.amount })),
        reason: 'recipe',
      });
      onDone();
    } catch (failure) {
      const message = getAuthErrorMessageKey(failure);
      setError(t(message.key, { detail: message.detail }));
    }
  }

  return (
    <div className="fc-modal">
      <div className="fc-modal__scrim" aria-hidden="true" onClick={onClose} />
      <form
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="recipe-cooked-title"
        className="fc-modal__sheet"
        onSubmit={handleSubmit}
      >
        <span className="fc-modal__handle" aria-hidden="true" />
        <h2 id="recipe-cooked-title" className="fc-modal__title">
          {t('recipes.cookedSheet.title', { title: recipe.title })}
        </h2>
        {plan.length === 0 ? (
          <p className="fc-modal__text">{t('recipes.cookedSheet.nothing')}</p>
        ) : (
          <ul className="fc-cooked__items" aria-label={t('cooked.itemsLabel')}>
            {plan.map((line) => (
              <li key={line.row.key} className="fc-cooked__item">
                <span className="fc-cooked__name">{line.row.ingredient.name}</span>
                <span className="fc-cooked__amount">
                  {formatQuantity(line.amount)} {t(`fridge.units.${line.item.unit}`)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {error && (
          <p className="fc-field__error" role="alert">
            {error}
          </p>
        )}
        <div className="fc-modal__actions">
          <button type="button" className="fc-btn fc-btn--neutral" onClick={onClose}>
            {t(plan.length === 0 ? 'recipes.cookedSheet.close' : 'recipes.cookedSheet.skip')}
          </button>
          {plan.length > 0 && (
            <button type="submit" className="fc-btn fc-btn--primary" disabled={writeOff.isPending}>
              {t('cooked.writeOff', { count: plan.length })}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
