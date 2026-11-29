import { useTranslation } from 'react-i18next';

import type { WaterStatus } from '../../api/waterTypes';
import { HEADER_ADD_ML, QUICK_AMOUNTS_ML, formatLiters, getProgressPercent } from './waterFormat';

type WaterTotalCardProps = {
  status: WaterStatus;
  onAdd: (amountMl: number) => void;
};

// The hero card of the Water board: today's total, a 12 px bar, the status in
// words and the quick buttons. +250 ml is the highlighted one.
export default function WaterTotalCard({ status, onAdd }: WaterTotalCardProps) {
  const { t } = useTranslation();
  const percent = getProgressPercent(status.totalMl, status.goalMl);
  const leftMl = Math.max(0, status.goalMl - status.totalMl);

  return (
    <section className="fc-card fc-card--desktop fc-watercard" aria-labelledby="water-total-title">
      <h2 id="water-total-title" className="fc-watercard__total">
        {t('water.total.value', { amount: formatLiters(status.totalMl) })}
      </h2>
      <p className="fc-watercard__meta">
        {t('water.total.ofGoal', { goal: formatLiters(status.goalMl) })}
        {' · '}
        {status.isGoalReached
          ? t('water.total.reached')
          : t('water.total.left', { amount: formatLiters(leftMl) })}
      </p>
      <div
        className="fc-waterprogress"
        role="progressbar"
        aria-label={t('water.total.progressLabel', { percent })}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <span style={{ width: `${percent}%` }} />
      </div>
      <div className="fc-waterquick" role="group" aria-label={t('water.quick.label')}>
        {QUICK_AMOUNTS_ML.map((amountMl) => (
          <button
            key={amountMl}
            type="button"
            className={
              amountMl === HEADER_ADD_ML
                ? 'fc-waterquick__button fc-waterquick__button--selected'
                : 'fc-waterquick__button'
            }
            aria-label={t('water.quick.aria', { amount: amountMl })}
            onClick={() => onAdd(amountMl)}
          >
            {t('water.quick.add', { amount: amountMl })}
          </button>
        ))}
      </div>
    </section>
  );
}
