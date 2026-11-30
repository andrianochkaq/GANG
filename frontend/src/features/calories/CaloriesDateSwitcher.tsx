import { useTranslation } from 'react-i18next';

import NavIcon from '../../components/layout/NavIcon';
import { formatDayLabel, getDayRelation, shiftDateKey } from './caloriesDate';

type CaloriesDateSwitcherProps = {
  dateKey: string;
  todayKey: string;
  onChange: (dateKey: string) => void;
};

// The date switcher by the title: back one day, forward one day, never past
// today (nothing can be eaten tomorrow yet).
export default function CaloriesDateSwitcher({
  dateKey,
  todayKey,
  onChange,
}: CaloriesDateSwitcherProps) {
  const { t } = useTranslation();
  const relation = getDayRelation(dateKey, todayKey);
  const label = relation === 'other' ? formatDayLabel(dateKey) : t(`calories.date.${relation}`);

  return (
    <div className="fc-dateswitch" role="group" aria-label={t('calories.date.label')}>
      <button
        type="button"
        className="fc-iconbtn fc-iconbtn--ghost"
        aria-label={t('calories.date.previous')}
        onClick={() => onChange(shiftDateKey(dateKey, -1))}
      >
        <NavIcon name="back" />
      </button>
      <span className="fc-dateswitch__label" aria-live="polite">
        {label}
      </span>
      <button
        type="button"
        className="fc-iconbtn fc-iconbtn--ghost"
        aria-label={t('calories.date.next')}
        disabled={dateKey >= todayKey}
        onClick={() => onChange(shiftDateKey(dateKey, 1))}
      >
        <NavIcon name="forward" />
      </button>
    </div>
  );
}
