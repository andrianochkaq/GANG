import { useTranslation } from 'react-i18next';

import type { NutritionGoals } from './calorieGoals';
import { formatNumber } from './caloriesFormat';

type CalorieSettingsPreviewProps = {
  // Null while the measurements are not complete.
  goals: NutritionGoals | null;
};

// The daily goals as they would be saved, updated as the person types.
export default function CalorieSettingsPreview({ goals }: CalorieSettingsPreviewProps) {
  const { t } = useTranslation();
  const macros = goals
    ? [
        { key: 'protein', grams: goals.proteinG },
        { key: 'fat', grams: goals.fatG },
        { key: 'carbs', grams: goals.carbsG },
      ]
    : [];
  return (
    <section
      className="fc-card"
      aria-labelledby="calorie-settings-preview-title"
      aria-live="polite"
    >
      <h2 id="calorie-settings-preview-title" className="fc-card__title">
        {t('calorieSettings.preview.title')}
      </h2>
      {goals === null ? (
        <p className="fc-field__hint">{t('calorieSettings.preview.empty')}</p>
      ) : (
        <div>
          <div className="fc-listrow">
            <span className="fc-listrow__main">{t('calorieSettings.preview.kcal')}</span>
            <span className="fc-listrow__title">
              {t('calorieSettings.preview.kcalValue', { value: formatNumber(goals.kcal) })}
            </span>
          </div>
          {macros.map(({ key, grams }) => (
            <div key={key} className="fc-listrow">
              <span className="fc-listrow__main">{t(`calorieSettings.preview.${key}`)}</span>
              <span className="fc-listrow__title">
                {t('calorieSettings.preview.gramsValue', { value: formatNumber(grams) })}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
