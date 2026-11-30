// Calorie numbers as the design writes them (03-content-and-voice.md):
// decimal comma, a non-breaking space in thousands, units after a space.
import { FOOD_MEALS } from '../../api/caloriesTypes';
import type {
  FoodDay,
  FoodEntry,
  FoodMeal,
  FoodTotals,
  NewFoodEntry,
} from '../../api/caloriesTypes';

const NON_BREAKING_SPACE = '\u00A0';
const THOUSANDS_PATTERN = /\B(?=(\d{3})+(?!\d))/g;
const PERCENT = 100;
const MILLISECONDS_PER_DAY = 86_400_000;

// Under 90 % of a goal is «low»; over 110 % is «high» (the words are in uk.json).
const LOW_RATIO = 0.9;
const HIGH_RATIO = 1.1;

// Where the default meal changes during the day.
const BREAKFAST_UNTIL_HOUR = 11;
const LUNCH_UNTIL_HOUR = 16;
const DINNER_UNTIL_HOUR = 21;

export type NutrientStatus = 'none' | 'low' | 'ok' | 'high';

// 1850 → «1 850» (a non-breaking space).
export function formatWhole(value: number): string {
  return String(Math.round(value)).replace(THOUSANDS_PATTERN, NON_BREAKING_SPACE);
}

// 12.5 → «12,5»; 12 → «12»; one decimal at most.
export function formatDecimal(value: number): string {
  return String(Math.round(value * 10) / 10).replace('.', ',');
}

// «12,5», «12.5» and «12» all read as numbers; anything else is null.
export function parseAmount(text: string): number | null {
  const normalised = text.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(normalised)) {
    return null;
  }
  const value = Number(normalised);
  return value > 0 ? value : null;
}

// Pieces become grams with the weight of one piece from the catalog.
export function toGrams(amount: number, unit: 'g' | 'pcs', gramsPerPiece: number | null): number {
  return unit === 'pcs' && gramsPerPiece !== null ? amount * gramsPerPiece : amount;
}

export function getNutrientStatus(total: number, goal: number | null): NutrientStatus {
  if (goal === null || goal <= 0) {
    return 'none';
  }
  const ratio = total / goal;
  if (ratio < LOW_RATIO) {
    return 'low';
  }
  return ratio > HIGH_RATIO ? 'high' : 'ok';
}

// 0 to 100, whole numbers; no goal gives 0.
export function getProgressPercent(total: number, goal: number | null): number {
  if (goal === null || goal <= 0) {
    return 0;
  }
  return Math.min(PERCENT, Math.max(0, Math.round((total / goal) * PERCENT)));
}

export function sumTotals(entries: readonly FoodEntry[]): FoodTotals {
  return entries.reduce<FoodTotals>(
    (total, entry) => ({
      kcal: total.kcal + entry.kcal,
      proteinG: total.proteinG + entry.proteinG,
      fatG: total.fatG + entry.fatG,
      carbsG: total.carbsG + entry.carbsG,
    }),
    { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 },
  );
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

// «2026-06-15» in the browser's local time, the format the API takes.
export function toDateKey(moment: Date): string {
  return `${moment.getFullYear()}-${pad(moment.getMonth() + 1)}-${pad(moment.getDate())}`;
}

export function getTodayKey(): string {
  return toDateKey(new Date());
}

function parseDateKey(dateKey: string): Date {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function shiftDateKey(dateKey: string, days: number): string {
  const moment = parseDateKey(dateKey);
  moment.setDate(moment.getDate() + days);
  return toDateKey(moment);
}

// -1 for yesterday, 0 for today, 1 for tomorrow.
export function getDayOffset(dateKey: string): number {
  const today = parseDateKey(getTodayKey());
  return Math.round((parseDateKey(dateKey).getTime() - today.getTime()) / MILLISECONDS_PER_DAY);
}

// A day and the month name, in Ukrainian («15 June» in the local form).
export function formatDayMonth(dateKey: string): string {
  return new Intl.DateTimeFormat('uk', { day: 'numeric', month: 'long' }).format(
    parseDateKey(dateKey),
  );
}

// The meal a person most likely logs at this hour (0 to 23).
export function getDefaultMeal(hour: number): FoodMeal {
  if (hour < BREAKFAST_UNTIL_HOUR) {
    return 'breakfast';
  }
  if (hour < LUNCH_UNTIL_HOUR) {
    return 'lunch';
  }
  return hour < DINNER_UNTIL_HOUR ? 'dinner' : 'snack';
}

// The day with one entry taken out, totals worked out again; used before the
// backend answers, so the rings follow a removal at once.
export function removeEntryFromDay(day: FoodDay, entryId: string): FoodDay {
  const entries = day.entries.filter((entry) => entry.id !== entryId);
  const meals = Object.fromEntries(
    FOOD_MEALS.map((meal) => [meal, sumTotals(entries.filter((entry) => entry.meal === meal))]),
  ) as Record<FoodMeal, FoodTotals>;
  return { ...day, entries, totals: sumTotals(entries), meals };
}

// The request that puts a removed entry back (undo); null when the entry
// does not carry what the API needs.
export function toNewFoodEntry(entry: FoodEntry): NewFoodEntry | null {
  const base = { day: entry.day, meal: entry.meal };
  if (entry.recipe !== null && entry.servings !== null) {
    return { ...base, kind: 'recipe', recipe: entry.recipe, servings: entry.servings };
  }
  if (entry.amountG === null) {
    return null;
  }
  if (entry.catalogProduct !== null) {
    return {
      ...base,
      kind: 'catalog',
      catalogProduct: entry.catalogProduct,
      amountG: entry.amountG,
    };
  }
  return {
    ...base,
    kind: 'custom',
    name: entry.name,
    amountG: entry.amountG,
    kcalPer100g: entry.kcalPer100g ?? 0,
    proteinPer100g: entry.proteinPer100g ?? 0,
    fatPer100g: entry.fatPer100g ?? 0,
    carbsPer100g: entry.carbsPer100g ?? 0,
  };
}
