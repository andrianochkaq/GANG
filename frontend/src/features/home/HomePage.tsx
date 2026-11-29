import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import mascotUrl from '../../assets/mascot-fridge.png';
import NavIcon from '../../components/layout/NavIcon';
import { APP_PATHS } from '../../routes/paths';
import UseFirst from '../fridge/UseFirst';
import { useFridgeItems } from '../fridge/useFridgeItems';
import { useCurrentFridge } from '../fridges/useFridges';
import { useProfile } from '../onboarding/useProfile';
import {
  activeLists,
  countSpoilingSoon,
  displayName,
  greetingPart,
  initialsOf,
  itemsLeft,
} from './homeFormat';
import { useShoppingLists } from './useShoppingLists';

// The home screen (boards Main3, DHome): greeting, the current fridge with
// its counts, adding products, Use First and the shopping lists. Every
// number comes from the current fridge, so switching fridge changes all.
// Not here yet: the water button (FC-609), the receipt photo (FC-405) and
// the AI Chef idea (FC-504).
export default function HomePage() {
  const { t } = useTranslation();
  const profile = useProfile().data;
  const fridge = useCurrentFridge();
  const items = useFridgeItems(fridge?.id);
  const lists = useShoppingLists(fridge?.id);

  const name = displayName(profile);
  const greeting = t(`home.greeting.${greetingPart()}`);
  const products = items.data ?? [];
  const spoiling = countSpoilingSoon(products);
  const shopping = activeLists(lists.data ?? []);

  return (
    <section className="fc-home" aria-labelledby="home-title">
      <header className="fc-home__top">
        <span className="fc-home__brand">{t('app.name')}</span>
        <Link
          to={APP_PATHS.profile}
          className="fc-home__avatar"
          aria-label={name ? t('home.profileOf', { name }) : t('shell.nav.profile')}
        >
          {name ? initialsOf(name) : <NavIcon name="profile" />}
        </Link>
      </header>

      <div className="fc-home__heading">
        <h1 id="home-title" className="fc-home__title">
          {name ? t('home.greeting.withName', { greeting, name }) : greeting}
        </h1>
        {fridge && (
          <Link to={APP_PATHS.fridges} className="fc-home__fridgeline">
            {t('home.fridgeLine', { name: fridge.name, count: fridge.memberCount })}
          </Link>
        )}
      </div>

      <div className="fc-home__grid">
        <section className="fc-home__fridge" aria-label={t('home.fridgeLabel')}>
          <img className="fc-home__mascot" src={mascotUrl} alt="" />
          <div className="fc-home__fridgebody">
            <dl className="fc-home__stats">
              <div className="fc-home__stat">
                <dt className="fc-home__statlabel">
                  {t('home.productsWord', { count: products.length })}
                </dt>
                <dd className="fc-home__statvalue">{items.isSuccess ? products.length : '–'}</dd>
              </div>
              <div className="fc-home__stat">
                <dt className="fc-home__statlabel">
                  {t('home.spoilingWord', { count: spoiling })}
                </dt>
                <dd className="fc-home__statvalue">{items.isSuccess ? spoiling : '–'}</dd>
              </div>
            </dl>
            <div className="fc-home__fridgeactions">
              <Link
                to={APP_PATHS.fridge}
                className="fc-btn fc-btn--primary fc-btn--md"
                aria-label={t('home.openFridge')}
              >
                <span>
                  {t('home.open')}
                  <span className="fc-home__wide" aria-hidden="true">
                    {` ${t('home.openWide')}`}
                  </span>
                </span>
              </Link>
              <Link
                to={APP_PATHS.fridgeAdd}
                className="fc-btn fc-btn--plain fc-btn--md fc-home__wideonly"
              >
                <NavIcon name="plus" />
                {t('fridge.addProduct')}
              </Link>
            </div>
          </div>
        </section>

        <UseFirst />
      </div>

      <section className="fc-home__add" aria-labelledby="home-add-title">
        <h2 id="home-add-title" className="fc-home__subtitle">
          {t('home.addTitle')}
        </h2>
        <Link to={APP_PATHS.fridgeAdd} className="fc-home__tile">
          <NavIcon name="plus" />
          <span className="fc-home__tiletext">
            <span className="fc-home__tiletitle">{t('home.addManual')}</span>
            <span className="fc-home__tilemeta">{t('home.addManualMeta')}</span>
          </span>
        </Link>
        <Link to={APP_PATHS.fridgeReceipt} className="fc-home__tile">
          <NavIcon name="receipt" />
          <span className="fc-home__tiletext">
            <span className="fc-home__tiletitle">{t('home.addReceipt')}</span>
            <span className="fc-home__tilemeta">{t('home.addReceiptMeta')}</span>
          </span>
        </Link>
      </section>

      <Link to={APP_PATHS.shopping} className="fc-home__shopping">
        <span className="fc-home__shopicon">
          <NavIcon name="cart" />
        </span>
        <span className="fc-home__tiletext">
          <span className="fc-home__tiletitle">
            {shopping.length > 0
              ? t('home.shopping.title', { count: shopping.length })
              : t('shell.nav.shopping')}
          </span>
          <span className="fc-home__tilemeta">
            {lists.isSuccess && shopping.length === 0 && t('home.shopping.none')}
            {shopping
              .map((list) => {
                const left = itemsLeft(list);
                return left > 0
                  ? t('home.shopping.left', { name: list.name, count: left })
                  : t('home.shopping.done', { name: list.name });
              })
              .join(' · ')}
          </span>
        </span>
        <NavIcon name="forward" />
      </Link>
    </section>
  );
}
