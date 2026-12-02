import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { APP_PATHS } from '../../routes/paths';
import { useProfile } from '../onboarding/useProfile';
import DangerZone from './DangerZone';
import ProfilePageActions from './ProfilePageActions';
import ProfilePageFeatures from './ProfilePageFeatures';
import ProfilePageFridges from './ProfilePageFridges';
import ProfilePageHeader from './ProfilePageHeader';
import ProfilePageNotifications from './ProfilePageNotifications';

// The Profile tab (boards Profile3 and DProfile). Sections: account, features
// (water, calories, app colour), notifications, fridges, log out, and at the
// bottom the data download and account deletion (FC-910). Settings
// save at once; a failed save shows one sentence and the control goes back.
export default function ProfilePage() {
  const { t } = useTranslation();
  const profile = useProfile().data;
  const [hasSaveError, setHasSaveError] = useState(false);

  if (!profile) {
    return (
      <section className="fc-screen" aria-busy="true">
        <span className="fc-sr">{t('profile.loading')}</span>
      </section>
    );
  }

  return (
    <section className="fc-screen" aria-labelledby="profile-title">
      <h1 id="profile-title" className="fc-screen__title">
        {t('profile.title')}
      </h1>
      <ProfilePageHeader profile={profile} />
      {profile.email ? (
        <div className="fc-list">
          <Link to={APP_PATHS.profilePassword} className="fc-listrow">
            <span className="fc-listrow__main">
              <span className="fc-listrow__title">{t('profile.account.changePassword')}</span>
              <span className="fc-listrow__meta">{t('profile.account.changePasswordMeta')}</span>
            </span>
          </Link>
        </div>
      ) : null}
      <ProfilePageFeatures
        savedThemeId={profile.themeColor}
        onError={() => setHasSaveError(true)}
      />
      {hasSaveError ? (
        <p className="fc-field__error" role="alert">
          {t('profile.saveError')}
        </p>
      ) : null}
      <ProfilePageNotifications />
      <ProfilePageFridges />
      <div className="fc-list">
        <Link to={APP_PATHS.recipes} className="fc-listrow">
          <span className="fc-listrow__main">
            <span className="fc-listrow__title">{t('recipes.journal.title')}</span>
            <span className="fc-listrow__meta">{t('recipes.journal.profileMeta')}</span>
          </span>
        </Link>
      </div>
      <ProfilePageActions />
      <DangerZone profile={profile} />
    </section>
  );
}
