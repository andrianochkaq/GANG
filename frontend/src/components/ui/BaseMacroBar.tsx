import type { NutrientStatus } from '../../features/calories/caloriesStatus';

type BaseMacroBarProps = {
  name: string;
  // For example "88 / 110 g".
  valueText: string;
  // The status in words; null when there is no goal.
  statusText: string | null;
  status: NutrientStatus | null;
  // 0 to 100.
  percent: number;
  // Read aloud, with the percentage in it.
  label: string;
};

// The design-system macro bar (Progress.md): name and value on the left, the
// status word on the right. The word carries the meaning; colour only
// repeats it, so a bar below or above the goal also changes its word.
export default function BaseMacroBar({
  name,
  valueText,
  statusText,
  status,
  percent,
  label,
}: BaseMacroBarProps) {
  const isOffGoal = status === 'low' || status === 'over';

  return (
    <div className="fc-macro">
      <div className="fc-macro__head">
        <span className="fc-macro__name">
          {name} <small>{valueText}</small>
        </span>
        {statusText && (
          <span
            className={isOffGoal ? 'fc-macro__status fc-macro__status--low' : 'fc-macro__status'}
          >
            {statusText}
          </span>
        )}
      </div>
      <div
        className={status === 'low' ? 'fc-macro__bar fc-macro__bar--low' : 'fc-macro__bar'}
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <span style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
