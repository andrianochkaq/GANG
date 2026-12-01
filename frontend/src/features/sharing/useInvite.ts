import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { invitesApi } from '../../api/invites';
import type { InviteInfo } from '../../api/invitesTypes';
import { FRIDGES_QUERY_KEY } from '../fridges/useFridges';

export const INVITE_POLL_INTERVAL_MS = 5000;

function inviteQueryKey(token: string) {
  return ['invite', token] as const;
}

// The link and the guest's place behind it. While the request waits the
// screen asks again, so the approval shows up without a reload. gcTime 0
// keeps one account's link from being shown to the next one.
export function useInvite(token: string) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: inviteQueryKey(token),
    queryFn: () => invitesApi.getInvite(token),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: (current) =>
      current.state.data?.membershipStatus === 'pending' ? INVITE_POLL_INTERVAL_MS : false,
  });

  const isApproved = query.data?.membershipStatus === 'active';
  useEffect(() => {
    if (isApproved) {
      // The approved fridge now belongs in the switcher.
      void queryClient.invalidateQueries({ queryKey: FRIDGES_QUERY_KEY });
    }
  }, [isApproved, queryClient]);

  return query;
}

export function useJoinInvite(token: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => invitesApi.joinInvite(token),
    onSuccess: (result) => {
      queryClient.setQueryData<InviteInfo>(inviteQueryKey(token), (info) =>
        info ? { ...info, membershipStatus: result.status } : info,
      );
    },
  });
}
