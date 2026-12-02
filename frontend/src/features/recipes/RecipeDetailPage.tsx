import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { getAuthErrorMessageKey } from '../../api/authErrors';
import NavIcon from '../../components/layout/NavIcon';
import { useGenderedTranslation } from '../../i18n/useGenderedTranslation';
import { APP_PATHS, recipeEditPath } from '../../routes/paths';
import AddMissingSheet from '../chef/AddMissingSheet';
import ConfirmDialog from '../fridge/ConfirmDialog';
import { useProfile } from '../onboarding/useProfile';
import BaseRecipePhoto from './BaseRecipePhoto';
import RecipeCookedSheet from './RecipeCookedSheet';
import RecipeDetailIngredient from './RecipeDetailIngredient';
import RecipeLogMealSheet from './RecipeLogMealSheet';
import { getAvailability, getMissingNames, toMissingShoppingItems } from './recipeAvailability';
import { recipeMetaText } from './recipeFormat';
import {
  useAvailability,
  useDeleteRecipe,
  useRecipe,
  useRequestRecipePhoto,
} from './useRecipes';

type Sheet = 'missing' | 'cooked' | 'meal' | 'delete' | null;

// One recipe of the journal: photo, meta, the ingredients marked against
// the current fridge, the steps and the actions. The one accent button is
// «Я приготувала»; adding the missing items, logging a meal and deleting
// are quieter (sub-screen frame, board Recipes).
export default function RecipeDetailPage() {
  const { t } = useTranslation();
  const tg = useGenderedTranslation();
  const navigate = useNavigate();
  const { recipeId } = useParams();
  const query = useRecipe(recipeId);
  const recipe = query.data;
  const availability = useAvailability([recipe]);
  const rows = availability.rows[0];
  const isCaloriesEnabled = useProfile().data?.caloriesEnabled ?? true;
  const deleteRecipe = useDeleteRecipe();
  const requestPhoto = useRequestRecipePhoto();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  function showError(failure: unknown) {
    const message = getAuthErrorMessageKey(failure);
    setErrorText(t(message.key, { detail: message.detail }));
  }

  async function handleDelete() {
    if (!recipe) return;
    try {
      await deleteRecipe.mutateAsync(recipe.id);
      navigate(APP_PATHS.recipes, { replace: true });
    } catch (failure) {
      setSheet(null);
      showError(failure);
    }
  }

  async function handlePhotoRequest() {
    if (!recipe) return;
    setErrorText(null);
    try {
      await requestPhoto.mutateAsync(recipe.id);
    } catch (failure) {
      showError(failure);
    }
  }

  function closeSheet() {
    setSheet(null);
  }

  if (query.isError) {
    return (
      <section className="fc-subscreen" aria-labelledby="recipe-title">
        <header className="fc-subscreen__head">
          <Link to={APP_PATHS.recipes} className="fc-iconbtn" aria-label={t('recipes.detail.back')}>
            <NavIcon name="back" />
          </Link>
          <div className="fc-subscreen__heading">
            <h1 id="recipe-title" className="fc-subscreen__title">
              {t('recipes.detail.notFound')}
            </h1>
          </div>
        </header>
        <p className="fc-field__error" role="alert">
          {t('recipes.detail.loadError')}
        </p>
      </section>
    );
  }

  if (!recipe) {
    return (
      <section className="fc-subscreen" aria-busy="true">
        <span className="fc-sr">{t('recipes.journal.loading')}</span>
        <div className="fc-skeleton" />
      </section>
    );
  }

  const missingNames = rows ? getMissingNames(rows) : [];
  const hasNoPhoto = recipe.photoUrl === '' && recipe.photoStatus !== 'pending';
  const hasPhotoMessage =
    recipe.photoMessage !== '' &&
    (recipe.photoStatus === 'failed' || recipe.photoStatus === 'limit_reached');
  const isPhotoDisabled = requestPhoto.isPending || recipe.photoStatus === 'limit_reached';

  return (
    <section className="fc-subscreen fc-recipedetail" aria-labelledby="recipe-title">
      <header className="fc-subscreen__head">
        <Link to={APP_PATHS.recipes} className="fc-iconbtn" aria-label={t('recipes.detail.back')}>
          <NavIcon name="back" />
        </Link>
        <div className="fc-subscreen__heading">
          <h1 id="recipe-title" className="fc-subscreen__title">
            {recipe.title}
          </h1>
          <p className="fc-subscreen__meta">{recipeMetaText(t, recipe)}</p>
        </div>
        <Link
          to={recipeEditPath(recipe.id)}
          className="fc-iconbtn"
          aria-label={t('recipes.detail.edit')}
        >
          <NavIcon name="pencil" />
        </Link>
      </header>

      <BaseRecipePhoto
        photoUrl={recipe.photoUrl}
        isAiGenerated={recipe.isPhotoAiGenerated}
        status={recipe.photoStatus}
      />
      {hasPhotoMessage && (
        <p className="fc-field__error" role="status">
          {recipe.photoMessage}
        </p>
      )}
      {hasNoPhoto && (
        <button
          type="button"
          className="fc-btn fc-btn--tonal"
          disabled={isPhotoDisabled}
          onClick={handlePhotoRequest}
        >
          {t('recipes.detail.makePhoto')}
        </button>
      )}

      {recipe.description && <p className="fc-recipedetail__text">{recipe.description}</p>}

      {missingNames.length > 0 && (
        <div className="fc-banner fc-banner--warning" role="note">
          <span>{t('recipes.detail.missingBanner', { count: missingNames.length })}</span>
        </div>
      )}

      <h2 className="fc-recipedetail__section">{t('recipes.detail.ingredients')}</h2>
      {recipe.ingredients.length === 0 ? (
        <p className="fc-screen__text">{t('recipes.detail.noIngredients')}</p>
      ) : (
        <ul className="fc-list" aria-label={t('recipes.detail.ingredients')}>
          {(rows ?? getAvailability(recipe.ingredients, [])).map((row) => (
            <RecipeDetailIngredient key={row.key} row={row} hasStatus={Boolean(rows)} />
          ))}
        </ul>
      )}

      {recipe.steps.length > 0 && (
        <>
          <h2 className="fc-recipedetail__section">{t('recipes.detail.steps')}</h2>
          <ol className="fc-recipedetail__steps">
            {recipe.steps.map((text, index) => (
              <li key={`${index}-${text}`}>{text}</li>
            ))}
          </ol>
        </>
      )}

      {notice && (
        <p className="fc-recipedetail__done" role="status">
          {notice}
        </p>
      )}
      {errorText && (
        <p className="fc-field__error" role="alert">
          {errorText}
        </p>
      )}

      <button
        type="button"
        className="fc-btn fc-btn--primary fc-btn--block"
        disabled={!rows || !availability.fridgeId}
        onClick={() => setSheet('cooked')}
      >
        {tg('recipes.cooked')}
      </button>
      {missingNames.length > 0 && (
        <button
          type="button"
          className="fc-btn fc-btn--tonal fc-btn--block"
          onClick={() => setSheet('missing')}
        >
          {t('recipes.detail.addMissing')}
        </button>
      )}
      {isCaloriesEnabled && (
        <button
          type="button"
          className="fc-btn fc-btn--tonal fc-btn--block"
          onClick={() => setSheet('meal')}
        >
          {t('recipes.detail.logMeal')}
        </button>
      )}
      <button
        type="button"
        className="fc-btn fc-btn--danger fc-btn--block"
        onClick={() => setSheet('delete')}
      >
        {t('recipes.detail.delete')}
      </button>

      {sheet === 'missing' && rows && availability.fridgeId && (
        <AddMissingSheet
          fridgeId={availability.fridgeId}
          items={toMissingShoppingItems(rows)}
          onDone={(listName) => {
            closeSheet();
            setNotice(t('recipes.detail.addedMissing', { list: listName }));
          }}
          onClose={closeSheet}
        />
      )}
      {sheet === 'cooked' && rows && availability.fridgeId && (
        <RecipeCookedSheet
          recipe={recipe}
          fridgeId={availability.fridgeId}
          rows={rows}
          onDone={() => {
            closeSheet();
            setNotice(t('recipes.cookedSheet.done'));
          }}
          onClose={closeSheet}
        />
      )}
      {sheet === 'meal' && (
        <RecipeLogMealSheet
          recipe={recipe}
          onDone={() => {
            closeSheet();
            setNotice(t('recipes.log.done'));
          }}
          onClose={closeSheet}
        />
      )}
      {sheet === 'delete' && (
        <ConfirmDialog
          title={t('recipes.detail.deleteTitle', { title: recipe.title })}
          text={t('recipes.detail.deleteText')}
          confirmLabel={t('recipes.detail.delete')}
          onConfirm={handleDelete}
          onCancel={closeSheet}
        />
      )}
    </section>
  );
}
