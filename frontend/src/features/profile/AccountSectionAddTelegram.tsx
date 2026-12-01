import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { accountApi } from '../../api/account';
import AuthErrorMessage from '../auth/AuthErrorMessage';
import AuthIcon from '../auth/AuthIcon';
import type { LinkFlowProps } from './accountSectionTypes';

const DEFAULT_POLL_INTERVAL_MS = 2000;

// The Telegram waiting screen of FC-108, inside the account card: the
// person opens the bot, and the status is polled until it confirms.
export default function AccountSectionAddTelegram({ onResult, onCancel }: LinkFlowProps) {
  const { t } = useTranslation();
  const start = useMutation({ mutationFn: () => accountApi.startTelegramLink() });
  const { mutate: startLink } = start;
  const request = start.data;
  // StrictMode runs effects twice in development; one request is enough.
  const hasStartedRef = useRef(false);
  const hasReportedRef = useRef(false);

  useEffect(() => {
    if (!hasStartedRef.current) {
      hasStartedRef.current = true;
      startLink();
    }
  }, [startLink]);

  const status = useQuery({
    queryKey: ['account', 'telegram', request?.token],
    queryFn: () => accountApi.getTelegramLinkStatus(request?.token ?? ''),
    enabled: Boolean(request),
    refetchInterval: (query) =>
      !query.state.data || query.state.data.status === 'pending'
        ? (request?.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS)
        : false,
    refetchOnWindowFocus: true,
    gcTime: 0,
  });

  const result = status.data;
  useEffect(() => {
    if (
      !hasReportedRef.current &&
      result &&
      (result.status === 'linked' || result.status === 'merge_required')
    ) {
      hasReportedRef.current = true;
      onResult(result, t('profile.edit.account.method.telegram'));
    }
  }, [result, onResult, t]);

  const isExpired = result?.status === 'expired';

  function handleRetry() {
    hasReportedRef.current = false;
    startLink();
  }

  return (
    <div className="fc-stack">
      {isExpired || start.isError ? (
        <>
          {isExpired ? (
            <p className="fc-field__error" role="alert">
              {t('profile.edit.link.telegramExpired')}
            </p>
          ) : null}
          <AuthErrorMessage error={start.error} />
          <button
            type="button"
            className="fc-btn fc-btn--tonal"
            onClick={handleRetry}
            aria-busy={start.isPending || undefined}
          >
            {t('profile.edit.link.telegramRetry')}
          </button>
        </>
      ) : (
        <>
          <div className="fc-auth__wait" role="status">
            <span className="fc-auth__spinner" aria-hidden="true" />
            {request
              ? t('profile.edit.link.telegramWaiting')
              : t('profile.edit.link.telegramPreparing')}
          </div>
          <AuthErrorMessage error={status.error} />
          {request ? (
            <a
              href={request.deepLink}
              target="_blank"
              rel="noopener noreferrer"
              className="fc-btn fc-btn--tonal"
            >
              <AuthIcon name="telegram" />
              {t('profile.edit.link.telegramOpen')}
            </a>
          ) : null}
          <p className="fc-field__hint">{t('profile.edit.link.telegramNote')}</p>
        </>
      )}
      <button type="button" className="fc-btn fc-btn--plain" onClick={onCancel}>
        {t('profile.edit.account.cancel')}
      </button>
    </div>
  );
}
