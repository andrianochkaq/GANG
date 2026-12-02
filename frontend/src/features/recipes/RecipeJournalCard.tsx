import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import type { RecipeSummary } from '../../api/recipesTypes';
import { recipePagePath } from '../../routes/paths';
import BaseRecipePhoto from './BaseRecipePhoto';
import { recipeMetaText } from './recipeFormat';

type RecipeJournalCardProps = {
  recipe: RecipeSummary;
  // "All products in stock" or the missing names; empty while it is not known.
  availability: string;
  hasMissing: boolean;
};

// A recipe of the journal list: photo, title with the source badge, meta
// (servings, minutes, calories) and the availability line (board Recipes).
export default function RecipeJournalCard({
  recipe,
  availability,
  hasMissing,
}: RecipeJournalCardProps) {
  const { t } = useTranslation();
  return (
    <Link to={recipePagePath(recipe.id)} className="fc-recipe fc-recipecard">
      <BaseRecipePhoto
        photoUrl={recipe.photoUrl}
        isAiGenerated={recipe.isPhotoAiGenerated}
        status={recipe.photoStatus}
      />
      <div className="fc-recipe__head">
        <h2 className="fc-recipe__title">{recipe.title}</h2>
        <span className="fc-badge fc-badge--soft">
          {t(`recipes.journal.source.${recipe.source}`)}
        </span>
      </div>
      <p className="fc-recipecard__meta">{recipeMetaText(t, recipe)}</p>
      {availability && (
        <p className={`fc-recipecard__home${hasMissing ? ' fc-recipecard__home--missing' : ''}`}>
          {availability}
        </p>
      )}
    </Link>
  );
}
