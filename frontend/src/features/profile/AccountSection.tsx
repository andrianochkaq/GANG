import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { accountApi } from '../../api/account';
import type { LinkResult, LoginMethod } from '../../api/accountTypes';
import type { Profile } from '../../api/profileTypes';
import AuthErrorMessage from '../auth/AuthErrorMessage';
import { PROFILE_QUERY_KEY } from '../onboarding/useProfile';
import AccountSectionAddEmail from './AccountSectionAddEmail';
import AccountSectionAddPhone from './AccountSectionAddPhone';
import AccountSectionAddTelegram from './AccountSectionAddTelegram';
import AccountSectionMerge from './AccountSectionMerge';
import type { MergeRequest } from './AccountSectionMerge';
import AccountSectionPassword from './AccountSectionPassword';
import AccountSectionRow from './AccountSectionRow';

// Linked logins on the EditProfile board: email, phone and Telegram, each
// added with a proof (code or bot) and removed unless it is the last one.
// A contact that belongs to another account offers a merge.
export default function AccountSection({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [openMethod, setOpenMethod] = useState<LoginMethod | null>(null);
  const [mergeRequest, setMergeRequest] = useState<MergeRequest | null>(null);

  const saveProfile = useCallback(
    (next: Profile) => {
      queryClient.setQueryData(PROFILE_QUERY_KEY, next);
      setOpenMethod(null);
      setMergeRequest(null);
    },
    [queryClient],
  );

  const remove = useMutation({
    mutationFn: (method: LoginMethod) => accountApi.removeLoginMethod(method),
    onSuccess: saveProfile,
  });

  const handleResult = useCallback(
    (result: LinkResult, contact: string, password?: string) => {
      if (result.status === 'linked') {
        saveProfile(result.profile);
        return;
      }
      setOpenMethod(null);
      setMergeRequest({ offer: result.offer, contact, password });
    },
    [saveProfile],
  );

  const handleCancel = useCallback(() => setOpenMethod(null), []);

  function handleAdd(method: LoginMethod) {
    remove.reset();
    setMergeRequest(null);
    setOpenMethod(method);
  }

  function handleRemove(method: LoginMethod) {
    if (!remove.isPending) {
      setOpenMethod(null);
      setMergeRequest(null);
      remove.mutate(method);
    }
  }

  const rows: Array<{ method: LoginMethod; value: string | null }> = [
    { method: 'email', value: profile.email ?? null },
    { method: 'phone', value: profile.phone ?? null },
    {
      method: 'telegram',
      value: profile.isTelegramLinked ? t('profile.edit.account.telegramLinked') : null,
    },
  ];

  return (
    <section className="fc-card" aria-labelledby="account-title">
      <h2 id="account-title" className="fc-card__title">
        {t('profile.edit.account.title')}
      </h2>
      <p className="fc-field__hint">{t('profile.edit.account.subtitle')}</p>
      {rows.map((row) => (
        <AccountSectionRow
          key={row.method}
          method={row.method}
          value={row.value}
          isBusy={remove.isPending && remove.variables === row.method}
          onAdd={handleAdd}
          onRemove={handleRemove}
        />
      ))}
      <AuthErrorMessage error={remove.error} />
      {openMethod === 'email' ? (
        <AccountSectionAddEmail onResult={handleResult} onCancel={handleCancel} />
      ) : null}
      {openMethod === 'phone' ? (
        <AccountSectionAddPhone onResult={handleResult} onCancel={handleCancel} />
      ) : null}
      {openMethod === 'telegram' ? (
        <AccountSectionAddTelegram onResult={handleResult} onCancel={handleCancel} />
      ) : null}
      {mergeRequest ? (
        <AccountSectionMerge
          request={mergeRequest}
          onMerged={saveProfile}
          onCancel={() => setMergeRequest(null)}
        />
      ) : null}
      {profile.email ? <AccountSectionPassword email={profile.email} /> : null}
    </section>
  );
}
