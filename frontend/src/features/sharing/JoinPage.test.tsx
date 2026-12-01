import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../i18n';
import { createMockAuthApi, resetAuthMock } from '../../api/authMock';
import { resetFridgesMock } from '../../api/fridgesMock';
import { InviteUnavailableError } from '../../api/invitesTypes';
import type { InviteInfo, InvitesApi } from '../../api/invitesTypes';
import { useAuthStore } from '../../store/authStore';
import { renderAppAt } from '../auth/authTestUtils';

vi.mock('../../api/auth', async () => {
  const { createMockAuthApi } = await import('../../api/authMock');
  return { authApi: createMockAuthApi(0), isAuthMockEnabled: () => true };
});

vi.mock('../../api/profile', () => ({
  profileApi: {
    getProfile: () => Promise.resolve({ themeColor: 'white', isOnboardingDone: true }),
    updateProfile: () => Promise.resolve({ themeColor: 'white', isOnboardingDone: true }),
  },
}));

vi.mock('../../api/fridges', async () => {
  const { createMockFridgesApi } = await import('../../api/fridgesMock');
  return { fridgesApi: createMockFridgesApi(0) };
});

const invitesApiMock = vi.hoisted(() => ({
  getInvite: vi.fn(),
  joinInvite: vi.fn(),
}));

vi.mock('../../api/invites', () => ({ invitesApi: invitesApiMock satisfies InvitesApi }));

const GUEST_INFO: InviteInfo = {
  fridgeName: 'Дача',
  invitedBy: 'Олена',
  membershipStatus: null,
};

async function openJoinPage() {
  await createMockAuthApi(0).loginEmail('marta@example.com', 'freecook26');
  return renderAppAt('/join/abc');
}

describe('JoinPage', () => {
  beforeEach(() => {
    resetAuthMock();
    resetFridgesMock([]);
    useAuthStore.setState({ accessToken: null, status: 'unknown' });
    invitesApiMock.getInvite.mockReset();
    invitesApiMock.joinInvite.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('sends a logged-out guest to the login screen and keeps the link to return to', async () => {
    const router = renderAppAt('/join/abc');

    expect(await screen.findByRole('tab', { name: 'Вхід' })).toBeTruthy();
    expect(router.getPathname()).toBe('/login');
    expect(invitesApiMock.getInvite).not.toHaveBeenCalled();
  });

  it('shows the fridge and the owner with a Join button', async () => {
    invitesApiMock.getInvite.mockResolvedValue(GUEST_INFO);
    await openJoinPage();

    expect(await screen.findByText('Дача')).toBeTruthy();
    expect(screen.getByText('Запрошує Олена')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Приєднатися' })).toBeTruthy();
    expect(invitesApiMock.getInvite).toHaveBeenCalledWith('abc');
  });

  it('shows the waiting state after joining', async () => {
    invitesApiMock.getInvite.mockResolvedValue(GUEST_INFO);
    invitesApiMock.joinInvite.mockResolvedValue({ id: 'm1', fridgeId: 'f1', status: 'pending' });
    await openJoinPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Приєднатися' }));

    expect(await screen.findByRole('heading', { name: 'Очікуємо підтвердження' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Олена');
    expect(screen.queryByRole('button', { name: 'Приєднатися' })).toBeNull();
    expect(invitesApiMock.joinInvite).toHaveBeenCalledWith('abc');
  });

  it('shows the waiting state again for a request that was already sent', async () => {
    invitesApiMock.getInvite.mockResolvedValue({ ...GUEST_INFO, membershipStatus: 'pending' });
    await openJoinPage();

    expect(await screen.findByRole('heading', { name: 'Очікуємо підтвердження' })).toBeTruthy();
  });

  it('shows the approval without a reload and points to the fridge list', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    invitesApiMock.getInvite
      .mockResolvedValueOnce({ ...GUEST_INFO, membershipStatus: 'pending' })
      .mockResolvedValue({ ...GUEST_INFO, membershipStatus: 'active' });
    await openJoinPage();
    await screen.findByRole('heading', { name: 'Очікуємо підтвердження' });

    await vi.advanceTimersByTimeAsync(5000);

    expect(await screen.findByRole('heading', { name: 'Ви в холодильнику «Дача»' })).toBeTruthy();
    const link = screen.getByRole('link', { name: 'До холодильників' });
    expect(link.getAttribute('href')).toBe('/fridges');
  });

  it.each([
    ['limitReached', 'Усі місця вже зайняті'],
    ['expired', 'Запрошення більше не дійсне'],
    ['revoked', 'Запрошення скасовано'],
    ['notFound', 'Запрошення не знайдено'],
  ] as const)('shows a clear message for a %s link', async (reason, title) => {
    invitesApiMock.getInvite.mockRejectedValue(new InviteUnavailableError(reason));
    await openJoinPage();

    expect(await screen.findByRole('heading', { name: title })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'На головну' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Приєднатися' })).toBeNull();
  });

  it('shows the full message when the last place goes while the guest looks', async () => {
    invitesApiMock.getInvite.mockResolvedValue(GUEST_INFO);
    invitesApiMock.joinInvite.mockRejectedValue(new InviteUnavailableError('limitReached'));
    await openJoinPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Приєднатися' }));

    expect(await screen.findByRole('heading', { name: 'Усі місця вже зайняті' })).toBeTruthy();
  });

  it('offers to try again when the link cannot be loaded', async () => {
    invitesApiMock.getInvite
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue(GUEST_INFO);
    await openJoinPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Спробувати ще раз' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Приєднатися' })).toBeTruthy());
  });
});
