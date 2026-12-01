import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';

import { InviteUnavailableError } from '../../api/invitesTypes';
import mascotUrl from '../../assets/mascot-fridge.png';
import { APP_PATHS } from '../../routes/paths';
import TheAuthLayout from '../auth/TheAuthLayout';
import { useInvite, useJoinInvite } from './useInvite';

// Join by invitation link (/join/:token). There is no board for it, so it
// follows Login3: mascot, title, one primary button, then a waiting state.
// A logged-out guest is sent to the login screen by ProtectedRoute and
// comes back here afterwards.
export default function JoinPage() {
  const { t } = useTranslation();
  const { token = '' } = useParams();
  const invite = useInvite(token);
  const join = useJoinInvite(token);

  const unavailableError = [invite.error, join.error].find(
    (error): error is InviteUnavailableError => error instanceof InviteUnavailableError,
  );
  const info = invite.data;
  const nameMeta = { name: info?.invitedBy };

  function renderBody() {
    if (unavailableError) {
      const { reason } = unavailableError;
      return (
        <>
          <div className="fc-auth__intro" role="alert">
            <h1 className="fc-auth__title">{t(`join.unavailable.${reason}.title`)}</h1>
            <p className="fc-auth__text">{t(`join.unavailable.${reason}.text`)}</p>
          </div>
          <Link to={APP_PATHS.home} className="fc-btn fc-btn--primary fc-btn--block">
            {t('join.toHome')}
          </Link>
        </>
      );
    }

    if (invite.isPending) {
      return (
        <div className="fc-skeleton" aria-busy="true">
          <span className="fc-sr">{t('join.loading')}</span>
        </div>
      );
    }

    if (invite.isError || !info) {
      return (
        <>
          <p className="fc-field__error" role="alert">
            {t('join.loadError')}
          </p>
          <button
            type="button"
            className="fc-btn fc-btn--primary fc-btn--block"
            onClick={() => void invite.refetch()}
          >
            {t('join.retry')}
          </button>
        </>
      );
    }

    if (info.membershipStatus === 'active') {
      return (
        <>
          <div className="fc-auth__intro">
            <h1 className="fc-auth__title">
              {t('join.approved.title', { fridge: info.fridgeName })}
            </h1>
            <p className="fc-auth__text">{t('join.approved.text')}</p>
          </div>
          <Link to={APP_PATHS.fridges} className="fc-btn fc-btn--primary fc-btn--block">
            {t('join.approved.action')}
          </Link>
        </>
      );
    }

    if (info.membershipStatus === 'pending') {
      return (
        <>
          <div className="fc-auth__intro">
            <h1 className="fc-auth__title">{t('join.waiting.title')}</h1>
            <p className="fc-auth__text">{t('join.waiting.text', { fridge: info.fridgeName })}</p>
          </div>
          <div className="fc-auth__wait" role="status">
            <span className="fc-auth__spinner" aria-hidden="true" />
            {t('join.waiting.status', nameMeta)}
          </div>
          <Link to={APP_PATHS.home} className="fc-btn fc-btn--secondary fc-btn--block">
            {t('join.toHome')}
          </Link>
        </>
      );
    }

    return (
      <>
        <div className="fc-auth__intro">
          <h1 className="fc-auth__title">{t('join.title')}</h1>
          <p className="fc-auth__text">{t('join.text')}</p>
        </div>
        <div className="fc-auth__infobox">
          <span className="fc-auth__infotitle">{info.fridgeName}</span>
          <p className="fc-auth__infotext">{t('join.owner', nameMeta)}</p>
        </div>
        {join.isError && (
          <p className="fc-field__error" role="alert">
            {t('join.joinError')}
          </p>
        )}
        <button
          type="button"
          className="fc-btn fc-btn--primary fc-btn--block"
          aria-busy={join.isPending || undefined}
          onClick={() => {
            if (!join.isPending) {
              join.mutate();
            }
          }}
        >
          {t('join.action')}
        </button>
        <p className="fc-auth__note">{t('join.approvalNote', nameMeta)}</p>
      </>
    );
  }

  return (
    <TheAuthLayout brandTitle={t('join.brandTitle')} brandText={t('join.brandText')} isRoot>
      <div className="fc-auth__mascot">
        <div className="fc-auth__mascotcircle">
          <img src={mascotUrl} alt={t('auth.mascotAlt')} />
        </div>
        <span className="fc-auth__wordmark">{t('app.name')}</span>
      </div>
      {renderBody()}
    </TheAuthLayout>
  );
}
