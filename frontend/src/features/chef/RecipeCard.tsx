import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { ChefRecipe } from '../../api/chefTypes';
import { useGenderedTranslation } from '../../i18n/useGenderedTranslation';
import { amountText, hasMissing } from './chefFormat';

type RecipeCardProps = {
  recipe: ChefRecipe;
  isMarkingCooked: boolean;
  addedNote: string | null;
  // Save to Recipe Journal (FC-805): not yet, on its way, or in the journal.
  saveState: 'idle' | 'saving' | 'saved';
  isSaveFailed: boolean;
  onSave: () => void;
  onCooked: () => void;
  onOtherIdea: () => void;
  onAddMissing: () => void;
};

// One recipe of a Chef answer (board AI3): time and servings, the taste
// warning, ingredients with the missing ones marked and an «i» for a spoon
// measure, steps, and what to do next.
export default function RecipeCard({
  recipe,
  isMarkingCooked,
  addedNote,
  saveState,
  isSaveFailed,
  onSave,
  onCooked,
  onOtherIdea,
  onAddMissing,
}: RecipeCardProps) {
  const { t } = useTranslation();
  const tg = useGenderedTranslation();
  const id = useId();
  const [openHint, setOpenHint] = useState<number | null>(null);

  return (
    <article className="fc-recipe" aria-labelledby={`${id}-title`}>
      <header className="fc-recipe__head">
        <h2 id={`${id}-title`} className="fc-recipe__title">
          {recipe.title}
        </h2>
        <span className="fc-recipe__badge">
          {t('chef.recipe.meta', {
            minutes: recipe.minutes,
            servings: t('chef.recipe.servings', { count: recipe.servings }),
          })}
        </span>
      </header>

      {recipe.tasteWarning && (
        <div className="fc-banner fc-recipe__warning">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 3l10 18H2z" />
            <path d="M12 10v4M12 17h.01" />
          </svg>
          <span>{recipe.tasteWarning}</span>
        </div>
      )}

      <h3 className="fc-sr">{t('chef.recipe.ingredients')}</h3>
      <ul className="fc-recipe__ingredients">
        {recipe.ingredients.map((ingredient, index) => {
          const amount = amountText(ingredient);
          return (
            <li key={`${ingredient.name}-${index}`} className="fc-recipe__ingredient">
              <span className="fc-recipe__name">
                {ingredient.name}
                {!ingredient.inFridge && (
                  <span className="fc-recipe__missing">{t('chef.recipe.missing')}</span>
                )}
              </span>
              <span className="fc-recipe__amount">
                {amount}
                {ingredient.hint && (
                  <button
                    type="button"
                    className="fc-recipe__hintbtn"
                    aria-label={t('chef.recipe.hintLabel', {
                      amount,
                      name: ingredient.name,
                    })}
                    aria-expanded={openHint === index}
                    onClick={() => setOpenHint(openHint === index ? null : index)}
                  >
                    i
                  </button>
                )}
              </span>
              {ingredient.hint && openHint === index && (
                <span className="fc-recipe__hintrow">
                  <span className="fc-recipe__hint" role="status">
                    {ingredient.hint}
                  </span>
                </span>
              )}
            </li>
          );
        })}
      </ul>

      <h3 className="fc-recipe__subtitle">{t('chef.recipe.steps')}</h3>
      <ol className="fc-recipe__steps">
        {recipe.steps.map((step, index) => (
          <li key={index}>{step}</li>
        ))}
      </ol>

      {hasMissing(recipe) && (
        <button type="button" className="fc-btn fc-btn--tonal fc-btn--block" onClick={onAddMissing}>
          {t('chef.recipe.addMissing', { count: recipe.missingItems.length })}
        </button>
      )}
      {addedNote && (
        <p className="fc-recipe__done" role="status">
          {addedNote}
        </p>
      )}

      <div className="fc-recipe__actions">
        <button
          type="button"
          className="fc-btn fc-btn--primary"
          disabled={isMarkingCooked}
          onClick={onCooked}
        >
          {tg('chef.recipe.cooked')}
        </button>
        <button type="button" className="fc-btn fc-btn--neutral" onClick={onOtherIdea}>
          {t('chef.recipe.otherIdea')}
        </button>
        {saveState === 'saved' ? (
          <p className="fc-recipe__saved" role="status">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 12l5 5 9-10" />
            </svg>
            {t('chef.recipe.saved')}
          </p>
        ) : (
          <button
            type="button"
            className="fc-btn fc-btn--tonal fc-recipe__save"
            disabled={saveState === 'saving'}
            onClick={onSave}
          >
            {saveState === 'saving' ? t('chef.recipe.saving') : t('chef.recipe.save')}
          </button>
        )}
      </div>
      {isSaveFailed && saveState === 'idle' && (
        <p className="fc-field__error" role="alert">
          {t('chef.recipe.saveError')}
        </p>
      )}
    </article>
  );
}
