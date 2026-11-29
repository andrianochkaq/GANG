import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { fridgeItemsApi } from '../../api/fridgeItems';
import type { NewFridgeItem } from '../../api/fridgeItemsTypes';
import { receiptsApi } from '../../api/receipts';
import type { Receipt } from '../../api/receiptsTypes';
import { isPendingReceipt } from '../../api/receiptsTypes';
import { fridgeItemsKey } from '../fridge/useFridgeItems';
import { fridgeQueryKey } from '../fridges/useFridges';

// How often a receipt being read is asked about again.
export const RECEIPT_POLL_MS = 2000;

export function receiptKey(fridgeId: string, receiptId: string) {
  return fridgeQueryKey(fridgeId, 'receipt', receiptId);
}

export function useUploadReceipt(fridgeId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (image: File) => receiptsApi.uploadReceipt(fridgeId, image),
    // The first poll starts from what the upload answered.
    onSuccess: (receipt) => queryClient.setQueryData(receiptKey(fridgeId, receipt.id), receipt),
  });
}

// The receipt, asked about every 2 s until it is ready or failed.
export function useReceipt(fridgeId: string | undefined, receiptId: string | null) {
  return useQuery({
    queryKey: receiptKey(fridgeId ?? 'none', receiptId ?? 'none'),
    queryFn: () => receiptsApi.getReceipt(fridgeId as string, receiptId as string),
    enabled: Boolean(fridgeId && receiptId),
    refetchInterval: (query) => {
      const receipt = query.state.data as Receipt | undefined;
      return !receipt || isPendingReceipt(receipt) ? RECEIPT_POLL_MS : false;
    },
    // A ready receipt does not change; refetching it would reset nothing but cost a call.
    staleTime: (query) => {
      const receipt = query.state.data as Receipt | undefined;
      return receipt && !isPendingReceipt(receipt) ? Infinity : 0;
    },
  });
}

// Confirm: the ticked lines go into the fridge in one call, all or none.
export function useAddFromReceipt(fridgeId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (items: NewFridgeItem[]) => fridgeItemsApi.addItems(fridgeId, items, 'receipt'),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: fridgeItemsKey(fridgeId) });
      void queryClient.invalidateQueries({ queryKey: ['fridges'] });
      void queryClient.invalidateQueries({ queryKey: fridgeQueryKey(fridgeId, 'use-first') });
    },
  });
}
