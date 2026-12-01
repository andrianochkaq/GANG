import { isAxiosError } from 'axios';
import { z } from 'zod';

import { apiClient } from './client';
import { InviteUnavailableError } from './invitesTypes';
import type { InviteInfo, InviteUnavailableReason, InvitesApi, JoinResult } from './invitesTypes';

export function invitePath(token: string): string {
  return `/api/invites/${encodeURIComponent(token)}/`;
}

const UNAVAILABLE_REASONS: Record<string, InviteUnavailableReason> = {
  invite_not_found: 'notFound',
  invite_revoked: 'revoked',
  invite_expired: 'expired',
  invite_limit_reached: 'limitReached',
};

const membershipStatusSchema = z.enum(['active', 'pending']);

const inviteInfoSchema = z.object({
  fridge_name: z.string(),
  invited_by: z.string(),
  membership_status: membershipStatusSchema.nullable(),
});

const joinResultSchema = z.object({
  id: z.string(),
  fridge_id: z.string(),
  status: membershipStatusSchema,
});

export function toInviteInfo(data: unknown): InviteInfo {
  const parsed = inviteInfoSchema.parse(data);
  return {
    fridgeName: parsed.fridge_name,
    invitedBy: parsed.invited_by,
    membershipStatus: parsed.membership_status,
  };
}

export function toJoinResult(data: unknown): JoinResult {
  const parsed = joinResultSchema.parse(data);
  return { id: parsed.id, fridgeId: parsed.fridge_id, status: parsed.status };
}

// A link that cannot be used is a normal answer for the screen, not a failure.
export function toInviteError(error: unknown): unknown {
  if (isAxiosError(error)) {
    const code: unknown = (error.response?.data as { code?: unknown } | undefined)?.code;
    const reason = typeof code === 'string' ? UNAVAILABLE_REASONS[code] : undefined;
    if (reason) {
      return new InviteUnavailableError(reason);
    }
  }
  return error;
}

export const httpInvitesApi: InvitesApi = {
  async getInvite(token) {
    try {
      const response = await apiClient.get(invitePath(token));
      return toInviteInfo(response.data);
    } catch (error) {
      throw toInviteError(error);
    }
  },
  async joinInvite(token) {
    try {
      const response = await apiClient.post(`${invitePath(token)}join/`);
      return toJoinResult(response.data);
    } catch (error) {
      throw toInviteError(error);
    }
  },
};
