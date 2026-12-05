import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import '../../i18n';
import { resetAuthMock } from '../../api/authMock';
import { renderAppAt } from '../auth/authTestUtils';

vi.mock('../../api/auth', async () => {
  const { createMockAuthApi } = await import('../../api/authMock');
  return { authApi: createMockAuthApi(0), isAuthMockEnabled: () => true };
});

vi.mock('../../api/profile', async () => {
  const { createMockProfileApi } = await import('../../api/profileMock');
  return { profileApi: createMockProfileApi(0) };
});

afterEach(() => {
  cleanup();
  resetAuthMock();
});

describe('legal pages', () => {
  it('open from the login screen without logging in', async () => {
    const { getPathname } = renderAppAt('/login');

    expect(await screen.findByRole('link', { name: 'умовами користування' })).toHaveAttribute(
      'href',
      '/terms',
    );
    expect(screen.getByRole('link', { name: 'політикою конфіденційності' })).toHaveAttribute(
      'href',
      '/privacy',
    );
    expect(getPathname()).toBe('/login');
  });

  it('show the terms at /terms', async () => {
    const { getPathname } = renderAppAt('/terms');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Умови користування' }),
    ).toBeTruthy();
    expect(getPathname()).toBe('/terms');
    expect(screen.getByRole('link', { name: 'Повернутися до входу' })).toHaveAttribute(
      'href',
      '/login',
    );
  });

  it('show the privacy policy at /privacy, with the health data section', async () => {
    renderAppAt('/privacy');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Політика конфіденційності' }),
    ).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Які дані ми зберігаємо' })).toBeTruthy();
  });
});
