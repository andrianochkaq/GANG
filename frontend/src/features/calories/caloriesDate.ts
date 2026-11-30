import type { FoodMeal } from '../../api/foodTypes';

const MONTH_INDEX_OFFSET = 1;
const BREAKFAST_UNTIL_HOUR = 11;
const LUNCH_UNTIL_HOUR = 16;
const DINNER_UNTIL_HOUR = 21;

function padTwo(value: number): string {
  return String(value).padStart(2, '0');
}

// «2026-11-30» in the browser's local time: the day the person is living.
export function toDateKey(moment: Date): string {
  const month = padTwo(moment.getMonth() + MONTH_INDEX_OFFSET);
  return `${moment.getFullYear()}-${month}-${padTwo(moment.getDate())}`;
}

export function parseDateKey(dateKey: string): Date {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(year, month - MONTH_INDEX_OFFSET, day);
}

export function shiftDateKey(dateKey: string, days: number): string {
  const moment = parseDateKey(dateKey);
  moment.setDate(moment.getDate() + days);
  return toDateKey(moment);
}

export type DayRelation = 'today' | 'yesterday' | 'other';

export function getDayRelation(dateKey: string, todayKey: string): DayRelation {
  if (dateKey === todayKey) {
    return 'today';
  }
  return dateKey === shiftDateKey(todayKey, -1) ? 'yesterday' : 'other';
}

// The day and the month name in Ukrainian, for the days that are not today or yesterday.
export function formatDayLabel(dateKey: string): string {
  return new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long' }).format(
    parseDateKey(dateKey),
  );
}

// The meal that is most likely being logged now.
export function getDefaultMeal(moment: Date): FoodMeal {
  const hour = moment.getHours();
  if (hour < BREAKFAST_UNTIL_HOUR) {
    return 'breakfast';
  }
  if (hour < LUNCH_UNTIL_HOUR) {
    return 'lunch';
  }
  return hour < DINNER_UNTIL_HOUR ? 'dinner' : 'snack';
}
