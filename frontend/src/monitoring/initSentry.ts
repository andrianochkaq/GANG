import * as Sentry from '@sentry/react';

export interface InitSentryOptions {
  dsn?: string;
  release?: string;
  isProduction: boolean;
}

export function initSentry(options: InitSentryOptions): boolean {
  if (!options.isProduction || !options.dsn) {
    return false;
  }
  Sentry.init({
    dsn: options.dsn,
    release: options.release || undefined,
    environment: 'production',
    sendDefaultPii: false,
    tracesSampleRate: 0,
  });
  return true;
}
