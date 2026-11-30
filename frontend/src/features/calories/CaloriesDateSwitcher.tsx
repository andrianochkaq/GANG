import { useTranslation } from 'react-i18next';

import NavIcon from '../../components/layout/NavIcon';
import { formatDayMonth, getDayOffset, getTodayKey, shiftDateKey } from './caloriesFormat';

type CaloriesDateSwitcherProps = {
  dateKey: string;
  onChange: (dateKey: string) => void;
};

// The date switcher by the title (design notes): the day before, the day, the
// day after. A day after today is not offered.
export default function CaloriesDateSwitcher({ dateKey, onChange }: CaloriesDateSwitcherProps) {
  const { t } = useTranslation();
  const offset = getDayOffset(dateKey);
  const label =
    offset === 0
      ? t('calories.date.today')
      : offset === -1
        ? t('calories.date.yesterday')
        : formatDayMonth(dateKey);

  return (
    <div className="fc-calories__date" role="group" aria-label={t('calories.date.label')}>
      <button
        type="button"
        className="fc-iconbtn fc-iconbtn--ghost"
        aria-label={t('calories.date.previous')}
        onClick={() => onChange(shiftDateKey(dateKey, -1))}
      >
        <NavIcon name="back" />
      </button>
      <span className="fc-calories__datelabel" aria-live="polite">
        {label}
      </span>
      <button
        type="button"
        className="fc-iconbtn fc-iconbtn--ghost"
        aria-label={t('calories.date.next')}
        disabled={dateKey >= getTodayKey()}
        onClick={() => onChange(shiftDateKey(dateKey, 1))}
      >
        <NavIcon name="forward" />
      </button>
    </div>
  );
}
