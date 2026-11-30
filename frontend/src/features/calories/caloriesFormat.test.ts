import { describe, expect, it } from 'vitest';

import type { FoodDay, FoodEntry } from '../../api/caloriesTypes';
import {
  formatDecimal,
  formatWhole,
  getDefaultMeal,
  getNutrientStatus,
  getProgressPercent,
  parseAmount,
  removeEntryFromDay,
  shiftDateKey,
  toDateKey,
  toGrams,
  toNewFoodEntry,
} from './caloriesFormat';

function makeEntry(overrides: Partial<FoodEntry> = {}): FoodEntry {
  return {
    id: 'a',
    day: '2026-06-15',
    meal: 'breakfast',
    name: 'Молоко',
    amountG: 250,
    servings: null,
    kcal: 150,
    proteinG: 8,
    fatG: 6,
    carbsG: 12,
    isApproximate: false,
    catalogProduct: 'milk-id',
    recipe: null,
    kcalPer100g: 60,
    proteinPer100g: 3,
    fatPer100g: 2.5,
    carbsPer100g: 5,
    ...overrides,
  };
}

describe('number formats', () => {
  it('writes whole numbers with a non-breaking space in thousands', () => {
    expect(formatWhole(1850.4)).toBe('1\u00A0850');
    expect(formatWhole(95)).toBe('95');
  });

  it('writes a decimal comma and one decimal at most', () => {
    expect(formatDecimal(12.5)).toBe('12,5');
    expect(formatDecimal(12)).toBe('12');
    expect(formatDecimal(12.34)).toBe('12,3');
  });

  it('reads comma and dot decimals and refuses the rest', () => {
    expect(parseAmount('12,5')).toBe(12.5);
    expect(parseAmount(' 12.5 ')).toBe(12.5);
    expect(parseAmount('250')).toBe(250);
    expect(parseAmount('0')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('')).toBeNull();
  });

  it('turns pieces into grams with the weight of a piece', () => {
    expect(toGrams(2, 'pcs', 60)).toBe(120);
    expect(toGrams(2, 'pcs', null)).toBe(2);
    expect(toGrams(250, 'g', 60)).toBe(250);
  });
});

describe('nutrient status', () => {
  it('says low, ok or high against the goal and none without one', () => {
    expect(getNutrientStatus(50, 100)).toBe('low');
    expect(getNutrientStatus(95, 100)).toBe('ok');
    expect(getNutrientStatus(100, 100)).toBe('ok');
    expect(getNutrientStatus(120, 100)).toBe('high');
    expect(getNutrientStatus(50, null)).toBe('none');
    expect(getNutrientStatus(50, 0)).toBe('none');
  });

  it('keeps the progress between 0 and 100', () => {
    expect(getProgressPercent(50, 200)).toBe(25);
    expect(getProgressPercent(300, 200)).toBe(100);
    expect(getProgressPercent(50, null)).toBe(0);
  });
});

describe('dates', () => {
  it('writes the local day as YYYY-MM-DD', () => {
    expect(toDateKey(new Date(2026, 5, 5))).toBe('2026-06-05');
  });

  it('moves a day across a month edge', () => {
    expect(shiftDateKey('2026-06-01', -1)).toBe('2026-05-31');
    expect(shiftDateKey('2026-05-31', 1)).toBe('2026-06-01');
  });
});

describe('default meal', () => {
  it('follows the hour of the day', () => {
    expect(getDefaultMeal(8)).toBe('breakfast');
    expect(getDefaultMeal(13)).toBe('lunch');
    expect(getDefaultMeal(19)).toBe('dinner');
    expect(getDefaultMeal(23)).toBe('snack');
  });
});

describe('removeEntryFromDay', () => {
  it('takes the entry out and works the totals out again', () => {
    const kept = makeEntry({
      id: 'b',
      meal: 'lunch',
      kcal: 300,
      proteinG: 20,
      fatG: 10,
      carbsG: 30,
    });
    const gone = makeEntry();
    const zero = { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 };
    const day: FoodDay = {
      date: '2026-06-15',
      entries: [gone, kept],
      totals: { kcal: 450, proteinG: 28, fatG: 16, carbsG: 42 },
      goals: { kcal: 2000, proteinG: null, fatG: null, carbsG: null },
      meals: {
        breakfast: { kcal: 150, proteinG: 8, fatG: 6, carbsG: 12 },
        lunch: { kcal: 300, proteinG: 20, fatG: 10, carbsG: 30 },
        dinner: zero,
        snack: zero,
      },
    };

    const next = removeEntryFromDay(day, 'a');

    expect(next.entries).toEqual([kept]);
    expect(next.totals).toEqual({ kcal: 300, proteinG: 20, fatG: 10, carbsG: 30 });
    expect(next.meals.breakfast).toEqual(zero);
    expect(next.meals.lunch.kcal).toBe(300);
    expect(next.goals.kcal).toBe(2000);
  });
});

describe('toNewFoodEntry (undo)', () => {
  it('puts a catalog entry back by product and grams', () => {
    expect(toNewFoodEntry(makeEntry())).toEqual({
      kind: 'catalog',
      day: '2026-06-15',
      meal: 'breakfast',
      catalogProduct: 'milk-id',
      amountG: 250,
    });
  });

  it('puts a recipe back by servings', () => {
    const entry = makeEntry({ catalogProduct: null, recipe: 'r1', servings: 2, amountG: null });
    expect(toNewFoodEntry(entry)).toMatchObject({ kind: 'recipe', recipe: 'r1', servings: 2 });
  });

  it('puts a custom food back with its values per 100 g', () => {
    const entry = makeEntry({ catalogProduct: null, name: 'Хліб домашній', kcalPer100g: 240 });
    expect(toNewFoodEntry(entry)).toMatchObject({
      kind: 'custom',
      name: 'Хліб домашній',
      kcalPer100g: 240,
    });
  });

  it('gives nothing when there is no amount to put back', () => {
    expect(toNewFoodEntry(makeEntry({ amountG: null }))).toBeNull();
  });
});
