import { useTranslation } from 'react-i18next';

import type { WaterEntry } from '../../api/waterTypes';
import NavIcon from '../../components/layout/NavIcon';
import { formatClockTime } from './waterFormat';

type WaterLogCardProps = {
  entries: WaterEntry[];
  onRemove: (entryId: string) => void;
};

// Today's log: the drinks of the day with their times, the latest first.
export default function WaterLogCard({ entries, onRemove }: WaterLogCardProps) {
  const { t } = useTranslation();
  const rows = [...entries].reverse();

  return (
    <section aria-labelledby="water-log-title" className="fc-waterlog">
      <h2 id="water-log-title" className="fc-grouplabel">
        {t('water.log.title')}
      </h2>
      {rows.length === 0 ? (
        <p className="fc-field__hint">{t('water.log.empty')}</p>
      ) : (
        <ul className="fc-list fc-waterlog__list">
          {rows.map((entry) => {
            const time = formatClockTime(entry.loggedAt);
            return (
              <li key={entry.id} className="fc-listrow">
                <span className="fc-listrow__main">
                  <span className="fc-listrow__title">
                    {t('water.log.amount', { amount: entry.amountMl })}
                  </span>
                </span>
                <span className="fc-listrow__value">{time}</span>
                <button
                  type="button"
                  className="fc-iconbtn fc-iconbtn--danger"
                  aria-label={t('water.log.remove', { amount: entry.amountMl, time })}
                  onClick={() => onRemove(entry.id)}
                >
                  <NavIcon name="trash" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
