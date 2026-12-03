import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { membersApi } from '../../api/members';
import type { FridgeInvite, FridgeMember } from '../../api/membersTypes';
import { FRIDGES_QUERY_KEY, fridgeQueryKey } from '../fridges/useFridges';

export function membersQueryKey(fridgeId: string) {
  return fridgeQueryKey(fridgeId, 'members');
}

export function invitesQueryKey(fridgeId: string) {
  return fridgeQueryKey(fridgeId, 'invites');
}

export function useMembers(fridgeId: string | undefined) {
  return useQuery({
    queryKey: membersQueryKey(fridgeId ?? ''),
    queryFn: () => membersApi.listMembers(fridgeId ?? ''),
    enabled: Boolean(fridgeId),
    gcTime: 0,
  });
}

export function useInvites(fridgeId: string | undefined) {
  return useQuery({
    queryKey: invitesQueryKey(fridgeId ?? ''),
    queryFn: () => membersApi.listInvites(fridgeId ?? ''),
    enabled: Boolean(fridgeId),
    gcTime: 0,
  });
}

// The number on the Profile badge: people waiting for an answer on the user's links.
export function usePendingRequestCount(fridgeId: string | undefined): number {
  const members = useMembers(fridgeId).data;
  return members ? members.filter((member) => member.status === 'pending').length : 0;
}

type MemberChange = (members: FridgeMember[]) => FridgeMember[];

// Shows the change at once, puts the old list back if the backend refuses,
// and reloads the real list in the end.
function useMemberMutation<Variables>(
  fridgeId: string,
  request: (variables: Variables) => Promise<void>,
  change: (variables: Variables) => MemberChange,
) {
  const queryClient = useQueryClient();
  const key = membersQueryKey(fridgeId);
  return useMutation({
    mutationFn: request,
    onMutate: async (variables: Variables) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<FridgeMember[]>(key);
      if (previous) {
        queryClient.setQueryData<FridgeMember[]>(key, change(variables)(previous));
      }
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(key, context.previous);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: invitesQueryKey(fridgeId) });
      void queryClient.invalidateQueries({ queryKey: FRIDGES_QUERY_KEY });
    },
  });
}

export function useApproveRequest(fridgeId: string) {
  return useMemberMutation(
    fridgeId,
    (membershipId: string) => membersApi.approveRequest(fridgeId, membershipId),
    (membershipId) => (members) =>
      members.map((member) =>
        member.id === membershipId ? { ...member, status: 'active' as const } : member,
      ),
  );
}

export function useRejectRequest(fridgeId: string) {
  return useMemberMutation(
    fridgeId,
    (membershipId: string) => membersApi.rejectRequest(fridgeId, membershipId),
    (membershipId) => (members) => members.filter((member) => member.id !== membershipId),
  );
}

export function useRemoveMember(fridgeId: string) {
  return useMemberMutation(
    fridgeId,
    (membershipId: string) => membersApi.removeMember(fridgeId, membershipId),
    (membershipId) => (members) => members.filter((member) => member.id !== membershipId),
  );
}

export function useCreateInvite(fridgeId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (maxUses: number) => membersApi.createInvite(fridgeId, maxUses),
    onSuccess: (invite) => {
      queryClient.setQueryData<FridgeInvite[]>(invitesQueryKey(fridgeId), (invites) => [
        invite,
        ...(invites ?? []),
      ]);
    },
  });
}

export function useRevokeInvite(fridgeId: string) {
  const queryClient = useQueryClient();
  const key = invitesQueryKey(fridgeId);
  return useMutation({
    mutationFn: (inviteId: string) => membersApi.revokeInvite(fridgeId, inviteId),
    onMutate: async (inviteId) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<FridgeInvite[]>(key);
      if (previous) {
        queryClient.setQueryData<FridgeInvite[]>(
          key,
          previous.filter((invite) => invite.id !== inviteId),
        );
      }
      return { previous };
    },
    onError: (_error, _inviteId, context) => {
      if (context?.previous) {
        queryClient.setQueryData(key, context.previous);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: key });
    },
  });
}

// Leaving or deleting changes which fridges the user has, so every
// per-fridge query and the fridge list are reloaded.
function useExitMutation(request: () => Promise<void>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: request,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: FRIDGES_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ['fridge'] });
    },
  });
}

export function useLeaveFridge(fridgeId: string) {
  return useExitMutation(() => membersApi.leaveFridge(fridgeId));
}

export function useDeleteFridge(fridgeId: string) {
  return useExitMutation(() => membersApi.deleteFridge(fridgeId));
}
