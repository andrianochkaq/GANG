import type { TFunction } from 'i18next';

import type { FridgeItem, ProductUnit } from '../../api/fridgeItemsTypes';

// Backend categories (products/fixtures/catalog_uk.json) in their sort order,
// each with one of the six category colours of the design system.
export const CATEGORIES = [
  { slug: 'dairy', palette: 'dairy' },
  { slug: 'meat-fish', palette: 'meat' },
  { slug: 'vegetables', palette: 'veg' },
  { slug: 'fruits', palette: 'fruit' },
  { slug: 'grains-pasta', palette: 'meat' },
  { slug: 'bakery', palette: 'meat' },
  { slug: 'drinks', palette: 'dairy' },
  { slug: 'sauces-spices', palette: 'fruit' },
  { slug: 'frozen', palette: 'dairy' },
  { slug: 'sweets', palette: 'sweet' },
  { slug: 'other', palette: 'other' },
] as const;

export type CategoryPalette = (typeof CATEGORIES)[number]['palette'];

export function categoryOrder(slug: string): number {
  const index = CATEGORIES.findIndex((category) => category.slug === slug);
  return index === -1 ? CATEGORIES.length : index;
}

export function categoryPalette(slug: string): CategoryPalette {
  return CATEGORIES.find((category) => category.slug === slug)?.palette ?? 'other';
}

export function categoryName(t: TFunction, slug: string): string {
  return t(`fridge.categories.${slug}`, { defaultValue: t('fridge.categories.other') });
}

// One tap on − / +: a sensible portion of the unit.
export function stepFor(unit: ProductUnit): number {
  switch (unit) {
    case 'g':
    case 'ml':
      return 50;
    case 'kg':
    case 'l':
      return 0.1;
    default:
      return 1;
  }
}

export function formatQuantity(quantity: number): string {
  return new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 3 }).format(quantity);
}

export function quantityText(t: TFunction, item: Pick<FridgeItem, 'quantity' | 'unit'>): string {
  return `${formatQuantity(item.quantity)} ${t(`fridge.units.${item.unit}`)}`;
}

// Local calendar days from today to an ISO date (YYYY-MM-DD).
export function daysUntil(isoDate: string, today = new Date()): number {
  const [year, month, day] = isoDate.split('-').map(Number);
  const target = Date.UTC(year, month - 1, day);
  const start = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((target - start) / 86_400_000);
}

export function toIsoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function addDays(days: number, today = new Date()): string {
  const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + days);
  return toIsoDate(date);
}

export type ExpiryLevel = 'urgent' | 'soon' | 'ok';

// Red when 1 day or less is left (or it is past), orange up to 3 days.
export function expiryOf(
  t: TFunction,
  expiresAt: string | null,
  today = new Date(),
): { level: ExpiryLevel; label: string; days: number } | null {
  if (!expiresAt) {
    return null;
  }
  const days = daysUntil(expiresAt, today);
  const level: ExpiryLevel = days <= 1 ? 'urgent' : days <= 3 ? 'soon' : 'ok';
  const label =
    days < 0
      ? t('fridge.expiry.expired')
      : days === 0
        ? t('fridge.expiry.today')
        : days === 1
          ? t('fridge.expiry.tomorrow')
          : t('fridge.expiry.days', { count: days });
  return { level, label, days };
}

// Items that spoil first come first; items without a date go last.
export function byExpiry(first: FridgeItem, second: FridgeItem): number {
  if (first.expiresAt === second.expiresAt) {
    return first.name.localeCompare(second.name, 'uk');
  }
  if (!first.expiresAt) return 1;
  if (!second.expiresAt) return -1;
  return first.expiresAt < second.expiresAt ? -1 : 1;
}
