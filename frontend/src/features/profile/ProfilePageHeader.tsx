import { useTranslation } from 'react-i18next';

import type { Profile } from '../../api/profileTypes';
import { getProfileDisplayName, getProfileInitials } from './profileFormat';

// Header card of the Profile3 board: avatar, name and email.
export default function ProfilePageHeader({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const displayName = getProfileDisplayName(profile);

  return (
    <section className="fc-card" aria-label={t('profile.account.title')}>
      <div className="fc-listrow fc-listrow--tall">
        <span className="fc-avatar fc-avatar--lg" aria-hidden="true">
          {getProfileInitials(displayName)}
        </span>
        <span className="fc-listrow__main">
          <span className="fc-listrow__title">{displayName || t('profile.accountFallback')}</span>
          {profile.email && profile.email !== displayName ? (
            <span className="fc-listrow__meta">{profile.email}</span>
          ) : null}
        </span>
      </div>
    </section>
  );
}
