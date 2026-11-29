import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import NavIcon from '../../components/layout/NavIcon';
import { APP_PATHS } from '../../routes/paths';
import { formatLiters } from './waterFormat';

type WaterBehindBannerProps = {
  totalMl: number;
  goalMl: number;
};

// A persistent reminder (Banner.md): a tip banner with an action. It does not
// close; it goes away when the goal is reached.
export default function WaterBehindBanner({ totalMl, goalMl }: WaterBehindBannerProps) {
  const { t } = useTranslation();

  return (
    <div className="fc-banner fc-banner--tip fc-waterbanner" role="status">
      <NavIcon name="water" />
      <span className="fc-waterbanner__text">
        {t('water.banner.text', { total: formatLiters(totalMl), goal: formatLiters(goalMl) })}
      </span>
      <Link to={APP_PATHS.water} className="fc-link fc-waterbanner__action">
        {t('water.banner.action')}
      </Link>
    </div>
  );
}
