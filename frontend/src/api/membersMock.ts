import i18n from '../i18n';
import type { FridgeInvite, FridgeMember, MembersApi } from './membersTypes';

// In-memory stand-in for the members and invitations endpoints, switched on
// with VITE_AUTH_MOCK=true. Like the backend it shows the user only the
// requests that came through their own links. Leaving or deleting a fridge
// only resolves here: the mock fridge list is not touched.
const RESPONSE_DELAY_MS = 300;

type FridgeState = { members: FridgeMember[]; invites: FridgeInvite[]; nextId: number };

function wait(delayMs: number): Promise<void> {
  return delayMs > 0 ? new Promise((resolve) => setTimeout(resolve, delayMs)) : Promise.resolve();
}

function createState(): FridgeState {
  return {
    nextId: 1,
    members: [
      {
        id: 'm-you',
        name: i18n.t('members.mock.you'),
        role: 'owner',
        status: 'active',
        isYou: true,
        joinedAt: '2026-01-10T09:00:00Z',
      },
      {
        id: 'm-olena',
        name: i18n.t('members.mock.olena'),
        role: 'member',
        status: 'active',
        isYou: false,
        joinedAt: '2026-02-03T18:30:00Z',
      },
      {
        id: 'm-maksym',
        name: i18n.t('members.mock.maksym'),
        role: 'member',
        status: 'pending',
        isYou: false,
        joinedAt: '2026-11-30T12:00:00Z',
      },
    ],
    invites: [],
  };
}

export function createMockMembersApi(delayMs = RESPONSE_DELAY_MS): MembersApi {
  const states = new Map<string, FridgeState>();

  function stateOf(fridgeId: string): FridgeState {
    let state = states.get(fridgeId);
    if (!state) {
      state = createState();
      states.set(fridgeId, state);
    }
    return state;
  }

  return {
    async listMembers(fridgeId) {
      await wait(delayMs);
      return stateOf(fridgeId).members.map((member) => ({ ...member }));
    },
    async approveRequest(fridgeId, membershipId) {
      await wait(delayMs);
      const state = stateOf(fridgeId);
      state.members = state.members.map((member) =>
        member.id === membershipId ? { ...member, status: 'active' } : member,
      );
    },
    async rejectRequest(fridgeId, membershipId) {
      await wait(delayMs);
      const state = stateOf(fridgeId);
      state.members = state.members.filter((member) => member.id !== membershipId);
    },
    async removeMember(fridgeId, membershipId) {
      await wait(delayMs);
      const state = stateOf(fridgeId);
      state.members = state.members.filter((member) => member.id !== membershipId);
    },
    async listInvites(fridgeId) {
      await wait(delayMs);
      return stateOf(fridgeId).invites.map((invite) => ({ ...invite }));
    },
    async createInvite(fridgeId, maxUses) {
      await wait(delayMs);
      const state = stateOf(fridgeId);
      const id = `i-${state.nextId++}`;
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const invite: FridgeInvite = {
        id,
        url: `http://localhost:5173/join/mock-${id}`,
        maxUses,
        useCount: 0,
        expiresAt,
        createdBy: 'm-you',
        createdByName: i18n.t('members.mock.you'),
      };
      state.invites = [invite, ...state.invites];
      return { ...invite };
    },
    async revokeInvite(fridgeId, inviteId) {
      await wait(delayMs);
      const state = stateOf(fridgeId);
      state.invites = state.invites.filter((invite) => invite.id !== inviteId);
    },
    async leaveFridge() {
      await wait(delayMs);
    },
    async deleteFridge() {
      await wait(delayMs);
    },
  };
}
