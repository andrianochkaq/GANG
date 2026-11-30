import * as Sentry from '@sentry/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { initSentry } from './initSentry';

vi.mock('@sentry/react', () => ({ init: vi.fn() }));

const DSN = 'https://key@sentry.example/1';
const RELEASE = 'v1.0.0';

describe('initSentry', () => {
  beforeEach(() => {
    vi.mocked(Sentry.init).mockClear();
  });

  it('stays off without a DSN', () => {
    const isStarted = initSentry({ dsn: '', isProduction: true });

    expect(isStarted).toBe(false);
    expect(Sentry.init).not.toHaveBeenCalled();
  });

  it('stays off outside the production build', () => {
    const isStarted = initSentry({ dsn: DSN, isProduction: false });

    expect(isStarted).toBe(false);
    expect(Sentry.init).not.toHaveBeenCalled();
  });

  it('starts with the release tag and no personal data', () => {
    const isStarted = initSentry({
      dsn: DSN,
      release: RELEASE,
      isProduction: true,
    });

    expect(isStarted).toBe(true);
    const options = vi.mocked(Sentry.init).mock.calls[0][0];
    expect(options?.dsn).toBe(DSN);
    expect(options?.release).toBe(RELEASE);
    expect(options?.environment).toBe('production');
    expect(options?.sendDefaultPii).toBe(false);
  });

  it('sends no release when the tag is empty', () => {
    initSentry({ dsn: DSN, release: '', isProduction: true });

    const options = vi.mocked(Sentry.init).mock.calls[0][0];
    expect(options?.release).toBeUndefined();
  });
});
