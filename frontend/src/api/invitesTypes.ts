// A fridge invitation link as a guest sees it (GET /api/invites/<token>/, FC-702).
export type InviteMembershipStatus = 'active' | 'pending';

export type InviteInfo = {
  fridgeName: string;
  invitedBy: string;
  // The guest's place in the fridge; null while they have not asked to join.
  membershipStatus: InviteMembershipStatus | null;
};

// POST /api/invites/<token>/join/: the guest waits for the creator's approval.
export type JoinResult = {
  id: string;
  fridgeId: string;
  status: InviteMembershipStatus;
};

// Why a link cannot be used; the backend answers 404 or 410 with these codes.
export type InviteUnavailableReason = 'notFound' | 'revoked' | 'expired' | 'limitReached';

export class InviteUnavailableError extends Error {
  readonly reason: InviteUnavailableReason;

  constructor(reason: InviteUnavailableReason) {
    super(`The invitation link cannot be used: ${reason}`);
    this.name = 'InviteUnavailableError';
    this.reason = reason;
  }
}

// One contract for the real backend and the mock used with VITE_AUTH_MOCK=true.
// Both reject with an InviteUnavailableError for a link that cannot be used.
export interface InvitesApi {
  getInvite(token: string): Promise<InviteInfo>;
  joinInvite(token: string): Promise<JoinResult>;
}
