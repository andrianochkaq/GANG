import { z } from 'zod';

import { toAuthApiError } from './authErrors';
import { apiClient } from './client';
import { isProductUnit } from './fridgeItemsTypes';
import { fridgePath } from './fridgesHttp';
import type { Receipt, ReceiptLine, ReceiptsApi } from './receiptsTypes';

export function receiptsPath(fridgeId: string): string {
  return `${fridgePath(fridgeId)}receipts/`;
}

export function receiptPath(fridgeId: string, receiptId: string): string {
  return `${receiptsPath(fridgeId)}${encodeURIComponent(receiptId)}/`;
}

// A 10 MB photo on a slow phone connection takes longer than the usual 10 s.
const UPLOAD_TIMEOUT_MS = 60_000;

const lineSchema = z.object({
  name: z.string(),
  // recognition.py keeps the quantity as a string ("1.000").
  quantity: z.union([z.string(), z.number()]).transform(Number),
  unit: z.string(),
  category: z.string(),
  confidence: z.number(),
  catalog_product: z.string().nullable().optional(),
});

const receiptSchema = z.object({
  id: z.string(),
  status: z.enum(['uploaded', 'processing', 'ready', 'failed']),
  result: z.object({ lines: z.array(z.unknown()) }).nullable(),
  error_message: z.string(),
  created_at: z.string(),
});

// A line that does not follow the schema is left out rather than breaking the screen.
function toReceiptLine(data: unknown): ReceiptLine | null {
  const parsed = lineSchema.safeParse(data);
  if (!parsed.success) return null;
  const line = parsed.data;
  if (!Number.isFinite(line.quantity) || line.quantity <= 0) return null;
  return {
    name: line.name,
    quantity: line.quantity,
    unit: isProductUnit(line.unit) ? line.unit : 'pcs',
    category: line.category,
    confidence: line.confidence,
    catalogProduct: line.catalog_product ?? null,
  };
}

export function toReceipt(data: unknown): Receipt {
  const receipt = receiptSchema.parse(data);
  const lines = (receipt.result?.lines ?? [])
    .map(toReceiptLine)
    .filter((line): line is ReceiptLine => line !== null);
  return {
    id: receipt.id,
    status: receipt.status,
    lines,
    errorMessage: receipt.error_message,
    createdAt: receipt.created_at,
  };
}

async function call<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request();
  } catch (error) {
    throw toAuthApiError(error);
  }
}

export const httpReceiptsApi: ReceiptsApi = {
  uploadReceipt(fridgeId, image) {
    return call(async () => {
      const body = new FormData();
      body.append('image', image);
      const response = await apiClient.post(receiptsPath(fridgeId), body, {
        timeout: UPLOAD_TIMEOUT_MS,
      });
      return toReceipt(response.data);
    });
  },
  getReceipt(fridgeId, receiptId) {
    return call(async () => {
      const response = await apiClient.get(receiptPath(fridgeId, receiptId));
      return toReceipt(response.data);
    });
  },
};
