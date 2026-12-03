import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import { getAuthErrorMessageKey } from '../../api/authErrors';
import type { FridgeItem } from '../../api/fridgeItemsTypes';
import { MAX_ITEM_QUANTITY } from '../../api/fridgeItemsTypes';
import type { ProductSuggestion } from '../../api/productsTypes';
import mascotUrl from '../../assets/mascot-fridge.png';
import NavIcon from '../../components/layout/NavIcon';
import { APP_PATHS } from '../../routes/paths';
import ProductSearch from '../fridges/ProductSearch';
import { useCurrentFridge } from '../fridges/useFridges';
import { useProfile } from '../onboarding/useProfile';
import ConfirmDialog from './ConfirmDialog';
import ProductCard from './ProductCard';
import { byExpiry, categoryName, categoryOrder } from './productFormat';
import UndoToast from './UndoToast';
import { useUseFirst } from './useUseFirst';
import {
  toRestoredItem,
  useAddItem,
  useConsumeItem,
  useDeleteItem,
  useFridgeItems,
  useUpdateItem,
} from './useFridgeItems';

export type FridgeView = 'categories' | 'all' | 'use-first';

// What other screens hand over when they open the fridge: an item removed
// on the edit screen (to offer Undo), or the tab to show (home «All»).
export type FridgeLocationState = { removed?: FridgeItem; view?: FridgeView } | null;

type Removal = { item: FridgeItem; messageKey: 'deleted' | 'usedUp' };

function round(quantity: number): number {
  return Math.round(quantity * 1000) / 1000;
}

