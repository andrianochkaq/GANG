import { useTranslation } from 'react-i18next';

import type { FoodEntry, FoodSummary } from '../../api/foodTypes';
import NavIcon from '../../components/layout/NavIcon';
import { formatNumber } from './caloriesFormat';

type CaloriesDiaryCardProps = {
  entries: FoodEntry[];
  summary: FoodSummary;
  onRemove: (entryId: string) => void;
};

const MACRO_DECIMALS = 1;

// The diary (board Calories3): the four meals with their entries, and the
// total row with the totals of the day.
export default function CaloriesDiaryCard({ entries, summary, onRemove }: CaloriesDiaryCardProps) {
  const { t } = useTranslation();
  const { totals } = summary;

  return (
    <section className="fc-card fc-diary" aria-labelledby="calories-diary-title">
      <h2 id="calories-diary-title" className="fc-card__title">
        {t('calories.diary.title')}
      </h2>
      {summary.meals.map(({ meal, totals: mealTotals }) => {
        const mealEntries = entries.filter((entry) => entry.meal === meal);
        const headingId = `calories-meal-${meal}`;
        return (
          <section key={meal} className="fc-diary__meal" aria-labelledby={headingId}>
            <div className="fc-card__head">
              <h3 id={headingId} className="fc-grouplabel">
                {t(`calories.meal.${meal}`)}
              </h3>
              <span className="fc-field__hint">
                {t('calories.value.kcal', { value: formatNumber(mealTotals.kcal) })}
              </span>
            </div>
            {mealEntries.length === 0 ? (
              <p className="fc-field__hint">{t('calories.diary.empty')}</p>
            ) : (
              <ul className="fc-list">
                {mealEntries.map((entry) => (
                  <li key={entry.id} className="fc-listrow">
                    <span className="fc-listrow__main">
                      <span className="fc-listrow__title">{entry.name}</span>
                      <span className="fc-listrow__meta">
                        {t('calories.diary.entry', {
                          amount: formatNumber(entry.amountG, MACRO_DECIMALS),
                          kcal: formatNumber(entry.kcal),
                        })}
                        {entry.isApproximate ? ` · ${t('calories.diary.approximate')}` : ''}
                      </span>
                    </span>
                    <button
                      type="button"
                      className="fc-iconbtn fc-iconbtn--danger"
                      aria-label={t('calories.diary.remove', { name: entry.name })}
                      onClick={() => onRemove(entry.id)}
                    >
                      <NavIcon name="trash" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
      <div className="fc-diary__total">
        <span className="fc-listrow__title">{t('calories.diary.total')}</span>
        <span className="fc-listrow__meta">
          {t('calories.value.kcal', { value: formatNumber(totals.kcal) })}
          {' · '}
          {t('calories.diary.macros', {
            protein: formatNumber(totals.proteinG, MACRO_DECIMALS),
            fat: formatNumber(totals.fatG, MACRO_DECIMALS),
            carbs: formatNumber(totals.carbsG, MACRO_DECIMALS),
          })}
        </span>
      </div>
    </section>
  );
}
