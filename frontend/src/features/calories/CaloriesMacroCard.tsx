import { useTranslation } from 'react-i18next';

import type { FoodDay } from '../../api/caloriesTypes';
import CaloriesMacroCardRow from './CaloriesMacroCardRow';

type CaloriesMacroCardProps = {
  day: FoodDay;
};

// Protein, fat and carbs bars (board Calories3). Each one says its status in
// words; the colour only repeats it.
export default function CaloriesMacroCard({ day }: CaloriesMacroCardProps) {
  const { t } = useTranslation();

  return (
    <section className="fc-card fc-card--desktop" aria-labelledby="calories-macro-title">
      <h2 id="calories-macro-title" className="fc-grouplabel">
        {t('calories.macro.title')}
      </h2>
      <ul className="fc-calories__macros">
        <CaloriesMacroCardRow
          nutrient="protein"
          totalG={day.totals.proteinG}
          goalG={day.goals.proteinG}
        />
        <CaloriesMacroCardRow nutrient="fat" totalG={day.totals.fatG} goalG={day.goals.fatG} />
        <CaloriesMacroCardRow
          nutrient="carbs"
          totalG={day.totals.carbsG}
          goalG={day.goals.carbsG}
        />
      </ul>
    </section>
  );
}
