import { useTranslation } from 'react-i18next';

import type { RecipePhotoStatus } from '../../api/recipesTypes';
import NavIcon from '../../components/layout/NavIcon';

type BaseRecipePhotoProps = {
  photoUrl: string;
  isAiGenerated: boolean;
  status: RecipePhotoStatus;
};

// The photo of a recipe card (RecipeCard.md). A picture made by the model
// carries the small «Згенеровано AI» mark; while one is being made a soft
// placeholder says so in words; with no photo the neutral tile stays.
export default function BaseRecipePhoto({ photoUrl, isAiGenerated, status }: BaseRecipePhotoProps) {
  const { t } = useTranslation();

  if (photoUrl) {
    return (
      <div className="fc-recipephoto">
        <img src={photoUrl} alt="" loading="lazy" />
        {isAiGenerated && (
          <span className="fc-badge fc-recipephoto__mark">{t('recipes.journal.aiMark')}</span>
        )}
      </div>
    );
  }
  if (status === 'pending') {
    return (
      <div className="fc-recipephoto fc-recipephoto--pending" role="status">
        <span className="fc-recipephoto__status">{t('recipes.journal.photoPending')}</span>
      </div>
    );
  }
  return (
    <div className="fc-recipephoto" aria-hidden="true">
      <NavIcon name="chef" />
    </div>
  );
}
