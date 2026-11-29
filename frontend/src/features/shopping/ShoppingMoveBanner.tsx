import { useTranslation } from 'react-i18next';

type ShoppingMoveBannerProps = {
  boughtCount: number;
  isMoving: boolean;
  onAccept: () => void;
};

// The offer to put what is bought into the fridge (Banner.md, tip variant:
// a helpful context line with an action on the right). It never blocks.
export default function ShoppingMoveBanner({
  boughtCount,
  isMoving,
  onAccept,
}: ShoppingMoveBannerProps) {
  const { t } = useTranslation();

  return (
    <div className="fc-banner fc-banner--tip fc-shopping__banner" role="status">
      <span className="fc-shopping__bannertext">
        {t('shopping.banner.text', { count: boughtCount })}
      </span>
      <button
        type="button"
        className="fc-field__link fc-shopping__bannerlink"
        disabled={isMoving}
        onClick={onAccept}
      >
        {t('shopping.banner.accept')}
      </button>
    </div>
  );
}
