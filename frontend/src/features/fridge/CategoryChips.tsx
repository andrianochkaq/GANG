import { useTranslation } from 'react-i18next';

import { CATEGORIES, categoryName } from './productFormat';

type CategoryChipsProps = {
  value: string | null;
  onChange: (slug: string | null) => void;
};

// The category field as coloured chips (board AddProduct). None picked lets
// the backend use the catalog category, or Other.
export default function CategoryChips({ value, onChange }: CategoryChipsProps) {
  const { t } = useTranslation();

  return (
    <fieldset className="fc-field fc-fieldset">
      <legend className="fc-field__label">{t('fridge.form.category')}</legend>
      <div className="fc-chips">
        {CATEGORIES.map((category) => {
          const isPicked = value === category.slug;
          return (
            <button
              key={category.slug}
              type="button"
              className={`fc-chip fc-chip--cat fc-chip--${category.palette}${isPicked ? ' is-selected' : ''}`}
              aria-pressed={isPicked}
              onClick={() => onChange(isPicked ? null : category.slug)}
            >
              {categoryName(t, category.slug)}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
