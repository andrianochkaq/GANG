import { z } from 'zod';

import { toAuthApiError } from './authErrors';
import { apiClient } from './client';
import { fridgePath } from './fridgesHttp';
import type { FridgeInvite, FridgeMember, MembersApi } from './membersTypes';

export function membersPath(fridgeId: string): string {
  return `${fridgePath(fridgeId)}members/`;
}

export function invitesPath(fridgeId: string): string {
  return `${fridgePath(fridgeId)}invites/`;
}

const memberSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: z.enum(['owner', 'member']).catch('member'),
  status: z.enum(['active', 'pending']),
  is_you: z.boolean(),
  joined_at: z.string(),
});

const inviteSchema = z.object({
  id: z.string(),
  url: z.string(),
  max_uses: z.number().int().positive(),
  use_count: z.number().int().nonnegative(),
  expires_at: z.string().nullable().optional(),
  created_by: z.string(),
  created_by_name: z.string(),
});

export function toMember(data: unknown): FridgeMember {
  const parsed = memberSchema.parse(data);
  return {
    id: parsed.id,
    name: parsed.name,
    role: parsed.role,
    status: parsed.status,
    isYou: parsed.is_you,
    joinedAt: parsed.joined_at,
  };
}

export function toInvite(data: unknown): FridgeInvite {
  const parsed = inviteSchema.parse(data);
  return {
    id: parsed.id,
    url: parsed.url,
    maxUses: parsed.max_uses,
    useCount: parsed.use_count,
    expiresAt: parsed.expires_at ?? null,
    createdBy: parsed.created_by,
    createdByName: parsed.created_by_name,
  };
}

async function send<T>(request: () => Promise<{ data: unknown }>, parse: (data: unknown) => T) {
  try {
    const response = await request();
    return parse(response.data);
  } catch (error) {
    throw toAuthApiError(error);
  }
}

function ignore(): void {
  return undefined;
}

export const httpMembersApi: MembersApi = {
  listMembers(fridgeId) {
    return send(
      () => apiClient.get(membersPath(fridgeId)),
      (data) => z.array(z.unknown()).parse(data).map(toMember),
    );
  },
  approveRequest(fridgeId, membershipId) {
    return send(
      () => apiClient.post(`${membersPath(fridgeId)}${encodeURIComponent(membershipId)}/approve/`),
      ignore,
    );
  },
  rejectRequest(fridgeId, membershipId) {
    return send(
      () => apiClient.post(`${membersPath(fridgeId)}${encodeURIComponent(membershipId)}/reject/`),
      ignore,
    );
  },
  removeMember(fridgeId, membershipId) {
    return send(
      () => apiClient.delete(`${membersPath(fridgeId)}${encodeURIComponent(membershipId)}/`),
      ignore,
    );
  },
  listInvites(fridgeId) {
    return send(
      () => apiClient.get(invitesPath(fridgeId)),
      (data) => z.array(z.unknown()).parse(data).map(toInvite),
    );
  },
  createInvite(fridgeId, maxUses) {
    return send(() => apiClient.post(invitesPath(fridgeId), { max_uses: maxUses }), toInvite);
  },
  revokeInvite(fridgeId, inviteId) {
    return send(
      () => apiClient.delete(`${invitesPath(fridgeId)}${encodeURIComponent(inviteId)}/`),
      ignore,
    );
  },
  leaveFridge(fridgeId) {
    return send(() => apiClient.post(`${fridgePath(fridgeId)}leave/`), ignore);
  },
  deleteFridge(fridgeId) {
    return send(() => apiClient.delete(fridgePath(fridgeId)), ignore);
  },
};
