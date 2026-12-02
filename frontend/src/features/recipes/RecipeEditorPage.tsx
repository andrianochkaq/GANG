import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';

import NavIcon from '../../components/layout/NavIcon';
import { APP_PATHS, recipePagePath } from '../../routes/paths';
import RecipeEditorForm from './RecipeEditorForm';
import { emptyForm, formFromRecipe } from './recipeForm';
import { useRecipe } from './useRecipes';

// The recipe editor: a new recipe (/recipes/new) or a change to one of the
// journal (/recipes/<id>/edit). It stays inside the journal: saving opens
// the recipe, and back goes to it (or to the list for a new one).
export default function RecipeEditorPage() {
  const { t } = useTranslation();
  const { recipeId } = useParams();
  const query = useRecipe(recipeId);
  const backPath = recipeId ? recipePagePath(recipeId) : APP_PATHS.recipes;
  const isLoading = Boolean(recipeId) && query.isPending;

  return (
    <section className="fc-subscreen fc-recipeeditor" aria-labelledby="recipe-editor-title">
      <header className="fc-subscreen__head">
        <Link to={backPath} className="fc-iconbtn" aria-label={t('recipes.editor.back')}>
          <NavIcon name="back" />
        </Link>
        <div className="fc-subscreen__heading">
          <h1 id="recipe-editor-title" className="fc-subscreen__title">
            {t(recipeId ? 'recipes.editor.editTitle' : 'recipes.editor.newTitle')}
          </h1>
        </div>
      </header>
      {isLoading && (
        <div aria-busy="true">
          <span className="fc-sr">{t('recipes.journal.loading')}</span>
          <div className="fc-skeleton" />
        </div>
      )}
      {recipeId && query.isError && (
        <p className="fc-field__error" role="alert">
          {t('recipes.detail.loadError')}
        </p>
      )}
      {!recipeId && <RecipeEditorForm recipeId={null} initial={emptyForm()} />}
      {recipeId && query.data && (
        <RecipeEditorForm recipeId={recipeId} initial={formFromRecipe(query.data)} />
      )}
    </section>
  );
}
