import i18n from '../i18n';
import { InviteUnavailableError } from './invitesTypes';
import type { InviteInfo, InviteUnavailableReason, InvitesApi } from './invitesTypes';

// In-memory stand-in for /api/invites/, switched on with VITE_AUTH_MOCK=true.
// The tokens "revoked", "expired" and "full" give the unusable-link messages;
// "approved" is a request the creator has already approved.
const RESPONSE_DELAY_MS = 300;
const MOCK_FRIDGE_ID = '00000000-0000-4000-8000-000000000099';
const MOCK_MEMBERSHIP_ID = '00000000-0000-4000-8000-000000000098';

const UNAVAILABLE_TOKENS: Record<string, InviteUnavailableReason> = {
  revoked: 'revoked',
  expired: 'expired',
  full: 'limitReached',
  unknown: 'notFound',
};

let statuses: Record<string, InviteInfo['membershipStatus']> = {};

function wait(delayMs: number): Promise<void> {
  return delayMs > 0 ? new Promise((resolve) => setTimeout(resolve, delayMs)) : Promise.resolve();
}

function checkToken(token: string): void {
  const reason = UNAVAILABLE_TOKENS[token];
  if (reason) {
    throw new InviteUnavailableError(reason);
  }
}

export function resetInvitesMock(): void {
  statuses = {};
}

export function createMockInvitesApi(delayMs = RESPONSE_DELAY_MS): InvitesApi {
  return {
    async getInvite(token) {
      await wait(delayMs);
      checkToken(token);
      return {
        fridgeName: i18n.t('join.mockFridgeName'),
        invitedBy: i18n.t('join.mockOwnerName'),
        membershipStatus: statuses[token] ?? (token === 'approved' ? 'active' : null),
      };
    },
    async joinInvite(token) {
      await wait(delayMs);
      checkToken(token);
      statuses[token] = 'pending';
      return { id: MOCK_MEMBERSHIP_ID, fridgeId: MOCK_FRIDGE_ID, status: 'pending' };
    },
  };
}
