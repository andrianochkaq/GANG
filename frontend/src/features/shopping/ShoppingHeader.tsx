import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import NavIcon from '../../components/layout/NavIcon';
import { APP_PATHS } from '../../routes/paths';

export const SHOPPING_TITLE_ID = 'shopping-title';

type ShoppingHeaderProps = {
  subtitle?: string;
  // The «⋯» of the open list, when there is one.
  action?: ReactNode;
};

// Sub-screen header (02-layout-and-screens.md): back, title 22 with a
// subtitle, and the menu on the right.
export default function ShoppingHeader({ subtitle, action }: ShoppingHeaderProps) {
  const { t } = useTranslation();

  return (
    <header className="fc-subscreen__head">
      <Link to={APP_PATHS.home} className="fc-iconbtn" aria-label={t('shopping.back')}>
        <NavIcon name="back" />
      </Link>
      <div className="fc-subscreen__heading">
        <h1 id={SHOPPING_TITLE_ID} className="fc-subscreen__title">
          {t('shopping.title')}
        </h1>
        {subtitle && <p className="fc-subscreen__meta">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}
