import { useTranslation } from 'react-i18next';

import type { FoodSummary } from '../../api/foodTypes';
import BaseMacroBar from '../../components/ui/BaseMacroBar';
import { formatNumber, getPercent } from './caloriesFormat';
import { getNutrientStatus } from './caloriesStatus';

type CaloriesMacroCardProps = {
  summary: FoodSummary;
};

const MACRO_DECIMALS = 1;

type MacroKey = 'protein' | 'fat' | 'carbs';

// Protein, fat and carbohydrates against their goals (board Calories3).
export default function CaloriesMacroCard({ summary }: CaloriesMacroCardProps) {
  const { t } = useTranslation();
  const macros: { key: MacroKey; total: number; goal: number | null }[] = [
    { key: 'protein', total: summary.totals.proteinG, goal: summary.goals.proteinG },
    { key: 'fat', total: summary.totals.fatG, goal: summary.goals.fatG },
    { key: 'carbs', total: summary.totals.carbsG, goal: summary.goals.carbsG },
  ];

  return (
    <section className="fc-card fc-macrolist" aria-labelledby="calories-macro-title">
      <h2 id="calories-macro-title" className="fc-visuallyhidden">
        {t('calories.macro.title')}
      </h2>
      {macros.map(({ key, total, goal }) => {
        const status = getNutrientStatus(total, goal);
        const percent = getPercent(total, goal);
        const name = t(`calories.macro.${key}`);
        const formattedTotal = formatNumber(total, MACRO_DECIMALS);
        return (
          <BaseMacroBar
            key={key}
            name={name}
            valueText={
              goal === null
                ? t('calories.macro.total', { total: formattedTotal })
                : t('calories.macro.ofGoal', {
                    total: formattedTotal,
                    goal: formatNumber(goal),
                  })
            }
            statusText={status ? t(`calories.status.${status}`) : null}
            status={status}
            percent={percent}
            label={t('calories.macro.progress', { name, percent })}
          />
        );
      })}
    </section>
  );
}
