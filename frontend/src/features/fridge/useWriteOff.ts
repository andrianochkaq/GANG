import { useMutation, useQueryClient } from '@tanstack/react-query';

import { fridgeItemsApi } from '../../api/fridgeItems';
import type { WriteOffLineInput, WriteOffReason } from '../../api/fridgeItemsTypes';
import { fridgeQueryKey } from '../fridges/useFridges';

function useRefreshFridge() {
  const queryClient = useQueryClient();
  return (fridgeId: string) => {
    void queryClient.invalidateQueries({ queryKey: fridgeQueryKey(fridgeId, 'items') });
    void queryClient.invalidateQueries({ queryKey: fridgeQueryKey(fridgeId, 'use-first') });
    void queryClient.invalidateQueries({ queryKey: ['fridges'] });
  };
}

type WriteOffVariables = { fridgeId: string; lines: WriteOffLineInput[]; reason: WriteOffReason };

// Takes several items out at once (FC-505); the fridge screens refresh.
export function useWriteOff() {
  const refresh = useRefreshFridge();
  return useMutation({
    mutationFn: ({ fridgeId, lines, reason }: WriteOffVariables) =>
      fridgeItemsApi.writeOff(fridgeId, lines, reason),
    onSuccess: (_record, { fridgeId }) => refresh(fridgeId),
  });
}

// Puts a write-off back while its 10 seconds last.
export function useUndoWriteOff() {
  const refresh = useRefreshFridge();
  return useMutation({
    mutationFn: ({ fridgeId, writeOffId }: { fridgeId: string; writeOffId: string }) =>
      fridgeItemsApi.undoWriteOff(fridgeId, writeOffId),
    onSettled: (_items, _error, { fridgeId }) => refresh(fridgeId),
  });
}
