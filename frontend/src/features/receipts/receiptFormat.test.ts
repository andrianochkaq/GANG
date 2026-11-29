import { describe, expect, it } from 'vitest';

import type { ReceiptLine } from '../../api/receiptsTypes';
import {
  checkLine,
  checkReceiptFile,
  estimateExpiry,
  toDraftLines,
  toNewItems,
} from './receiptFormat';

const TODAY = new Date(2026, 10, 29);

const MILK: ReceiptLine = {
  name: 'Молоко 2,5%',
  quantity: 1.5,
  unit: 'l',
  category: 'dairy',
  confidence: 0.95,
  catalogProduct: 'product-1',
};
const CHEESE: ReceiptLine = {
  name: 'Сир Г.',
  quantity: 200,
  unit: 'g',
  category: 'other',
  confidence: 0.4,
  catalogProduct: null,
};

function file(name: string, type: string, size = 1000): File {
  const photo = new File(['x'], name, { type });
  Object.defineProperty(photo, 'size', { value: size });
  return photo;
}

describe('receiptFormat', () => {
  it('estimates a use-by date by category, none for «Інше»', () => {
    expect(estimateExpiry('dairy', TODAY)).toBe('2026-12-06');
    expect(estimateExpiry('meat-fish', TODAY)).toBe('2026-12-02');
    expect(estimateExpiry('other', TODAY)).toBe('');
  });

  it('turns lines into ticked drafts and marks the doubtful ones', () => {
    const [milk, cheese] = toDraftLines([MILK, CHEESE], TODAY);
    expect(milk).toMatchObject({
      isIncluded: true,
      name: 'Молоко 2,5%',
      quantity: '1,5',
      unit: 'l',
      expiresAt: '2026-12-06',
      catalogProduct: 'product-1',
      isDoubtful: false,
    });
    expect(cheese).toMatchObject({ isDoubtful: true, expiresAt: '' });
  });

  it('flags an empty name and a wrong amount', () => {
    const [milk] = toDraftLines([MILK], TODAY);
    expect(checkLine(milk)).toEqual({});
    expect(checkLine({ ...milk, name: '  ', quantity: '0' })).toEqual({
      name: 'required',
      quantity: 'invalid',
    });
  });

  it('sends only the ticked lines, exactly as edited', () => {
    const [milk, cheese] = toDraftLines([MILK, CHEESE], TODAY);
    const items = toNewItems([
      { ...milk, name: ' Молоко ', quantity: '2', expiresAt: '2026-12-01' },
      { ...cheese, isIncluded: false },
    ]);
    expect(items).toEqual([
      {
        name: 'Молоко',
        quantity: 2,
        unit: 'l',
        catalogProduct: 'product-1',
        category: 'dairy',
        expiresAt: '2026-12-01',
      },
    ]);
  });

  it('takes JPEG, PNG and HEIC photos up to 10 MB', () => {
    expect(checkReceiptFile(file('check.jpg', 'image/jpeg'))).toBeNull();
    expect(checkReceiptFile(file('check.png', 'image/png'))).toBeNull();
    expect(checkReceiptFile(file('IMG_1.HEIC', ''))).toBeNull();
    expect(checkReceiptFile(file('IMG_2.heic', 'image/heif'))).toBeNull();
    expect(checkReceiptFile(file('check.gif', 'image/gif'))).toBe('wrongType');
    expect(checkReceiptFile(file('check.pdf', 'application/pdf'))).toBe('wrongType');
    expect(checkReceiptFile(file('big.jpg', 'image/jpeg', 10 * 1024 * 1024 + 1))).toBe('tooLarge');
  });
});
