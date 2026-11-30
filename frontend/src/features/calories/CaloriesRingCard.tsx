import { useTranslation } from 'react-i18next';

import type { FoodSummary } from '../../api/foodTypes';
import BaseProgressRing from '../../components/ui/BaseProgressRing';
import { formatNumber, getPercent } from './caloriesFormat';
import { getNutrientStatus } from './caloriesStatus';

type CaloriesRingCardProps = {
  summary: FoodSummary;
};

const BADGE_CLASSES = {
  low: 'fc-badge fc-badge--soon',
  ok: 'fc-badge fc-badge--ok',
  over: 'fc-badge fc-badge--soon',
} as const;

// The kcal ring card (board Calories3): eaten against the goal in the ring,
// the remainder and a status badge on the right. The status is a word.
export default function CaloriesRingCard({ summary }: CaloriesRingCardProps) {
  const { t } = useTranslation();
  const { totals, goals, remaining } = summary;
  const percent = getPercent(totals.kcal, goals.kcal);
  const status = getNutrientStatus(totals.kcal, goals.kcal);
  const remainingKcal = remaining.kcal ?? 0;
  const isOver = remainingKcal < 0;
  const ringLabel =
    goals.kcal === null
      ? t('calories.ring.noGoalAria', { kcal: formatNumber(totals.kcal) })
      : t('calories.ring.aria', { percent });

  return (
    <section className="fc-card fc-caloriesring" aria-labelledby="calories-ring-title">
      <h2 id="calories-ring-title" className="fc-visuallyhidden">
        {t('calories.ring.title')}
      </h2>
      <BaseProgressRing percent={percent} label={ringLabel}>
        <span className="fc-ring__num">{formatNumber(totals.kcal)}</span>
        <span className="fc-ring__of">
          {goals.kcal === null
            ? t('calories.unit.kcal')
            : t('calories.ring.ofGoal', { goal: formatNumber(goals.kcal) })}
        </span>
      </BaseProgressRing>
      <div className="fc-caloriesring__side">
        {goals.kcal === null ? (
          <p className="fc-field__hint">{t('calories.ring.noGoal')}</p>
        ) : (
          <>
            <span className="fc-field__hint">
              {isOver ? t('calories.ring.over') : t('calories.ring.left')}
            </span>
            <strong className="fc-caloriesring__left">
              {t('calories.value.kcal', { value: formatNumber(Math.abs(remainingKcal)) })}
            </strong>
            {status && (
              <span className={BADGE_CLASSES[status]}>{t(`calories.status.${status}`)}</span>
            )}
          </>
        )}
      </div>
    </section>
  );
}
