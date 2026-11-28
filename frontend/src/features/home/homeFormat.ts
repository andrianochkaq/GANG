import type { FridgeItem } from '../../api/fridgeItemsTypes';
import type { ShoppingList } from '../../api/shoppingListsTypes';
import { daysUntil } from '../fridge/productFormat';
import { USE_FIRST_SOON_DAYS } from '../fridge/useUseFirst';

export type GreetingPart = 'morning' | 'day' | 'evening' | 'night';

// Morning 5–11, day 12–17, evening 18–22, night otherwise (local time).
export function greetingPart(date = new Date()): GreetingPart {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 18) return 'day';
  if (hour >= 18 && hour < 23) return 'evening';
  return 'night';
}

// generate_nickname() of the backend: user_ and 12 hex characters, given
// to accounts made by phone, email or Telegram until the person changes it.
const GENERATED_NICKNAME = /^user_[0-9a-f]{12}$/;

// The name the home screen greets with: the name, else a nickname the
// person chose; a generated one is not a name.
export function displayName(profile: { name?: string; nickname?: string } | undefined): string {
  const name = profile?.name?.trim();
  if (name) return name;
  const nickname = profile?.nickname?.trim() ?? '';
  return GENERATED_NICKNAME.test(nickname) ? '' : nickname;
}

// Up to two letters for the avatar: first letters of the first two words.
export function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toLocaleUpperCase('uk'))
    .join('');
}

// The spoiling soon count on the fridge card: a date within three days, or past
// it. The same days as the red and orange badges.
export function countSpoilingSoon(items: readonly FridgeItem[], today = new Date()): number {
  return items.filter(
    (item) => item.expiresAt !== null && daysUntil(item.expiresAt, today) <= USE_FIRST_SOON_DAYS,
  ).length;
}

// Lists still in use: archived ones are done with.
export function activeLists(lists: readonly ShoppingList[]): ShoppingList[] {
  return lists.filter((list) => !list.isArchived);
}

export function itemsLeft(list: ShoppingList): number {
  return Math.max(list.itemCount - list.boughtCount, 0);
}
