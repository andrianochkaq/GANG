import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import type { FridgeItem } from '../../api/fridgeItemsTypes';
import NavIcon from '../../components/layout/NavIcon';
import { fridgeItemPath } from '../../routes/paths';
import { expiryOf, quantityText, stepFor } from './productFormat';

type ProductCardProps = {
  item: FridgeItem;
  onDecrease: (item: FridgeItem, step: number) => void;
  onIncrease: (item: FridgeItem, step: number) => void;
  onDelete: (item: FridgeItem) => void;
};

// One product (board Fridge3): name and expiry badge, then − amount +,
// and the delete icon. The name opens the edit screen.
export default function ProductCard({ item, onDecrease, onIncrease, onDelete }: ProductCardProps) {
  const { t } = useTranslation();
  const expiry = expiryOf(t, item.expiresAt);
  const step = stepFor(item.unit);

  return (
    <li className="fc-product">
      <div className="fc-product__top">
        <Link
          to={fridgeItemPath(item.id)}
          className="fc-product__name"
          aria-label={t('fridge.card.edit', { name: item.name })}
        >
          {item.name}
        </Link>
        {expiry && (
          <span className={`fc-badge fc-badge--${expiry.level}`}>
            <span className="fc-sr">{t('fridge.card.expiry')} </span>
            {expiry.label}
          </span>
        )}
      </div>
      <div className="fc-product__actions">
        <button
          type="button"
          className="fc-stepbtn"
          aria-label={t('fridge.card.decrease', { name: item.name })}
          onClick={() => onDecrease(item, step)}
        >
          <NavIcon name="minus" />
        </button>
        <span className="fc-product__qty" aria-live="polite">
          {quantityText(t, item)}
        </span>
        <button
          type="button"
          className="fc-stepbtn"
          aria-label={t('fridge.card.increase', { name: item.name })}
          onClick={() => onIncrease(item, step)}
        >
          <NavIcon name="plus" />
        </button>
        <span className="fc-product__spacer" />
        <button
          type="button"
          className="fc-iconbtn fc-iconbtn--danger"
          aria-label={t('fridge.card.delete', { name: item.name })}
          onClick={() => onDelete(item)}
        >
          <NavIcon name="trash" />
        </button>
      </div>
    </li>
  );
}
