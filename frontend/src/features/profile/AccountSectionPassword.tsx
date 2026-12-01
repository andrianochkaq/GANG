import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { authApi } from '../../api/auth';
import AuthErrorMessage from '../auth/AuthErrorMessage';

// Change password for email accounts: the reset letter (FC-107) is the
// safe way, so the password is never typed on a signed-in screen.
export default function AccountSectionPassword({ email }: { email: string }) {
  const { t } = useTranslation();
  const send = useMutation({ mutationFn: () => authApi.requestPasswordReset(email) });

  return (
    <>
      <div className="fc-listrow">
        <span className="fc-listrow__main">
          <span className="fc-listrow__title">{t('profile.account.changePassword')}</span>
          <span className="fc-listrow__meta">{t('profile.account.changePasswordMeta')}</span>
        </span>
        <button
          type="button"
          className="fc-btn fc-btn--tonal fc-btn--sm"
          aria-busy={send.isPending || undefined}
          onClick={() => {
            if (!send.isPending) {
              send.mutate();
            }
          }}
        >
          {t('profile.edit.account.passwordAction')}
        </button>
      </div>
      {send.isSuccess ? (
        <p className="fc-field__hint" role="status">
          {t('profile.edit.account.passwordSent', { email })}
        </p>
      ) : null}
      <AuthErrorMessage error={send.error} />
    </>
  );
}
