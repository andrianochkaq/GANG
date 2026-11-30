import { useTranslation } from 'react-i18next';

import { FOOD_MEALS } from '../../api/caloriesTypes';
import type { FoodDay, FoodEntry } from '../../api/caloriesTypes';
import NavIcon from '../../components/layout/NavIcon';
import { formatDecimal, formatWhole } from './caloriesFormat';

type CaloriesDiaryCardProps = {
  day: FoodDay;
  isToday: boolean;
  onAdd: () => void;
  onRemove: (entry: FoodEntry) => void;
};

// The diary: meals with their entries and a total row (design notes). One
// table for every width; the protein, fat and carbs columns show from 1024 px,
// where the diary is a table (board DCalories).
export default function CaloriesDiaryCard({
  day,
  isToday,
  onAdd,
  onRemove,
}: CaloriesDiaryCardProps) {
  const { t } = useTranslation();
  const hasEntries = day.entries.length > 0;

  function formatAmount(entry: FoodEntry): string {
    if (entry.servings !== null) {
      return t('calories.diary.servings', {
        count: entry.servings,
        amount: formatDecimal(entry.servings),
      });
    }
    return t('calories.diary.grams', { amount: formatDecimal(entry.amountG ?? 0) });
  }

  return (
    <section
      className="fc-card fc-card--desktop fc-calories__diary"
      aria-labelledby="calories-diary-title"
    >
      <h2 id="calories-diary-title" className="fc-grouplabel">
        {t('calories.diary.title')}
      </h2>
      {hasEntries ? (
        <table className="fc-table">
          <thead>
            <tr>
              <th scope="col">{t('calories.diary.food')}</th>
              <th scope="col" className="fc-calories__num">
                {t('calories.unit.kcal')}
              </th>
              <th scope="col" className="fc-calories__num fc-calories__macrocol">
                {t('calories.macro.proteinShort')}
              </th>
              <th scope="col" className="fc-calories__num fc-calories__macrocol">
                {t('calories.macro.fatShort')}
              </th>
              <th scope="col" className="fc-calories__num fc-calories__macrocol">
                {t('calories.macro.carbsShort')}
              </th>
              <th scope="col">
                <span className="fc-calories__hidden">{t('calories.diary.actions')}</span>
              </th>
            </tr>
          </thead>
          {FOOD_MEALS.map((meal) => {
            const entries = day.entries.filter((entry) => entry.meal === meal);
            if (entries.length === 0) {
              return null;
            }
            return (
              <tbody key={meal}>
                <tr>
                  <th scope="rowgroup" colSpan={2} className="fc-calories__meal">
                    {t(`calories.meal.${meal}`)}
                  </th>
                  <td colSpan={4} className="fc-calories__num is-muted">
                    {t('calories.diary.kcalValue', { amount: formatWhole(day.meals[meal].kcal) })}
                  </td>
                </tr>
                {entries.map((entry) => (
                  <tr key={entry.id}>
                    <td>
                      <span className="fc-calories__name">{entry.name}</span>
                      <span className="fc-calories__amount">{formatAmount(entry)}</span>
                    </td>
                    <td className="fc-calories__num">
                      {entry.isApproximate ? '≈ ' : ''}
                      {formatWhole(entry.kcal)}
                    </td>
                    <td className="fc-calories__num fc-calories__macrocol is-muted">
                      {formatDecimal(entry.proteinG)}
                    </td>
                    <td className="fc-calories__num fc-calories__macrocol is-muted">
                      {formatDecimal(entry.fatG)}
                    </td>
                    <td className="fc-calories__num fc-calories__macrocol is-muted">
                      {formatDecimal(entry.carbsG)}
                    </td>
                    <td className="fc-calories__num">
                      <button
                        type="button"
                        className="fc-iconbtn fc-iconbtn--danger"
                        aria-label={t('calories.diary.remove', { name: entry.name })}
                        onClick={() => onRemove(entry)}
                      >
                        <NavIcon name="trash" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            );
          })}
          <tfoot>
            <tr>
              <th scope="row" className="fc-calories__total">
                {t('calories.diary.total')}
              </th>
              <td className="fc-calories__num fc-calories__total">
                {formatWhole(day.totals.kcal)}
              </td>
              <td className="fc-calories__num fc-calories__macrocol">
                {formatDecimal(day.totals.proteinG)}
              </td>
              <td className="fc-calories__num fc-calories__macrocol">
                {formatDecimal(day.totals.fatG)}
              </td>
              <td className="fc-calories__num fc-calories__macrocol">
                {formatDecimal(day.totals.carbsG)}
              </td>
              <td />
            </tr>
          </tfoot>
        </table>
      ) : (
        <p className="fc-field__hint">
          {isToday ? t('calories.diary.emptyToday') : t('calories.diary.emptyOther')}
        </p>
      )}
      <button type="button" className="fc-btn fc-btn--primary fc-btn--block" onClick={onAdd}>
        {t('calories.diary.add')}
      </button>
    </section>
  );
}
