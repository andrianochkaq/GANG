import type { NewFridgeItem, ProductUnit } from '../../api/fridgeItemsTypes';
import { ITEM_NAME_MAX_LENGTH } from '../../api/fridgeItemsTypes';
import type { ReceiptLine } from '../../api/receiptsTypes';
import {
  MAX_RECEIPT_BYTES,
  RECEIPT_IMAGE_EXTENSIONS,
  RECEIPT_IMAGE_TYPES,
} from '../../api/receiptsTypes';
import { addDays } from '../fridge/productFormat';
import { parseQuantity, quantityInputText } from '../fridge/quantityInput';

// Below this the line is marked "check the name" (the model's own confidence).
export const LOW_CONFIDENCE = 0.7;

// The receipt has no use-by dates, so each line gets a rough one by category,
// in days from today. The person can change it before confirming; "other" gets none.
const SHELF_DAYS_BY_CATEGORY: Record<string, number> = {
  dairy: 7,
  'meat-fish': 3,
  vegetables: 7,
  fruits: 7,
  'grains-pasta': 180,
  bakery: 4,
  drinks: 30,
  'sauces-spices': 180,
  frozen: 90,
  sweets: 60,
};

export function estimateExpiry(category: string, today = new Date()): string {
  const days = SHELF_DAYS_BY_CATEGORY[category];
  return days === undefined ? '' : addDays(days, today);
}

// One line as the person edits it: text fields stay text until confirming.
export type DraftLine = {
  key: string;
  isIncluded: boolean;
  name: string;
  quantity: string;
  unit: ProductUnit;
  category: string;
  // ISO date or ''.
  expiresAt: string;
  catalogProduct: string | null;
  isDoubtful: boolean;
};

export function toDraftLines(lines: ReceiptLine[], today = new Date()): DraftLine[] {
  return lines.map((line, index) => ({
    key: String(index),
    isIncluded: true,
    name: line.name,
    quantity: quantityInputText(line.quantity),
    unit: line.unit,
    category: line.category,
    expiresAt: estimateExpiry(line.category, today),
    catalogProduct: line.catalogProduct,
    isDoubtful: line.confidence < LOW_CONFIDENCE,
  }));
}

export type LineErrors = { name?: 'required'; quantity?: 'invalid' };

export function checkLine(line: DraftLine): LineErrors {
  const errors: LineErrors = {};
  const name = line.name.trim();
  if (!name || name.length > ITEM_NAME_MAX_LENGTH) errors.name = 'required';
  if (parseQuantity(line.quantity) === null) errors.quantity = 'invalid';
  return errors;
}

export function hasErrors(errors: LineErrors): boolean {
  return Boolean(errors.name || errors.quantity);
}

// Only the ticked lines, exactly as edited.
export function toNewItems(lines: DraftLine[]): NewFridgeItem[] {
  return lines
    .filter((line) => line.isIncluded)
    .map((line) => ({
      name: line.name.trim(),
      quantity: parseQuantity(line.quantity) as number,
      unit: line.unit,
      catalogProduct: line.catalogProduct,
      category: line.category,
      expiresAt: line.expiresAt || null,
    }));
}

export type FileProblem = 'tooLarge' | 'wrongType';

// Types a browser may give a HEIC photo, or none at all; the extension decides then.
const UNCLEAR_TYPES = ['', 'image/heif', 'image/heic-sequence', 'application/octet-stream'];

// The same checks as services/upload.py, so a wrong file fails before uploading.
export function checkReceiptFile(file: File): FileProblem | null {
  const dot = file.name.lastIndexOf('.');
  const extension = dot === -1 ? '' : file.name.slice(dot + 1).toLowerCase();
  const isKnownType = (RECEIPT_IMAGE_TYPES as readonly string[]).includes(file.type);
  const isKnownExtension = (RECEIPT_IMAGE_EXTENSIONS as readonly string[]).includes(extension);
  if (!isKnownType && !(UNCLEAR_TYPES.includes(file.type) && isKnownExtension)) {
    return 'wrongType';
  }
  return file.size > MAX_RECEIPT_BYTES ? 'tooLarge' : null;
}
