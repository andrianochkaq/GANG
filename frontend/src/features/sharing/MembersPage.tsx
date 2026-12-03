import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import AuthIcon from '../auth/AuthIcon';
import { useCurrentFridge } from '../fridges/useFridges';
import { APP_PATHS } from '../../routes/paths';
import MembersSection from './MembersSection';

// Members and invitations of the current fridge: Version 3 sub-screen of the
// Profile, built from the "Screens with no board" recipe (back + title, then cards).
export default function MembersPage() {
  const { t } = useTranslation();
  const fridge = useCurrentFridge();

  return (
    <main className="fc-screen" aria-labelledby="members-title">
      <header className="fc-header">
        <Link
          to={APP_PATHS.profile}
          className="fc-iconbtn fc-iconbtn--onbg"
          aria-label={t('members.back')}
        >
          <AuthIcon name="back" />
        </Link>
        <div className="fc-header__text">
          <h1 id="members-title" className="fc-header__title">
            {t('members.title')}
          </h1>
        </div>
      </header>
      {fridge ? <MembersSection fridge={fridge} /> : <div className="fc-skeleton" />}
    </main>
  );
}
