import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { accountApi } from '../../api/account';
import BaseCodeInput, { CODE_LENGTH } from '../../components/ui/BaseCodeInput';
import AuthErrorMessage from '../auth/AuthErrorMessage';
import AuthResendHint from '../auth/AuthResendHint';
import { useResendTimer } from '../auth/useResendTimer';
import { getEmailErrorKey, getPasswordErrorKey } from '../auth/validation';
import type { LinkFlowProps } from './accountSectionTypes';

type CodeRequest = { email: string; password: string };

// Adds an email: the address and the password it signs in with, then the
// code from the letter (reuses the FC-108 code input and resend timer).
export default function AccountSectionAddEmail({ onResult, onCancel }: LinkFlowProps) {
  const { t } = useTranslation();
  const timer = useResendTimer();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailErrorKey, setEmailErrorKey] = useState<string | null>(null);
  const [passwordErrorKey, setPasswordErrorKey] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [isIncomplete, setIsIncomplete] = useState(false);

  const requestCode = useMutation({
    mutationFn: (request: CodeRequest) =>
      accountApi.requestEmailLinkCode(request.email, request.password),
    onSuccess: (_data, request) => {
      setSentTo(request.email);
      setCode('');
      timer.restart();
    },
  });

  const link = useMutation({
    mutationFn: () => accountApi.linkEmail(sentTo ?? '', password, code),
    onSuccess: (result) => onResult(result, sentTo ?? '', password),
  });

  function handleRequestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextEmailError = getEmailErrorKey(email);
    const nextPasswordError = getPasswordErrorKey(password, true);
    setEmailErrorKey(nextEmailError);
    setPasswordErrorKey(nextPasswordError);
    if (!nextEmailError && !nextPasswordError && !requestCode.isPending) {
      requestCode.mutate({ email: email.trim(), password });
    }
  }

  function handleConfirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const isComplete = code.length === CODE_LENGTH;
    setIsIncomplete(!isComplete);
    if (isComplete && !link.isPending) {
      link.mutate();
    }
  }

  function handleChangeEmail() {
    setSentTo(null);
    setCode('');
    link.reset();
    requestCode.reset();
  }

  if (sentTo) {
    return (
      <form className="fc-stack" onSubmit={handleConfirm} noValidate>
        <div className="fc-listrow">
          <span className="fc-listrow__main">
            <span className="fc-listrow__meta">
              {t('profile.edit.link.codeSentTo', { contact: sentTo })}
            </span>
          </span>
          <button type="button" className="fc-btn fc-btn--text" onClick={handleChangeEmail}>
            {t('profile.edit.link.change')}
          </button>
        </div>
        <BaseCodeInput
          value={code}
          onChange={(next) => {
            setCode(next);
            setIsIncomplete(false);
          }}
          legend={t('profile.edit.link.emailCodeLegend')}
          isInvalid={Boolean(link.error) || isIncomplete}
          describedBy="account-email-resend"
        />
        {isIncomplete && (
          <p className="fc-field__error" role="alert">
            {t('auth.code.incomplete')}
          </p>
        )}
        <AuthErrorMessage error={link.error ?? requestCode.error} />
        <AuthResendHint
          id="account-email-resend"
          secondsLeft={timer.secondsLeft}
          countdownKey="profile.edit.link.resendIn"
          linkKey="profile.edit.link.resendNow"
          onResend={() => {
            link.reset();
            requestCode.mutate({ email: sentTo, password });
          }}
          isSending={requestCode.isPending}
        />
        <div className="fc-actions2">
          <button type="button" className="fc-btn fc-btn--plain" onClick={onCancel}>
            {t('profile.edit.account.cancel')}
          </button>
          <button
            type="submit"
            className="fc-btn fc-btn--tonal"
            aria-busy={link.isPending || undefined}
          >
            {t('profile.edit.link.confirm')}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form className="fc-stack" onSubmit={handleRequestCode} noValidate>
      <div className="fc-field">
        <label htmlFor="account-email" className="fc-field__label">
          {t('profile.edit.link.emailLabel')}
        </label>
        <input
          id="account-email"
          className="fc-input"
          type="email"
          inputMode="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-invalid={emailErrorKey ? true : undefined}
          aria-describedby={emailErrorKey ? 'account-email-error' : undefined}
        />
        {emailErrorKey ? (
          <p className="fc-field__error" id="account-email-error">
            {t(emailErrorKey)}
          </p>
        ) : null}
      </div>
      <div className="fc-field">
        <label htmlFor="account-email-password" className="fc-field__label">
          {t('profile.edit.link.passwordLabel')}
        </label>
        <input
          id="account-email-password"
          className="fc-input"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          aria-invalid={passwordErrorKey ? true : undefined}
          aria-describedby="account-email-password-hint"
        />
        {passwordErrorKey ? (
          <p className="fc-field__error" id="account-email-password-hint">
            {t(passwordErrorKey)}
          </p>
        ) : (
          <span className="fc-field__hint" id="account-email-password-hint">
            {t('profile.edit.link.passwordHint')}
          </span>
        )}
      </div>
      <AuthErrorMessage error={requestCode.error} />
      <div className="fc-actions2">
        <button type="button" className="fc-btn fc-btn--plain" onClick={onCancel}>
          {t('profile.edit.account.cancel')}
        </button>
        <button
          type="submit"
          className="fc-btn fc-btn--tonal"
          aria-busy={requestCode.isPending || undefined}
        >
          {t('profile.edit.link.sendCode')}
        </button>
      </div>
    </form>
  );
}
