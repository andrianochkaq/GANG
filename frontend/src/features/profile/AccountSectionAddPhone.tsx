import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { accountApi } from '../../api/account';
import BaseCodeInput, { CODE_LENGTH } from '../../components/ui/BaseCodeInput';
import AuthErrorMessage from '../auth/AuthErrorMessage';
import AuthResendHint from '../auth/AuthResendHint';
import { COUNTRY_CODES } from '../auth/PhoneLoginPage';
import { useResendTimer } from '../auth/useResendTimer';
import { formatPhoneForDisplay, toE164 } from '../auth/validation';
import type { LinkFlowProps } from './accountSectionTypes';

// Adds a phone: the number, then the SMS code (reuses the FC-108 country
// codes, code input and resend timer).
export default function AccountSectionAddPhone({ onResult, onCancel }: LinkFlowProps) {
  const { t } = useTranslation();
  const timer = useResendTimer();
  const [dialCode, setDialCode] = useState<string>(COUNTRY_CODES[0].dialCode);
  const [localNumber, setLocalNumber] = useState('');
  const [isNumberInvalid, setIsNumberInvalid] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [isIncomplete, setIsIncomplete] = useState(false);

  const requestCode = useMutation({
    mutationFn: (phone: string) => accountApi.requestPhoneLinkCode(phone),
    onSuccess: (_data, phone) => {
      setSentTo(phone);
      setCode('');
      timer.restart();
    },
  });

  const link = useMutation({
    mutationFn: () => accountApi.linkPhone(sentTo ?? '', code),
    onSuccess: (result) => onResult(result, sentTo ?? ''),
  });

  function handleRequestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const phone = toE164(dialCode, localNumber);
    setIsNumberInvalid(!phone);
    if (phone && !requestCode.isPending) {
      requestCode.mutate(phone);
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

  function handleChangeNumber() {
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
              {t('profile.edit.link.codeSentTo', {
                contact: formatPhoneForDisplay(sentTo, dialCode),
              })}
            </span>
          </span>
          <button type="button" className="fc-btn fc-btn--text" onClick={handleChangeNumber}>
            {t('profile.edit.link.change')}
          </button>
        </div>
        <BaseCodeInput
          value={code}
          onChange={(next) => {
            setCode(next);
            setIsIncomplete(false);
          }}
          legend={t('profile.edit.link.phoneCodeLegend')}
          isInvalid={Boolean(link.error) || isIncomplete}
          describedBy="account-phone-resend"
        />
        {isIncomplete && (
          <p className="fc-field__error" role="alert">
            {t('auth.code.incomplete')}
          </p>
        )}
        <AuthErrorMessage error={link.error ?? requestCode.error} />
        <AuthResendHint
          id="account-phone-resend"
          secondsLeft={timer.secondsLeft}
          countdownKey="profile.edit.link.resendIn"
          linkKey="profile.edit.link.resendNow"
          onResend={() => {
            link.reset();
            requestCode.mutate(sentTo);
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
        <label htmlFor="account-phone" className="fc-field__label">
          {t('profile.edit.link.phoneLabel')}
        </label>
        <div className="fc-inputrow">
          <select
            className="fc-select fc-auth__country"
            aria-label={t('profile.edit.link.countryCode')}
            value={dialCode}
            onChange={(event) => setDialCode(event.target.value)}
          >
            {COUNTRY_CODES.map((option) => (
              <option key={option.country} value={option.dialCode}>
                {`${option.country} ${option.dialCode}`}
              </option>
            ))}
          </select>
          <input
            id="account-phone"
            className="fc-input"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            value={localNumber}
            onChange={(event) => setLocalNumber(event.target.value)}
            aria-invalid={isNumberInvalid || undefined}
            aria-describedby={isNumberInvalid ? 'account-phone-error' : undefined}
          />
        </div>
        {isNumberInvalid ? (
          <p className="fc-field__error" id="account-phone-error">
            {t('profile.edit.link.invalidNumber')}
          </p>
        ) : null}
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
