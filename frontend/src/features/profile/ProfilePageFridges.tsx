import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { recipesApi } from '../../api/recipes';
import { APP_PATHS } from '../../routes/paths';
import { useCurrentFridge } from '../fridges/useFridges';

const RECIPE_COUNT_KEY = ['recipes', 'count'] as const;

// The fridges section: the current fridge, its members and invitations, and the
// Recipe Journal with the number of saved recipes.
export default function ProfilePageFridges() {
  const { t } = useTranslation();
  const fridge = useCurrentFridge();
  const recipesQuery = useQuery({
    queryKey: RECIPE_COUNT_KEY,
    queryFn: async () => (await recipesApi.listRecipes()).length,
    gcTime: 0,
  });
  const recipeCount = recipesQuery.data;

  return (
    <section className="fc-card" aria-labelledby="profile-fridges-title">
      <div className="fc-card__head">
        <h2 id="profile-fridges-title" className="fc-card__title">
          {t('profile.fridges.title')}
        </h2>
      </div>
      <Link to={APP_PATHS.fridges} className="fc-listrow">
        <span className="fc-listrow__main">
          <span className="fc-listrow__title">
            {fridge ? fridge.name : t('shell.fridgeCard.fallbackName')}
          </span>
          <span className="fc-listrow__meta">{t('profile.fridges.current')}</span>
        </span>
      </Link>
      {/* The members screen and the join-request badge arrive with FC-704. */}
      <Link to={APP_PATHS.fridges} className="fc-listrow">
        <span className="fc-listrow__main">
          <span className="fc-listrow__title">{t('profile.fridges.members')}</span>
          {fridge ? (
            <span className="fc-listrow__meta">
              {t('shell.fridgeCard.members', { count: fridge.memberCount })}
            </span>
          ) : null}
        </span>
      </Link>
      <Link to={APP_PATHS.recipes} className="fc-listrow">
        <span className="fc-listrow__main">
          <span className="fc-listrow__title">{t('profile.fridges.journal')}</span>
        </span>
        {recipeCount !== undefined ? (
          <span className="fc-listrow__value">
            {recipeCount > 0
              ? t('profile.fridges.journalCount', { count: recipeCount })
              : t('profile.fridges.journalEmpty')}
          </span>
        ) : null}
      </Link>
    </section>
  );
}
