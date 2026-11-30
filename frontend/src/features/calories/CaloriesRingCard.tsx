import { useTranslation } from 'react-i18next';

import type { FoodDay } from '../../api/caloriesTypes';
import { formatWhole, getNutrientStatus, getProgressPercent } from './caloriesFormat';

type CaloriesRingCardProps = {
  day: FoodDay;
};

const RING_SIZE = 116;
const RING_STROKE = 10;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
const RING_CENTER = RING_SIZE / 2;

// The kcal ring (board Calories3): eaten of the goal, and in words how much
// is left. The ring stops at a full circle; the words say when it is passed.
export default function CaloriesRingCard({ day }: CaloriesRingCardProps) {
  const { t } = useTranslation();
  const { kcal } = day.totals;
  const goal = day.goals.kcal;
  const percent = getProgressPercent(kcal, goal);
  const status = getNutrientStatus(kcal, goal);
  const leftKcal = goal === null ? null : goal - kcal;

  return (
    <section
      className="fc-card fc-card--desktop fc-calories__ringcard"
      aria-labelledby="calories-ring-title"
    >
      <div
        className="fc-ring"
        role="progressbar"
        aria-label={t('calories.ring.progressLabel', { percent })}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <svg
          width={RING_SIZE}
          height={RING_SIZE}
          viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
          fill="none"
          strokeWidth={RING_STROKE}
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle className="fc-ring__track" cx={RING_CENTER} cy={RING_CENTER} r={RING_RADIUS} />
          <circle
            className="fc-ring__value"
            cx={RING_CENTER}
            cy={RING_CENTER}
            r={RING_RADIUS}
            strokeDasharray={RING_LENGTH}
            strokeDashoffset={RING_LENGTH * (1 - percent / 100)}
            transform={`rotate(-90 ${RING_CENTER} ${RING_CENTER})`}
          />
        </svg>
        <div className="fc-ring__label">
          <span className="fc-ring__num">{formatWhole(kcal)}</span>
          <span className="fc-ring__of">{t('calories.unit.kcal')}</span>
        </div>
      </div>
      <div className="fc-calories__ringtext">
        <h2 id="calories-ring-title" className="fc-calories__ringtitle">
          {goal === null
            ? t('calories.ring.noGoal')
            : t('calories.ring.ofGoal', { goal: formatWhole(goal) })}
        </h2>
        {leftKcal !== null && (
          <p className="fc-calories__ringmeta">
            {leftKcal >= 0
              ? t('calories.ring.left', { amount: formatWhole(leftKcal) })
              : t('calories.ring.over', { amount: formatWhole(-leftKcal) })}
            {status !== 'none' && ` · ${t(`calories.status.${status}`)}`}
          </p>
        )}
      </div>
    </section>
  );
}
