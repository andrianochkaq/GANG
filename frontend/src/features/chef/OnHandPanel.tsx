import { useTranslation } from 'react-i18next';

import { expiryOf, quantityText } from '../fridge/productFormat';
import { useUseFirst } from '../fridge/useUseFirst';

// How many products the "On hand" panel shows.
const ON_HAND_LIMIT = 8;

// "On hand" (board DAI, desktop only): what the fridge has, the ones that
// spoil first on top with their expiry, as the Chef sees it.
export default function OnHandPanel({ fridgeId }: { fridgeId: string | undefined }) {
  const { t } = useTranslation();
  const { query } = useUseFirst(fridgeId);
  const items = (query.data ?? []).slice(0, ON_HAND_LIMIT);

  return (
    <aside className="fc-chef__aside" aria-labelledby="on-hand-title">
      <section className="fc-card fc-onhand">
        <h2 id="on-hand-title" className="fc-card__title">
          {t('chef.onHand.title')}
        </h2>
        {query.isSuccess && items.length === 0 && (
          <p className="fc-onhand__note">{t('chef.onHand.empty')}</p>
        )}
        {items.length > 0 && (
          <ul className="fc-onhand__list">
            {items.map((item) => {
              const expiry = expiryOf(t, item.expiresAt);
              const isSoon = expiry && expiry.level !== 'ok';
              return (
                <li
                  key={item.id}
                  className={`fc-onhand__item${isSoon ? ` fc-badge--${expiry.level}` : ''}`}
                >
                  {item.name} · {isSoon ? expiry.label : quantityText(t, item)}
                </li>
              );
            })}
          </ul>
        )}
        <p className="fc-onhand__note">{t('chef.onHand.note')}</p>
      </section>
    </aside>
  );
}
