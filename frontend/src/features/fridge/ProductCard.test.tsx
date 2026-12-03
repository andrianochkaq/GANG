import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import '../../i18n';
import type { FridgeItem } from '../../api/fridgeItemsTypes';
import ProductCard from './ProductCard';
import * as productFormat from './productFormat';

vi.mock('./productFormat', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./productFormat')>();
  return { ...actual, quantityText: vi.fn(actual.quantityText) };
});

const ITEM_COUNT = 200;

function makeItems(): FridgeItem[] {
  return Array.from({ length: ITEM_COUNT }, (_, index) => ({
    id: `item-${index}`,
    name: `Продукт ${index}`,
    catalogProduct: null,
    category: 'dairy',
    quantity: 1,
    unit: 'pcs',
    expiresAt: null,
    openedAt: null,
    addedBy: null,
    addedByName: '',
    lastChangedBy: null,
    lastChangedByName: '',
    lastChangedAt: null,
    createdAt: '2026-11-30T10:00:00Z',
  }));
}

const NOOP = () => undefined;

type FridgeListProps = { items: FridgeItem[] };

function FridgeList({ items }: FridgeListProps) {
  return (
    <MemoryRouter>
      <ul>
        {items.map((item) => (
          <ProductCard
            key={item.id}
            item={item}
            onDecrease={NOOP}
            onIncrease={NOOP}
            onDelete={NOOP}
          />
        ))}
      </ul>
    </MemoryRouter>
  );
}

describe('ProductCard on a big fridge', () => {
  it('draws only the card that changed, not all 200', () => {
    const items = makeItems();
    const quantityText = vi.mocked(productFormat.quantityText);
    const { rerender } = render(<FridgeList items={items} />);
    expect(quantityText).toHaveBeenCalledTimes(ITEM_COUNT);

    quantityText.mockClear();
    const changed = items.map((item, index) => (index === 7 ? { ...item, quantity: 2 } : item));
    rerender(<FridgeList items={changed} />);

    expect(quantityText).toHaveBeenCalledTimes(1);
  });
});
