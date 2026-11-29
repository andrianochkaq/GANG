import { useTranslation } from 'react-i18next';

import type { ShoppingItem } from '../../api/shoppingListsTypes';
import { quantityText } from '../fridge/productFormat';

type ShoppingItemRowProps = {
  item: ShoppingItem;
  onToggle: (item: ShoppingItem) => void;
};

// One line of a list (CheckRow.md): the whole row is the label, so the
// touch target is the full 54 px. A bought line is crossed out by CSS.
export default function ShoppingItemRow({ item, onToggle }: ShoppingItemRowProps) {
  const { t } = useTranslation();

  return (
    <label className="fc-checkrow">
      <input
        type="checkbox"
        className="fc-check"
        checked={item.isBought}
        onChange={() => onToggle(item)}
      />
      <span className="fc-checkrow__name">{item.name}</span>
      <span className="fc-checkrow__qty">{quantityText(t, item)}</span>
    </label>
  );
}
