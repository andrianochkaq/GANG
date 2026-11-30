import { useTranslation } from 'react-i18next';

import { formatDecimal, getNutrientStatus, getProgressPercent } from './caloriesFormat';

type CaloriesMacroCardRowProps = {
  // Name key under calories.macro, e.g. «protein».
  nutrient: 'protein' | 'fat' | 'carbs';
  totalG: number;
  goalG: number | null;
};

// One bar of the macro card: name, grams of the goal, the status in words.
export default function CaloriesMacroCardRow({
  nutrient,
  totalG,
  goalG,
}: CaloriesMacroCardRowProps) {
  const { t } = useTranslation();
  const percent = getProgressPercent(totalG, goalG);
  const status = getNutrientStatus(totalG, goalG);
  const isLow = status === 'low';
  const name = t(`calories.macro.${nutrient}`);

  return (
    <li className="fc-macro">
      <div className="fc-macro__head">
        <span className="fc-macro__name">{name}</span>
        <span>
          {goalG === null
            ? t('calories.macro.value', { amount: formatDecimal(totalG) })
            : t('calories.macro.ofGoal', {
                amount: formatDecimal(totalG),
                goal: formatDecimal(goalG),
              })}
        </span>
      </div>
      <div
        className={isLow ? 'fc-macro__bar fc-macro__bar--low' : 'fc-macro__bar'}
        role="progressbar"
        aria-label={name}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <span style={{ width: `${percent}%` }} />
      </div>
      {status !== 'none' && (
        <span className={isLow ? 'fc-macro__status fc-macro__status--low' : 'fc-macro__status'}>
          {t(`calories.status.${status}`)}
        </span>
      )}
    </li>
  );
}
