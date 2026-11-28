import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { APP_PATHS } from '../../routes/paths';
import { useCurrentFridge } from '../fridges/useFridges';
import type { FridgeLocationState } from './FridgePage';
import { expiryOf, quantityText } from './productFormat';
import { USE_FIRST_HOME_LIMIT, useUseFirst } from './useUseFirst';

// The home block «Use first» (board Main3): the most urgent items with
// their expiry, and «All» opening that tab of the fridge. Nothing urgent,
// no block.
export default function UseFirst() {
  const { t } = useTranslation();
  const fridge = useCurrentFridge();
  const { items } = useUseFirst(fridge?.id);

  if (items.length === 0) {
    return null;
  }

  const openState: FridgeLocationState = { view: 'use-first' };

  return (
    <section className="fc-usefirst" aria-labelledby="use-first-title">
      <div className="fc-usefirst__head">
        <h2 id="use-first-title" className="fc-usefirst__title">
          {t('fridge.useFirst.title')}
        </h2>
        <Link
          to={APP_PATHS.fridge}
          state={openState}
          className="fc-link"
          aria-label={t('fridge.useFirst.allLabel')}
        >
          {t('fridge.useFirst.all')}
        </Link>
      </div>
      <ul className="fc-usefirst__list">
        {items.slice(0, USE_FIRST_HOME_LIMIT).map((item) => {
          const expiry = expiryOf(t, item.expiresAt);
          return (
            <li key={item.id} className="fc-usefirst__row">
              <span className="fc-usefirst__name">
                {item.name} · <span className="fc-nowrap">{quantityText(t, item)}</span>
              </span>
              {expiry ? (
                <span className={`fc-badge fc-badge--${expiry.level}`}>
                  <span className="fc-sr">{t('fridge.card.expiry')} </span>
                  {expiry.label}
                </span>
              ) : (
                <span className="fc-badge fc-badge--soon">{t('fridge.useFirst.opened')}</span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
