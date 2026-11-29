import { useTranslation } from 'react-i18next';

import type { ShoppingList } from '../../api/shoppingListsTypes';
import { itemsLeft } from '../home/homeFormat';

type ShoppingListTabsProps = {
  lists: readonly ShoppingList[];
  currentId: string | undefined;
  onSelect: (listId: string) => void;
  onNew: () => void;
};

// The lists as pill tabs with how many items are left (name · count),
// and a dashed «new» tab after them (Chip.md, board Shopping3). The row
// scrolls sideways when there are many.
export default function ShoppingListTabs({
  lists,
  currentId,
  onSelect,
  onNew,
}: ShoppingListTabsProps) {
  const { t } = useTranslation();

  return (
    <div className="fc-tabs">
      <div role="tablist" aria-label={t('shopping.tabsLabel')} className="fc-tabs__list">
        {lists.map((list) => (
          <button
            key={list.id}
            type="button"
            role="tab"
            className="fc-tab"
            aria-selected={list.id === currentId}
            onClick={() => onSelect(list.id)}
          >
            {t('shopping.tab', { name: list.name, count: itemsLeft(list) })}
          </button>
        ))}
      </div>
      <button type="button" className="fc-tab fc-tab--new" onClick={onNew}>
        {t('shopping.newTab')}
      </button>
    </div>
  );
}