// The open fridge (boards Fridge3, Fridge v2, DFridge): search, products by
// category, all together or the urgent ones first (FC-308), − / + to change
// the amount, delete with a question and Undo.
export default function FridgePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const fridge = useCurrentFridge();
  const fridgeId = fridge?.id ?? '';
  const isShared = (fridge?.memberCount ?? 1) > 1;
  // A shared fridge polls, so what other members change shows here (FC-707).
  const itemsQuery = useFridgeItems(fridge?.id, { isShared });
  const meId = useProfile().data?.id;
  const updateItem = useUpdateItem(fridgeId);
  const consumeItem = useConsumeItem(fridgeId);
  const deleteItem = useDeleteItem(fridgeId);
  const restoreItem = useAddItem(fridgeId);
  // mutate keeps its identity between renders, so the cards' handlers do too.
  const { mutate: updateMutate } = updateItem;
  const { mutate: consumeMutate } = consumeItem;

  const [view, setView] = useState<FridgeView>(
    () => (location.state as FridgeLocationState)?.view ?? 'categories',
  );
  const [search, setSearch] = useState('');
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [toDelete, setToDelete] = useState<FridgeItem | null>(null);
  const [removal, setRemoval] = useState<Removal | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // An item removed on the edit screen arrives here with Undo.
  const handedOver = (location.state as FridgeLocationState)?.removed;
  useEffect(() => {
    if (handedOver) {
      setRemoval({ item: handedOver, messageKey: 'deleted' });
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [handedOver, location.pathname, navigate]);

  const items = useMemo(() => itemsQuery.data ?? [], [itemsQuery.data]);
  const useFirst = useUseFirst(fridge?.id, itemsQuery.data).items;
  // Nothing urgent: no Use First tab, and the fridge falls back to categories.
  const tabs: FridgeView[] =
    useFirst.length > 0 ? ['categories', 'all', 'use-first'] : ['categories', 'all'];
  const shownView: FridgeView = tabs.includes(view) ? view : 'categories';
  const query = search.trim().toLocaleLowerCase('uk');
  const found = useMemo(
    () =>
      query
        ? items.filter(
            (item) =>
              item.name.toLocaleLowerCase('uk').includes(query) ||
              categoryName(t, item.category).toLocaleLowerCase('uk').includes(query),
          )
        : items,
    [items, query, t],
  );
  const sortedItems = useMemo(() => [...items].sort(byExpiry), [items]);
  const sortedFound = useMemo(() => [...found].sort(byExpiry), [found]);
  const groups = useMemo(() => {
    const bySlug = new Map<string, FridgeItem[]>();
    for (const item of sortedItems) {
      bySlug.set(item.category, [...(bySlug.get(item.category) ?? []), item]);
    }
    return [...bySlug.entries()].sort(
      ([first], [second]) => categoryOrder(first) - categoryOrder(second),
    );
  }, [sortedItems]);

  const showError = useCallback(
    (error: unknown) => {
      const message = getAuthErrorMessageKey(error);
      setActionError(
        message.key === 'auth.errors.unknown'
          ? t('fridge.actionError')
          : t(message.key, { detail: message.detail }),
      );
    },
    [t],
  );

  const increase = useCallback(
    (item: FridgeItem, step: number) => {
      setActionError(null);
      const quantity = Math.min(round(item.quantity + step), MAX_ITEM_QUANTITY);
      updateMutate({ itemId: item.id, patch: { quantity } }, { onError: showError });
    },
    [updateMutate, showError],
  );

  const decrease = useCallback(
    (item: FridgeItem, step: number) => {
      setActionError(null);
      // Never more than is there: the last tap uses the item up.
      const amount = Math.min(step, item.quantity);
      consumeMutate(
        { item, amount },
        {
          onError: showError,
          onSuccess: (result) => {
            if (result.removed) {
              setRemoval({ item, messageKey: 'usedUp' });
            }
          },
        },
      );
    },
    [consumeMutate, showError],
  );

  function confirmDelete() {
    const item = toDelete;
    setToDelete(null);
    if (!item) return;
    setActionError(null);
    deleteItem.mutate(item, {
      onError: showError,
      onSuccess: () => setRemoval({ item, messageKey: 'deleted' }),
    });
  }

  function undo() {
    const item = removal?.item;
    setRemoval(null);
    if (item) {
      restoreItem.mutate(toRestoredItem(item), { onError: showError });
    }
  }

  const closeToast = useCallback(() => setRemoval(null), []);

  function pickSuggestion(suggestion: ProductSuggestion) {
    if (suggestion.source === 'fridge') {
      setSearch(suggestion.name);
    } else {
      navigate(APP_PATHS.fridgeAdd, { state: { suggestion } });
    }
  }

  function toggleGroup(slug: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
  }

  function handleTabKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const shift = event.key === 'ArrowRight' ? 1 : tabs.length - 1;
      const next = tabs[(tabs.indexOf(shownView) + shift) % tabs.length];
      setView(next);
      document.getElementById(`fridge-tab-${next}`)?.focus();
    }
  }

  const cardHandlers = {
    onDecrease: decrease,
    onIncrease: increase,
    onDelete: setToDelete,
    isAuthorShown: isShared,
    meId,
  };
  const memberCount = fridge?.memberCount ?? 1;
  const isSearching = query.length > 0;

  return (
    <section className="fc-fridge" aria-labelledby="fridge-title">
      <header className="fc-fridge__head">
        <Link
          to={APP_PATHS.home}
          className="fc-iconbtn fc-fridge__back"
          aria-label={t('fridge.close')}
        >
          <NavIcon name="back" />
        </Link>
        <img className="fc-fridge__mascot" src={mascotUrl} alt="" />
        <div className="fc-fridge__heading">
          <h1 id="fridge-title" className="fc-fridge__title">
            {t('fridge.title')}
          </h1>
          <p className="fc-fridge__meta">
            {t('fridge.meta', {
              products: t('fridges.products', { count: items.length }),
              members:
                memberCount <= 1
                  ? t('fridge.seenByYou')
                  : t('fridge.seenBy', { count: memberCount }),
            })}
          </p>
          <Link to={APP_PATHS.fridgeActivity} className="fc-fridge__activity">
            {t('fridge.activityLink')}
          </Link>
        </div>
        <div className="fc-fridge__desktopactions">
          <Link to={APP_PATHS.home} className="fc-btn fc-btn--md fc-btn--plain">
            {t('fridge.closeShort')}
          </Link>
          <Link to={APP_PATHS.fridgeAdd} className="fc-btn fc-btn--md fc-btn--primary">
            <NavIcon name="plus" />
            {t('fridge.addProduct')}
          </Link>
        </div>
      </header>

      {fridge && (
        <div className="fc-fridge__search">
          <ProductSearch
            fridgeId={fridge.id}
            label={t('fridge.searchLabel')}
            placeholder={t('fridge.searchPlaceholder')}
            onSelect={pickSuggestion}
            onSubmit={setSearch}
          />
        </div>
      )}

      {actionError && (
        <p className="fc-field__error" role="alert">
          {actionError}
        </p>
      )}

      {itemsQuery.isPending && (
        <div className="fc-fridge__skeletons" aria-busy="true">
          <p className="fc-sr" role="status">
            {t('fridge.loading')}
          </p>
          <span className="fc-skeleton fc-skeleton--row" />
          <span className="fc-skeleton fc-skeleton--row" />
          <span className="fc-skeleton fc-skeleton--row" />
          <span className="fc-skeleton fc-skeleton--row" />
        </div>
      )}

      {itemsQuery.isError && (
        <div className="fc-fridge__status" role="alert">
          <p>{t('fridge.loadError')}</p>
          <button
            type="button"
            className="fc-btn fc-btn--sm fc-btn--secondary"
            onClick={() => void itemsQuery.refetch()}
          >
            {t('fridges.retry')}
          </button>
        </div>
      )}

      {itemsQuery.isSuccess && items.length === 0 && (
        <div className="fc-fridge__empty">
          <p className="fc-fridge__emptytitle">{t('fridge.empty.title')}</p>
          <p className="fc-fridge__status">{t('fridge.empty.text')}</p>
        </div>
      )}

      {itemsQuery.isSuccess && items.length > 0 && isSearching && (
        <>
          <div className="fc-fridge__results">
            <p role="status">
              {t('fridge.results', { count: found.length, query: search.trim() })}
            </p>
            <button type="button" className="fc-btn fc-btn--text" onClick={() => setSearch('')}>
              {t('fridge.clearSearch')}
            </button>
          </div>
          {found.length > 0 && (
            <ul className="fc-fridge__list" aria-label={t('fridge.resultsLabel')}>
              {sortedFound.map((item) => (
                <ProductCard key={item.id} item={item} {...cardHandlers} />
              ))}
            </ul>
          )}
        </>
      )}

      {itemsQuery.isSuccess && items.length > 0 && !isSearching && (
        <>
          <div className="fc-seg" role="tablist" aria-label={t('fridge.viewLabel')}>
            {tabs.map((tab) => (
              <button
                key={tab}
                id={`fridge-tab-${tab}`}
                type="button"
                role="tab"
                aria-selected={shownView === tab}
                aria-controls="fridge-panel"
                tabIndex={shownView === tab ? 0 : -1}
                onClick={() => setView(tab)}
                onKeyDown={handleTabKey}
                className={tab === 'use-first' ? 'fc-seg__long' : undefined}
              >
                {tab === 'categories' && t('fridge.tabs.categories', { count: groups.length })}
                {tab === 'all' && t('fridge.tabs.all', { count: items.length })}
                {tab === 'use-first' && t('fridge.tabs.useFirst', { count: useFirst.length })}
              </button>
            ))}
          </div>

          <div id="fridge-panel" role="tabpanel" aria-labelledby={`fridge-tab-${shownView}`}>
            {shownView === 'use-first' && (
              <ul className="fc-fridge__list" aria-label={t('fridge.useFirst.title')}>
                {useFirst.map((item) => (
                  <ProductCard key={item.id} item={item} {...cardHandlers} isCookShown />
                ))}
              </ul>
            )}
            {shownView === 'all' && (
              <ul className="fc-fridge__list" aria-label={t('fridge.allLabel')}>
                {sortedItems.map((item) => (
                  <ProductCard key={item.id} item={item} {...cardHandlers} />
                ))}
              </ul>
            )}
            {shownView === 'categories' && (
              <div className="fc-fridge__groups">
                {groups.map(([slug, groupItems]) => {
                  const isOpen = !collapsed.has(slug);
                  const bodyId = `fridge-group-${slug}`;
                  return (
                    <section key={slug} className="fc-group">
                      <h2 className="fc-group__heading">
                        <button
                          type="button"
                          className="fc-group__toggle"
                          aria-expanded={isOpen}
                          aria-controls={bodyId}
                          onClick={() => toggleGroup(slug)}
                        >
                          <span className="fc-group__name">{categoryName(t, slug)}</span>
                          <span className="fc-group__count">
                            {t('fridges.products', { count: groupItems.length })}
                          </span>
                          <NavIcon name="chevron" />
                        </button>
                      </h2>
                      {isOpen && (
                        <ul id={bodyId} className="fc-fridge__list">
                          {groupItems.map((item) => (
                            <ProductCard key={item.id} item={item} {...cardHandlers} />
                          ))}
                        </ul>
                      )}
                    </section>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      <div className="fc-fridge__add">
        <Link to={APP_PATHS.fridgeAdd} className="fc-btn fc-btn--primary fc-btn--block">
          <NavIcon name="plus" />
          {t('fridge.addProduct')}
        </Link>
      </div>

      {toDelete && (
        <ConfirmDialog
          title={t('fridge.confirmDelete.title', { name: toDelete.name })}
          text={t('fridge.confirmDelete.text')}
          confirmLabel={t('fridge.confirmDelete.confirm')}
          onConfirm={confirmDelete}
          onCancel={() => setToDelete(null)}
        />
      )}

      {removal && (
        <UndoToast
          message={t(`fridge.removed.${removal.messageKey}`, { name: removal.item.name })}
          onUndo={undo}
          onClose={closeToast}
        />
      )}
    </section>
  );
}
