import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import type { FridgeItem } from '../../api/fridgeItemsTypes';
import NavIcon from '../../components/layout/NavIcon';
import { APP_PATHS, fridgeItemPath } from '../../routes/paths';
import { isChangedAfterAdding, whenText, whoText } from './activityFormat';
import { expiryOf, quantityText, stepFor } from './productFormat';

type ProductCardProps = {
  item: FridgeItem;
  onDecrease: (item: FridgeItem, step: number) => void;
  onIncrease: (item: FridgeItem, step: number) => void;
  onDelete: (item: FridgeItem) => void;
  // The Use First tab: «Cook with this» opens AI Chef with the item (FC-504).
  isCookShown?: boolean;
  // A shared fridge: show who added or last changed it (FC-707).
  isAuthorShown?: boolean;
  // The signed-in user's id, so their own changes read as «you».
  meId?: string;
};

// One product (board Fridge3): name and expiry badge, then − amount +,
// and the delete icon. The name opens the edit screen.
function ProductCard({
  item,
  onDecrease,
  onIncrease,
  onDelete,
  isCookShown = false,
  isAuthorShown = false,
  meId,
}: ProductCardProps) {
  const { t, i18n } = useTranslation();
  const expiry = expiryOf(t, item.expiresAt);
  const step = stepFor(item.unit);
  const author = isAuthorShown ? authorText() : null;

  // Who changed it last and when, or who added it when nobody changed it since.
  function authorText(): string {
    if (isChangedAfterAdding(item) && item.lastChangedAt) {
      return t('fridge.card.changed', {
        name: whoText(t, item.lastChangedBy, item.lastChangedByName, meId),
        when: whenText(t, item.lastChangedAt, i18n.language),
      });
    }
    return t('fridge.card.added', {
      name: whoText(t, item.addedBy, item.addedByName, meId),
      when: whenText(t, item.createdAt, i18n.language),
    });
  }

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
        {!expiry && item.openedAt && (
          <span className="fc-badge fc-badge--soon">{t('fridge.useFirst.opened')}</span>
        )}
      </div>
      {author && <p className="fc-product__meta">{author}</p>}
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
        {isCookShown && (
          <Link
            to={APP_PATHS.chef}
            state={{ prompt: t('fridge.edit.cookPrompt', { name: item.name }) }}
            className="fc-product__cook"
            aria-label={t('fridge.useFirst.cookLabel', { name: item.name })}
          >
            {t('fridge.useFirst.cook')}
          </Link>
        )}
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

// A fridge can hold hundreds of products; a card repaints only when its own
// item changes, not on every tap elsewhere in the list.
export default memo(ProductCard);
