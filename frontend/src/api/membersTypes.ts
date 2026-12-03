export type MemberRole = 'owner' | 'member';

export type MemberStatus = 'active' | 'pending';

// A person in a fridge, or a request to join that came through the user's own link.
export type FridgeMember = {
  id: string;
  name: string;
  role: MemberRole;
  status: MemberStatus;
  isYou: boolean;
  joinedAt: string;
};

// A working invitation link as its creator or the fridge owner sees it.
export type FridgeInvite = {
  id: string;
  url: string;
  maxUses: number;
  useCount: number;
  expiresAt: string | null;
  createdBy: string;
  createdByName: string;
};

export const INVITE_MAX_USES_LIMIT = 10;

export interface MembersApi {
  listMembers(fridgeId: string): Promise<FridgeMember[]>;
  approveRequest(fridgeId: string, membershipId: string): Promise<void>;
  rejectRequest(fridgeId: string, membershipId: string): Promise<void>;
  removeMember(fridgeId: string, membershipId: string): Promise<void>;
  listInvites(fridgeId: string): Promise<FridgeInvite[]>;
  createInvite(fridgeId: string, maxUses: number): Promise<FridgeInvite>;
  revokeInvite(fridgeId: string, inviteId: string): Promise<void>;
  leaveFridge(fridgeId: string): Promise<void>;
  deleteFridge(fridgeId: string): Promise<void>;
}
