import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { APP_PATHS } from '../../routes/paths';
import AuthIcon from '../auth/AuthIcon';
import { useProfile } from '../onboarding/useProfile';
import AccountSection from './AccountSection';
import EditProfileDetails, { EDIT_PROFILE_FORM_ID } from './EditProfileDetails';
import EditProfileGender from './EditProfileGender';

// Board EditProfile (mobile sub-screen; desktop uses the same column):
// name, nickname, gender, linked logins. One accent action: save.
export default function EditProfilePage() {
  const { t } = useTranslation();
  const profile = useProfile().data;

  if (!profile) {
    return (
      <section className="fc-screen" aria-busy="true">
        <span className="fc-sr">{t('profile.edit.loading')}</span>
      </section>
    );
  }

  return (
    <section className="fc-screen" aria-labelledby="edit-profile-title">
      <header className="fc-header">
        <Link
          to={APP_PATHS.profile}
          className="fc-iconbtn fc-iconbtn--onbg"
          aria-label={t('profile.edit.back')}
        >
          <AuthIcon name="back" />
        </Link>
        <div className="fc-header__text">
          <h1 id="edit-profile-title" className="fc-header__title">
            {t('profile.edit.title')}
          </h1>
        </div>
      </header>
      <EditProfileDetails profile={profile} />
      <EditProfileGender profile={profile} />
      <AccountSection profile={profile} />
      <button
        type="submit"
        form={EDIT_PROFILE_FORM_ID}
        className="fc-btn fc-btn--primary fc-btn--block"
      >
        {t('profile.edit.details.save')}
      </button>
    </section>
  );
}
