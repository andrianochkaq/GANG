import type { ProductUnit } from './fridgeItemsTypes';

// A receipt photo and what the AI read from it
// (POST/GET /api/fridges/<id>/receipts/, FC-403 and FC-404).
export type ReceiptStatus = 'uploaded' | 'processing' | 'ready' | 'failed';

// One food line of a receipt. Non-food lines never reach the client.
export type ReceiptLine = {
  name: string;
  quantity: number;
  unit: ProductUnit;
  // Category slug (backend Category.slug).
  category: string;
  // How sure the model is of the whole line, from 0 to 1.
  confidence: number;
  // Catalog match, or null when the person has to check the name.
  catalogProduct: string | null;
};

export type Receipt = {
  id: string;
  status: ReceiptStatus;
  // Empty until the status is ready.
  lines: ReceiptLine[];
  // Why it failed, in Ukrainian; empty otherwise.
  errorMessage: string;
  createdAt: string;
};

export interface ReceiptsApi {
  uploadReceipt(fridgeId: string, image: File): Promise<Receipt>;
  getReceipt(fridgeId: string, receiptId: string): Promise<Receipt>;
}

// services/upload.py: MAX_RECEIPT_BYTES and the accepted image types.
export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;
export const RECEIPT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/heic'] as const;
// Some browsers give a HEIC photo no type at all, so the extension counts too.
export const RECEIPT_IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'heic'] as const;

export function isPendingReceipt(receipt: Pick<Receipt, 'status'>): boolean {
  return receipt.status === 'uploaded' || receipt.status === 'processing';
}
