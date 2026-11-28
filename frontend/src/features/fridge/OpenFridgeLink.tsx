import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { APP_PATHS } from '../../routes/paths';

// Opens the fridge from the home placeholder until FC-406 builds the
// home fridge card with its own Open button.
export default function OpenFridgeLink() {
  const { t } = useTranslation();
  return (
    <Link to={APP_PATHS.fridge} className="fc-btn fc-btn--primary fc-openfridge">
      {t('fridge.open')}
    </Link>
  );
}
