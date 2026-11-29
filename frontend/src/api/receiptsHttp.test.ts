import { describe, expect, it } from 'vitest';

import { receiptPath, receiptsPath, toReceipt } from './receiptsHttp';

const FRIDGE_ID = '11111111-1111-4111-8111-111111111111';

const READY_ROW = {
  id: 'receipt-1',
  status: 'ready',
  result: {
    lines: [
      {
        name: 'Молоко 2,5%',
        quantity: '1.000',
        unit: 'l',
        category: 'dairy',
        confidence: 0.95,
        catalog_product: 'product-1',
      },
      {
        name: 'Сир Г.',
        quantity: '200.000',
        unit: 'g',
        category: 'dairy',
        confidence: 0.4,
        catalog_product: null,
      },
    ],
  },
  error_message: '',
  created_at: '2026-11-29T16:05:00Z',
  updated_at: '2026-11-29T16:05:20Z',
};

describe('receiptsHttp', () => {
  it('builds the receipt paths under the fridge', () => {
    expect(receiptsPath(FRIDGE_ID)).toBe(`/api/fridges/${FRIDGE_ID}/receipts/`);
    expect(receiptPath(FRIDGE_ID, 'receipt-1')).toBe(
      `/api/fridges/${FRIDGE_ID}/receipts/receipt-1/`,
    );
  });

  it('reads a ready receipt with its lines as numbers', () => {
    expect(toReceipt(READY_ROW)).toEqual({
      id: 'receipt-1',
      status: 'ready',
      lines: [
        {
          name: 'Молоко 2,5%',
          quantity: 1,
          unit: 'l',
          category: 'dairy',
          confidence: 0.95,
          catalogProduct: 'product-1',
        },
        {
          name: 'Сир Г.',
          quantity: 200,
          unit: 'g',
          category: 'dairy',
          confidence: 0.4,
          catalogProduct: null,
        },
      ],
      errorMessage: '',
      createdAt: '2026-11-29T16:05:00Z',
    });
  });

  it('reads a receipt still being processed, with no result yet', () => {
    const receipt = toReceipt({ ...READY_ROW, status: 'processing', result: null });
    expect(receipt.status).toBe('processing');
    expect(receipt.lines).toEqual([]);
  });

  it('keeps the reason of a failed receipt', () => {
    const receipt = toReceipt({
      ...READY_ROW,
      status: 'failed',
      result: null,
      error_message: 'Не вдалося прочитати чек.',
    });
    expect(receipt.errorMessage).toBe('Не вдалося прочитати чек.');
  });

  it('drops a broken line and maps an unknown unit to pieces', () => {
    const receipt = toReceipt({
      ...READY_ROW,
      result: {
        lines: [
          { name: 'Хліб', quantity: '1', unit: 'loaf', category: 'bakery', confidence: 0.9 },
          { name: 'Без кількості', unit: 'g', category: 'other', confidence: 0.9 },
          { name: 'Нуль', quantity: '0', unit: 'g', category: 'other', confidence: 0.9 },
        ],
      },
    });
    expect(receipt.lines).toEqual([
      {
        name: 'Хліб',
        quantity: 1,
        unit: 'pcs',
        category: 'bakery',
        confidence: 0.9,
        catalogProduct: null,
      },
    ]);
  });
});
