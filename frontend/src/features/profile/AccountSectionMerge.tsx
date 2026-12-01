import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { accountApi } from '../../api/account';
import type { MergeOffer } from '../../api/accountTypes';
import type { Profile } from '../../api/profileTypes';
import AuthErrorMessage from '../auth/AuthErrorMessage';
import AuthIcon from '../auth/AuthIcon';

const SECONDS_PER_MINUTE = 60;
const MOVED_KEYS = ['fridges', 'shopping', 'recipes', 'chef', 'health'] as const;

export type MergeRequest = {
  offer: MergeOffer;
  contact: string;
  // The password typed for a new email login; the backend needs it only
  // when neither account has one.
  password?: string;
};

type AccountSectionMergeProps = {
  request: MergeRequest;
  onMerged: (profile: Profile) => void;
  onCancel: () => void;
};

// The contact belongs to another account: say what moves and what is
// deleted, and merge only after an explicit tap.
export default function AccountSectionMerge({
  request,
  onMerged,
  onCancel,
}: AccountSectionMergeProps) {
  const { t } = useTranslation();
  const merge = useMutation({
    mutationFn: () => accountApi.mergeAccounts(request.offer.mergeToken, request.password),
    onSuccess: onMerged,
  });
  const minutes = Math.max(1, Math.ceil(request.offer.expiresInSeconds / SECONDS_PER_MINUTE));

  return (
    <div className="fc-stack" role="group" aria-labelledby="account-merge-title">
      <div className="fc-banner fc-banner--warning">
        <AuthIcon name="info" />
        <span>
          <strong id="account-merge-title">{t('profile.edit.merge.title')}</strong>
          <br />
          {t('profile.edit.merge.contact', { contact: request.contact })}
        </span>
      </div>
      <p className="fc-grouplabel">{t('profile.edit.merge.movesTitle')}</p>
      <ul className="fc-hint">
        {MOVED_KEYS.map((key) => (
          <li key={key}>{t(`profile.edit.merge.${key}`)}</li>
        ))}
      </ul>
      <p className="fc-field__hint">
        {t('profile.edit.merge.deletes')} {t('profile.edit.merge.expires', { minutes })}
      </p>
      <AuthErrorMessage error={merge.error} />
      <div className="fc-actions2">
        <button type="button" className="fc-btn fc-btn--plain" onClick={onCancel}>
          {t('profile.edit.merge.cancel')}
        </button>
        <button
          type="button"
          className="fc-btn fc-btn--tonal"
          aria-busy={merge.isPending || undefined}
          onClick={() => {
            if (!merge.isPending) {
              merge.mutate();
            }
          }}
        >
          {t('profile.edit.merge.confirm')}
        </button>
      </div>
    </div>
  );
}
