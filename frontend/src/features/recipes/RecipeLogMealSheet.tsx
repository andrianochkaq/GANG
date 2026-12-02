import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { getAuthErrorMessageKey } from '../../api/authErrors';
import { FOOD_MEALS } from '../../api/foodTypes';
import type { FoodMeal } from '../../api/foodTypes';
import type { RecipeDetail } from '../../api/recipesTypes';
import { formatQuantity } from '../fridge/productFormat';
import { useModalFocus } from '../shopping/useModalFocus';
import { useLogRecipeMeal } from './useRecipes';

type RecipeLogMealSheetProps = {
  recipe: RecipeDetail;
  onDone: () => void;
  onClose: () => void;
};

// One serving that is a good guess for the hour: breakfast before 11,
// lunch before 16, dinner before 21, a snack otherwise.
export function getDefaultMeal(now: Date): FoodMeal {
  const hour = now.getHours();
  if (hour < 11) return 'breakfast';
  if (hour < 16) return 'lunch';
  if (hour < 21) return 'dinner';
  return 'snack';
}

// «Записати як прийом їжі»: adds one serving of the recipe to today's
// calorie tracker, in the meal the person picks.
export default function RecipeLogMealSheet({ recipe, onDone, onClose }: RecipeLogMealSheetProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLFormElement>(null);
  const logMeal = useLogRecipeMeal();
  const [meal, setMeal] = useState<FoodMeal>(() => getDefaultMeal(new Date()));
  const [error, setError] = useState<string | null>(null);
  const kcal = recipe.kcalPerServing;

  useModalFocus(dialogRef, onClose);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (kcal === null) return;
    setError(null);
    try {
      await logMeal.mutateAsync({ recipeId: recipe.id, meal, servings: 1 });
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
        aria-labelledby="recipe-log-title"
        className="fc-modal__sheet"
        onSubmit={handleSubmit}
      >
        <span className="fc-modal__handle" aria-hidden="true" />
        <h2 id="recipe-log-title" className="fc-modal__title">
          {t('recipes.log.title')}
        </h2>
        <p className="fc-modal__text">
          {kcal === null
            ? t('recipes.log.unknown')
            : t('recipes.log.summary', {
                title: recipe.title,
                kcal: formatQuantity(Math.round(kcal)),
              })}
        </p>
        <fieldset className="fc-field fc-fieldset">
          <legend className="fc-field__label">{t('recipes.log.mealLabel')}</legend>
          <div className="fc-seg fc-seg--radios">
            {FOOD_MEALS.map((option) => (
              <label key={option}>
                <input
                  type="radio"
                  name="recipe-meal"
                  className="fc-sr"
                  checked={meal === option}
                  onChange={() => setMeal(option)}
                />
                {t(`calories.meal.${option}`)}
              </label>
            ))}
          </div>
        </fieldset>
        {error && (
          <p className="fc-field__error" role="alert">
            {error}
          </p>
        )}
        <div className="fc-modal__actions">
          <button type="button" className="fc-btn fc-btn--neutral" onClick={onClose}>
            {t('fridge.cancel')}
          </button>
          <button
            type="submit"
            className="fc-btn fc-btn--primary"
            disabled={kcal === null || logMeal.isPending}
          >
            {t('recipes.log.submit')}
          </button>
        </div>
      </form>
    </div>
  );
}
