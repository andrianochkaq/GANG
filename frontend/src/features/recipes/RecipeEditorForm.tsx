import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { getAuthErrorMessageKey } from '../../api/authErrors';
import { RECIPE_MAX_INGREDIENTS, RECIPE_MAX_STEPS } from '../../api/recipesTypes';
import NavIcon from '../../components/layout/NavIcon';
import { recipePagePath } from '../../routes/paths';
import { useCurrentFridge } from '../fridges/useFridges';
import RecipeEditorIngredientRow from './RecipeEditorIngredientRow';
import RecipeEditorStepRow from './RecipeEditorStepRow';
import type { RecipeFormErrors, RecipeFormState } from './recipeForm';
import { newIngredientRow, newStepRow, toRecipeInput, validateForm } from './recipeForm';
import { moveRow } from './recipeReorder';
import { useSaveRecipe } from './useRecipes';

type RecipeEditorFormProps = {
  // Set when an existing recipe is changed.
  recipeId: string | null;
  initial: RecipeFormState;
};

const NO_ERRORS: RecipeFormErrors = { ingredients: {}, steps: {}, hasAny: false };

// The recipe form (no board: AddProduct form style, ingredients as rows with
// an amount and a unit, steps as a numbered list). Rows can be added,
// removed and moved; rows left empty are dropped on save.
export default function RecipeEditorForm({ recipeId, initial }: RecipeEditorFormProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const fridge = useCurrentFridge();
  const saveRecipe = useSaveRecipe();
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState(NO_ERRORS);
  const [serverError, setServerError] = useState<string | null>(null);
  const titleId = useId();
  const descriptionId = useId();
  const servingsId = useId();
  const minutesId = useId();
  const photoId = useId();

  function update(patch: Partial<RecipeFormState>) {
    setForm((current) => ({ ...current, ...patch }));
  }

  function updateIngredient(key: string, patch: Partial<RecipeFormState['ingredients'][number]>) {
    update({
      ingredients: form.ingredients.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    });
  }

  function errorText(key: string | undefined): string | undefined {
    return key ? t(`recipes.editor.error.${key}`) : undefined;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const found = validateForm(form);
    setErrors(found);
    setServerError(null);
    if (found.hasAny) return;
    try {
      const saved = await saveRecipe.mutateAsync({ recipeId, recipe: toRecipeInput(form) });
      navigate(recipePagePath(saved.id), { replace: true });
    } catch (failure) {
      const message = getAuthErrorMessageKey(failure);
      setServerError(t(message.key, { detail: message.detail }));
    }
  }

  return (
    <form className="fc-formcard" noValidate onSubmit={handleSubmit}>
      <div className="fc-field">
        <label htmlFor={titleId} className="fc-field__label">
          {t('recipes.editor.title')}
        </label>
        <input
          id={titleId}
          className="fc-input fc-input--md"
          autoComplete="off"
          value={form.title}
          aria-invalid={errors.title ? true : undefined}
          aria-describedby={errors.title ? `${titleId}-error` : undefined}
          onChange={(event) => update({ title: event.target.value })}
        />
        {errors.title && (
          <p id={`${titleId}-error`} className="fc-field__error" role="alert">
            {errorText(errors.title)}
          </p>
        )}
      </div>

      <div className="fc-field">
        <label htmlFor={descriptionId} className="fc-field__label">
          {t('recipes.editor.description')}
        </label>
        <textarea
          id={descriptionId}
          className="fc-recipeeditor__text"
          value={form.description}
          onChange={(event) => update({ description: event.target.value })}
        />
      </div>

      <div className="fc-inputrow">
        <div className="fc-field">
          <label htmlFor={servingsId} className="fc-field__label">
            {t('recipes.editor.servings')}
          </label>
          <input
            id={servingsId}
            className="fc-input fc-input--md"
            inputMode="numeric"
            autoComplete="off"
            value={form.servings}
            aria-invalid={errors.servings ? true : undefined}
            aria-describedby={errors.servings ? `${servingsId}-error` : undefined}
            onChange={(event) => update({ servings: event.target.value })}
          />
          {errors.servings && (
            <p id={`${servingsId}-error`} className="fc-field__error" role="alert">
              {errorText(errors.servings)}
            </p>
          )}
        </div>
        <div className="fc-field">
          <label htmlFor={minutesId} className="fc-field__label">
            {t('recipes.editor.minutes')}
          </label>
          <input
            id={minutesId}
            className="fc-input fc-input--md"
            inputMode="numeric"
            autoComplete="off"
            value={form.minutes}
            aria-invalid={errors.minutes ? true : undefined}
            aria-describedby={errors.minutes ? `${minutesId}-error` : undefined}
            onChange={(event) => update({ minutes: event.target.value })}
          />
          {errors.minutes && (
            <p id={`${minutesId}-error`} className="fc-field__error" role="alert">
              {errorText(errors.minutes)}
            </p>
          )}
        </div>
      </div>

      <div className="fc-field">
        <label htmlFor={photoId} className="fc-field__label">
          {t('recipes.editor.photo')}
        </label>
        <input
          id={photoId}
          className="fc-input fc-input--md"
          type="url"
          inputMode="url"
          autoComplete="off"
          placeholder="https://"
          value={form.photoUrl}
          aria-invalid={errors.photoUrl ? true : undefined}
          aria-describedby={`${photoId}-hint`}
          onChange={(event) => update({ photoUrl: event.target.value })}
        />
        <p id={`${photoId}-hint`} className="fc-field__hint">
          {t('recipes.editor.photoHint')}
        </p>
        {errors.photoUrl && (
          <p className="fc-field__error" role="alert">
            {errorText(errors.photoUrl)}
          </p>
        )}
      </div>

      <h2 className="fc-recipeeditor__section">{t('recipes.editor.ingredients')}</h2>
      <ul className="fc-recipegrid" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {form.ingredients.map((row, index) => (
          <RecipeEditorIngredientRow
            key={row.key}
            row={row}
            position={index + 1}
            isFirst={index === 0}
            isLast={index === form.ingredients.length - 1}
            fridgeId={fridge?.id}
            nameError={errors.ingredients[row.key]?.name}
            quantityError={errors.ingredients[row.key]?.quantity}
            onChange={(patch) => updateIngredient(row.key, patch)}
            onMove={(direction) =>
              update({ ingredients: moveRow(form.ingredients, index, direction) })
            }
            onRemove={() =>
              update({ ingredients: form.ingredients.filter((item) => item.key !== row.key) })
            }
          />
        ))}
      </ul>
      <button
        type="button"
        className="fc-btn fc-btn--tonal fc-btn--block"
        disabled={form.ingredients.length >= RECIPE_MAX_INGREDIENTS}
        onClick={() => update({ ingredients: [...form.ingredients, newIngredientRow()] })}
      >
        <NavIcon name="plus" />
        {t('recipes.editor.addIngredient')}
      </button>

      <h2 className="fc-recipeeditor__section">{t('recipes.editor.steps')}</h2>
      <ol className="fc-recipegrid" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {form.steps.map((row, index) => (
          <RecipeEditorStepRow
            key={row.key}
            row={row}
            position={index + 1}
            isFirst={index === 0}
            isLast={index === form.steps.length - 1}
            onChange={(text) =>
              update({
                steps: form.steps.map((item) => (item.key === row.key ? { ...item, text } : item)),
              })
            }
            onMove={(direction) => update({ steps: moveRow(form.steps, index, direction) })}
            onRemove={() => update({ steps: form.steps.filter((item) => item.key !== row.key) })}
          />
        ))}
      </ol>
      <button
        type="button"
        className="fc-btn fc-btn--tonal fc-btn--block"
        disabled={form.steps.length >= RECIPE_MAX_STEPS}
        onClick={() => update({ steps: [...form.steps, newStepRow()] })}
      >
        <NavIcon name="plus" />
        {t('recipes.editor.addStep')}
      </button>

      {serverError && (
        <p className="fc-field__error" role="alert">
          {serverError}
        </p>
      )}
      <div className="fc-formcard__actions">
        <button
          type="submit"
          className="fc-btn fc-btn--primary fc-btn--block"
          disabled={saveRecipe.isPending}
        >
          {t('recipes.editor.submit')}
        </button>
      </div>
    </form>
  );
}
