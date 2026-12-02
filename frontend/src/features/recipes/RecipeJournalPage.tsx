import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import type { RecipeSource } from '../../api/recipesTypes';
import NavIcon from '../../components/layout/NavIcon';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { APP_PATHS } from '../../routes/paths';
import { getMissingNames } from './recipeAvailability';
import { availabilityText } from './recipeFormat';
import RecipeJournalCard from './RecipeJournalCard';
import { useAvailability, useRecipeDetails, useRecipeList } from './useRecipes';

const SEARCH_DEBOUNCE_MS = 300;
const TABS = ['all', 'chef', 'own'] as const;
type Tab = (typeof TABS)[number];

// The Recipe Journal (boards Recipes and DRecipes): back, title with the
// count and the accent «+», the tabs all / from the AI Chef / own, a search
// field, the recipe cards and a tip about the shopping list.
export default function RecipeJournalPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('all');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search.trim(), SEARCH_DEBOUNCE_MS);
  const source: RecipeSource | undefined = tab === 'all' ? undefined : tab;
  const list = useRecipeList({ search: debouncedSearch, source });
  const recipes = list.data ?? [];
  const details = useRecipeDetails(recipes);
  const availability = useAvailability(details.map((query) => query.data));
  const isFiltered = tab !== 'all' || debouncedSearch.length > 0;
  const hasAnyMissing = availability.rows.some((rows) => rows && getMissingNames(rows).length > 0);

  function handleReset() {
    setTab('all');
    setSearch('');
  }

  return (
    <section className="fc-subscreen" aria-labelledby="recipes-title">
      <header className="fc-subscreen__head">
        <Link to={APP_PATHS.profile} className="fc-iconbtn" aria-label={t('recipes.journal.back')}>
          <NavIcon name="back" />
        </Link>
        <div className="fc-subscreen__heading">
          <h1 id="recipes-title" className="fc-subscreen__title">
            {t('recipes.journal.title')}
          </h1>
          {list.isSuccess && (
            <p className="fc-subscreen__meta">
              {t('recipes.journal.count', { count: recipes.length })}
            </p>
          )}
        </div>
        <Link
          to={APP_PATHS.recipeNew}
          className="fc-iconbtn fc-iconbtn--accent"
          aria-label={t('recipes.journal.add')}
        >
          <NavIcon name="plus" />
        </Link>
      </header>

      <div className="fc-seg" role="tablist" aria-label={t('recipes.journal.tabsLabel')}>
        {TABS.map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            id={`recipes-tab-${item}`}
            aria-selected={tab === item}
            aria-controls="recipes-panel"
            onClick={() => setTab(item)}
          >
            {t(`recipes.journal.tabs.${item}`)}
          </button>
        ))}
      </div>

      <div className="fc-search">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-4-4" />
        </svg>
        <input
          type="search"
          autoComplete="off"
          aria-label={t('recipes.journal.searchLabel')}
          placeholder={t('recipes.journal.searchPlaceholder')}
          value={search}
          style={{ fontSize: '16px' }}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      <div id="recipes-panel" role="tabpanel" aria-labelledby={`recipes-tab-${tab}`}>
        {list.isPending && (
          <div className="fc-recipegrid" aria-busy="true">
            <span className="fc-sr">{t('recipes.journal.loading')}</span>
            <div className="fc-skeleton" />
            <div className="fc-skeleton" />
          </div>
        )}
        {list.isError && (
          <p className="fc-field__error" role="alert">
            {t('recipes.journal.loadError')}
          </p>
        )}
        {list.isSuccess && recipes.length === 0 && (
          <div className="fc-recipegrid">
            <p className="fc-screen__text">
              {t(isFiltered ? 'recipes.journal.noResults' : 'recipes.journal.empty')}
            </p>
            {isFiltered ? (
              <button type="button" className="fc-btn fc-btn--tonal" onClick={handleReset}>
                {t('recipes.journal.reset')}
              </button>
            ) : (
              <Link to={APP_PATHS.recipeNew} className="fc-btn fc-btn--tonal">
                {t('recipes.journal.addFirst')}
              </Link>
            )}
          </div>
        )}
        {list.isSuccess && recipes.length > 0 && (
          <div className="fc-recipegrid">
            {hasAnyMissing && (
              <div className="fc-banner fc-banner--tip" role="note">
                <span>{t('recipes.journal.tip')}</span>
              </div>
            )}
            {recipes.map((recipe, index) => {
              const rows = availability.rows[index];
              return (
                <RecipeJournalCard
                  key={recipe.id}
                  recipe={recipe}
                  availability={availabilityText(t, rows)}
                  hasMissing={Boolean(rows && getMissingNames(rows).length > 0)}
                />
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
