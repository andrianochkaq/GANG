import { useTranslation } from 'react-i18next';

import { useCurrentFridge } from '../fridges/useFridges';
import ShoppingHeader, { SHOPPING_TITLE_ID } from './ShoppingHeader';
import ShoppingScreen from './ShoppingScreen';

// The shopping lists (boards Shopping3, NewList, DShopping, DNewList),
// opened from the home card and the sidebar. Everything shown belongs to
// the current fridge, so switching fridge shows its lists.
export default function ShoppingPage() {
  const { t } = useTranslation();
  const fridge = useCurrentFridge();

  if (fridge) {
    return <ShoppingScreen fridgeId={fridge.id} fridgeName={fridge.name} />;
  }
  return (
    <section className="fc-subscreen fc-shopping" aria-labelledby={SHOPPING_TITLE_ID}>
      <ShoppingHeader />
      <p className="fc-fridge__status" role="status">
        {t('shopping.loading')}
      </p>
    </section>
  );
}
