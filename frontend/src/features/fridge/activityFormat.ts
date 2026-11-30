import type { TFunction } from 'i18next';

import type { FridgeActivity, FridgeItem } from '../../api/fridgeItemsTypes';
import { formatQuantity } from './productFormat';

// A change this long after the item came in counts as a change of its own;
// adding writes the first history row at almost the same moment.
const SAME_CHANGE_MS = 60_000;

// Who did it, as the texts name them: «you» for the signed-in user, the
// member's name, or «a former member» once that account is gone.
export function whoText(
  t: TFunction,
  userId: string | null,
  name: string,
  meId: string | undefined,
): string {
  if (meId && userId === meId) return t('fridge.who.you');
  return name || t('fridge.who.gone');
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

// «today at 14:20», «yesterday at 09:05», else the day: «3 October».
export function whenText(t: TFunction, iso: string, language: string, now = new Date()): string {
  const date = new Date(iso);
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  const time = new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit' }).format(
    date,
  );
  if (days === 0) return t('fridge.when.today', { time });
  if (days === 1) return t('fridge.when.yesterday', { time });
  return new Intl.DateTimeFormat(language, { day: 'numeric', month: 'long' }).format(date);
}

// True when someone changed the quantity after the item was added.
export function isChangedAfterAdding(
  item: Pick<FridgeItem, 'createdAt' | 'lastChangedAt'>,
): boolean {
  if (!item.lastChangedAt) return false;
  return Date.parse(item.lastChangedAt) - Date.parse(item.createdAt) > SAME_CHANGE_MS;
}

// What a change did: «added 400 g», «+1 pcs», «−100 g», «removed»;
// with the reason when it came from elsewhere: «−100 g · recipe».
export function actionText(
  t: TFunction,
  entry: Pick<FridgeActivity, 'kind' | 'delta' | 'unit' | 'reason'>,
): string {
  const amount = `${formatQuantity(Math.abs(entry.delta))} ${t(`fridge.units.${entry.unit}`)}`;
  const action = t(`fridge.activity.kinds.${entry.kind}`, { amount });
  return entry.reason === 'manual'
    ? action
    : t('fridge.activity.withReason', {
        action,
        reason: t(`fridge.activity.reasons.${entry.reason}`),
      });
}
