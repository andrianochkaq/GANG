import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { accountApi } from '../../api/account';
import type { LoginMethod } from '../../api/accountTypes';
import type { Profile } from '../../api/profileTypes';
import { clearRefreshToken } from '../../api/refreshTokenStorage';
import BaseCodeInput, { CODE_LENGTH } from '../../components/ui/BaseCodeInput';
import { useAuthStore } from '../../store/authStore';
import AuthErrorMessage from '../auth/AuthErrorMessage';
import AuthResendHint from '../auth/AuthResendHint';
import { useResendTimer } from '../auth/useResendTimer';
import { useModalFocus } from '../shopping/useModalFocus';

type DangerZoneDeleteDialogProps = {
  profile: Profile;
  onClose: () => void;
};

// The ways the code can reach the person, in the order of the Edit profile
// screen; only the ones the account has are offered.
export function getDeletionMethods(profile: Profile): LoginMethod[] {
  const methods: LoginMethod[] = [];
  if (profile.email) methods.push('email');
  if (profile.phone) methods.push('phone');
  if (profile.isTelegramLinked) methods.push('telegram');
  return methods;
}

// Deleting the account (FC-910): says what happens to the data and to shared
// fridges, sends a fresh code to a linked contact and deletes the account
// with it (FC-907). The session then ends here: the tokens are gone on the
// server, so the person is simply signed out and cannot sign in again.
export default function DangerZoneDeleteDialog({ profile, onClose }: DangerZoneDeleteDialogProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();
  const clearSession = useAuthStore((state) => state.clearSession);
  const timer = useResendTimer();
  const methods = getDeletionMethods(profile);
  const [method, setMethod] = useState<LoginMethod | undefined>(methods[0]);
  const [sentTo, setSentTo] = useState<LoginMethod | null>(null);
  const [code, setCode] = useState('');
  const [isIncomplete, setIsIncomplete] = useState(false);

  useModalFocus(dialogRef, onClose);

  const requestCode = useMutation({
    mutationFn: (target: LoginMethod) => accountApi.requestDeletionCode(target),
    onSuccess: (_data, target) => {
      setSentTo(target);
      setCode('');
      timer.restart();
    },
  });

  const deleteAccount = useMutation({
    mutationFn: () => accountApi.deleteAccount(sentTo as LoginMethod, code),
    onSuccess: () => {
      clearRefreshToken();
      queryClient.clear();
      clearSession();
    },
  });

  function describeContact(target: LoginMethod): string {
    if (target === 'email') return profile.email ?? '';
    if (target === 'phone') return profile.phone ?? '';
    return t('profile.danger.method.telegram');
  }

  function handleRequestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (method && !requestCode.isPending) {
      requestCode.mutate(method);
    }
  }

  function handleDelete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const isComplete = code.length === CODE_LENGTH;
    setIsIncomplete(!isComplete);
    if (isComplete && !deleteAccount.isPending) {
      deleteAccount.mutate();
    }
  }

  return (
    <div className="fc-modal">
      <div className="fc-modal__scrim" aria-hidden="true" onClick={onClose} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="danger-delete-title"
        className="fc-modal__sheet"
      >
        <span className="fc-modal__handle" aria-hidden="true" />
        <h2 id="danger-delete-title" className="fc-modal__title">
          {t('profile.danger.deleteTitle')}
        </h2>
        <p className="fc-modal__text">{t('profile.danger.deleteData')}</p>
        <p className="fc-modal__text">{t('profile.danger.deleteFridges')}</p>

        {sentTo ? (
          <form className="fc-stack" onSubmit={handleDelete} noValidate>
            <p className="fc-modal__text">
              {t('profile.edit.link.codeSentTo', { contact: describeContact(sentTo) })}
            </p>
            <BaseCodeInput
              value={code}
              onChange={(next) => {
                setCode(next);
                setIsIncomplete(false);
              }}
              legend={t('profile.danger.codeLegend')}
              isInvalid={Boolean(deleteAccount.error) || isIncomplete}
              describedBy="danger-delete-resend"
            />
            {isIncomplete && (
              <p className="fc-field__error" role="alert">
                {t('auth.code.incomplete')}
              </p>
            )}
            <AuthErrorMessage error={deleteAccount.error ?? requestCode.error} />
            <AuthResendHint
              id="danger-delete-resend"
              secondsLeft={timer.secondsLeft}
              countdownKey="profile.edit.link.resendIn"
              linkKey="profile.edit.link.resendNow"
              onResend={() => {
                deleteAccount.reset();
                requestCode.mutate(sentTo);
              }}
              isSending={requestCode.isPending}
            />
            <div className="fc-modal__actions">
              <button type="button" className="fc-btn fc-btn--neutral" onClick={onClose}>
                {t('profile.danger.cancel')}
              </button>
              <button
                type="submit"
                className="fc-btn fc-btn--danger"
                aria-busy={deleteAccount.isPending || undefined}
              >
                {t('profile.danger.confirm')}
              </button>
            </div>
          </form>
        ) : (
          <form className="fc-stack" onSubmit={handleRequestCode} noValidate>
            {methods.length === 0 ? (
              <p className="fc-field__error" role="alert">
                {t('profile.danger.noMethods')}
              </p>
            ) : (
              <fieldset className="fc-field fc-fieldset">
                <legend className="fc-field__label">{t('profile.danger.methodLegend')}</legend>
                <div className="fc-seg fc-seg--radios">
                  {methods.map((option) => (
                    <label key={option}>
                      <input
                        type="radio"
                        name="danger-delete-method"
                        className="fc-sr"
                        checked={method === option}
                        onChange={() => setMethod(option)}
                      />
                      {t(`profile.danger.method.${option}`)}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <AuthErrorMessage error={requestCode.error} />
            <div className="fc-modal__actions">
              <button type="button" className="fc-btn fc-btn--neutral" onClick={onClose}>
                {t('profile.danger.cancel')}
              </button>
              <button
                type="submit"
                className="fc-btn fc-btn--danger"
                disabled={!method}
                aria-busy={requestCode.isPending || undefined}
              >
                {t('profile.danger.sendCode')}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
