import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { ProductSuggestion } from '../../api/productsTypes';
import type { NewShoppingItem, ShoppingItem, ShoppingList } from '../../api/shoppingListsTypes';
import ProductSearch from '../fridges/ProductSearch';
import ShoppingItemRow from './ShoppingItemRow';
import ShoppingMoveBanner from './ShoppingMoveBanner';
import { defaultQuantity, errorText, splitItems, toProductUnit } from './shoppingFormat';
import {
  useAddShoppingItem,
  useMoveBoughtItems,
  useShoppingListDetail,
  useToggleShoppingItem,
} from './useShoppingList';

type ShoppingListBodyProps = {
  fridgeId: string;
  list: ShoppingList;
};

type Notice = { kind: 'error'; text: string } | { kind: 'moved'; count: number } | null;

// The open list: the add field, what is left to buy, what is bought
// (crossed out, below), the offer to move it to the fridge, and the one
// primary button. Another member's tick arrives by itself (polling).
export default function ShoppingListBody({ fridgeId, list }: ShoppingListBodyProps) {
  const { t } = useTranslation();
  const toBuyId = useId();
  const boughtId = useId();
  const detail = useShoppingListDetail(fridgeId, list.id);
  const toggleItem = useToggleShoppingItem(fridgeId, list.id);
  const addItem = useAddShoppingItem(fridgeId, list.id);
  const moveBought = useMoveBoughtItems(fridgeId, list.id);
  const [notice, setNotice] = useState<Notice>(null);

  const { toBuy, bought } = splitItems(detail.data?.items ?? []);
  const hasBought = bought.length > 0;

  function handleAdd(item: NewShoppingItem) {
    setNotice(null);
    addItem.mutate(item, {
      onError: (error) => setNotice({ kind: 'error', text: errorText(t, error) }),
    });
  }

  function handleSelect(suggestion: ProductSuggestion) {
    const unit = toProductUnit(suggestion.unit);
    handleAdd({
      name: suggestion.name,
      quantity: defaultQuantity(unit),
      unit,
      catalogProduct: suggestion.catalogProduct,
    });
  }

  function handleToggle(item: ShoppingItem) {
    setNotice(null);
    toggleItem.mutate(
      { item, isBought: !item.isBought },
      { onError: (error) => setNotice({ kind: 'error', text: errorText(t, error) }) },
    );
  }

  function handleMove() {
    setNotice(null);
    moveBought.mutate(undefined, {
      onSuccess: (added) => setNotice({ kind: 'moved', count: added.length }),
      onError: (error) => setNotice({ kind: 'error', text: errorText(t, error) }),
    });
  }

  return (
    <>
      <div className="fc-shopping__search">
        <ProductSearch
          fridgeId={fridgeId}
          label={t('shopping.add.label')}
          placeholder={t('shopping.add.placeholder')}
          onSelect={handleSelect}
          onSubmit={(text) => handleAdd({ name: text, quantity: 1, unit: 'pcs' })}
        />
      </div>

      {notice?.kind === 'error' && (
        <p className="fc-field__error" role="alert">
          {notice.text}
        </p>
      )}
      {notice?.kind === 'moved' && (
        <p className="fc-shopping__done" role="status">
          {t('shopping.moved', { count: notice.count })}
        </p>
      )}

      {detail.isPending && <div className="fc-skeleton fc-skeleton--row" aria-hidden="true" />}
      {detail.isError && (
        <p className="fc-fridge__status" role="alert">
          {t('shopping.loadError')}
        </p>
      )}

      {detail.isSuccess && (
        <>
          {hasBought && (
            <ShoppingMoveBanner
              boughtCount={bought.length}
              isMoving={moveBought.isPending}
              onAccept={handleMove}
            />
          )}

          {toBuy.length === 0 && !hasBought && (
            <div className="fc-fridge__empty">
              <p className="fc-fridge__emptytitle">{t('shopping.listEmpty.title')}</p>
              <p className="fc-fridge__meta">{t('shopping.listEmpty.text')}</p>
            </div>
          )}

          {toBuy.length > 0 && (
            <section className="fc-shopping__group" aria-labelledby={toBuyId}>
              <h2 id={toBuyId} className="fc-grouplabel">
                {t('shopping.toBuy', { count: toBuy.length })}
              </h2>
              <div className="fc-list fc-list--tight">
                {toBuy.map((item) => (
                  <ShoppingItemRow key={item.id} item={item} onToggle={handleToggle} />
                ))}
              </div>
            </section>
          )}

          {hasBought && (
            <section className="fc-shopping__group" aria-labelledby={boughtId}>
              <h2 id={boughtId} className="fc-grouplabel">
                {t('shopping.bought', { count: bought.length })}
              </h2>
              <div className="fc-list fc-list--tight">
                {bought.map((item) => (
                  <ShoppingItemRow key={item.id} item={item} onToggle={handleToggle} />
                ))}
              </div>
            </section>
          )}
        </>
      )}

      <div className="fc-shopping__move">
        <button
          type="button"
          className="fc-btn fc-btn--primary fc-btn--block"
          disabled={!hasBought || moveBought.isPending}
          onClick={handleMove}
        >
          {t('shopping.move')}
        </button>
      </div>
    </>
  );
}
