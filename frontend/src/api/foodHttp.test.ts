import { describe, expect, it } from 'vitest';

import { foodEntryPath, toFoodDay, toFoodEntryBody, toFoodSummary } from './foodHttp';

const ENTRY = {
  id: 'entry-1',
  day: '2026-11-30',
  meal: 'lunch',
  name: 'Борщ',
  amount_g: '300.0',
  kcal: '150.0',
  protein_g: '6.0',
  fat_g: 6,
  carbs_g: '18.5',
  is_approximate: false,
};

const TOTALS = { kcal: '150.0', protein_g: '6.0', fat_g: '6.0', carbs_g: '18.5' };

describe('toFoodDay', () => {
  it('turns the decimals that arrive as strings into numbers', () => {
    const day = toFoodDay({ date: '2026-11-30', entries: [ENTRY] });

    expect(day.entries[0]).toEqual({
      id: 'entry-1',
      day: '2026-11-30',
      meal: 'lunch',
      name: 'Борщ',
      amountG: 300,
      kcal: 150,
      proteinG: 6,
      fatG: 6,
      carbsG: 18.5,
      isApproximate: false,
    });
  });

  it('refuses an unknown meal', () => {
    expect(() =>
      toFoodDay({ date: '2026-11-30', entries: [{ ...ENTRY, meal: 'brunch' }] }),
    ).toThrow();
  });
});

describe('toFoodSummary', () => {
  it('reads the totals, the goals, the remainder and every meal', () => {
    const summary = toFoodSummary({
      date: '2026-11-30',
      totals: TOTALS,
      goals: { kcal: 1800, protein_g: 110, fat_g: null, carbs_g: 200 },
      remaining: { kcal: '1650.0', protein_g: '104.0', fat_g: null, carbs_g: '181.5' },
      meals: [{ meal: 'breakfast', totals: TOTALS }],
    });

    expect(summary.totals).toEqual({ kcal: 150, proteinG: 6, fatG: 6, carbsG: 18.5 });
    expect(summary.goals).toEqual({ kcal: 1800, proteinG: 110, fatG: null, carbsG: 200 });
    expect(summary.remaining.kcal).toBe(1650);
    expect(summary.remaining.fatG).toBeNull();
    expect(summary.meals).toHaveLength(1);
    expect(summary.meals[0].meal).toBe('breakfast');
  });
});

describe('toFoodEntryBody', () => {
  it('sends a catalog product by its id', () => {
    expect(
      toFoodEntryBody({ day: '2026-11-30', meal: 'lunch', amountG: 150, catalogProduct: 'p-1' }),
    ).toEqual({
      day: '2026-11-30',
      meal: 'lunch',
      amount_g: 150,
      catalog_product: 'p-1',
    });
  });

  it('sends a custom name with its calories per 100 g', () => {
    expect(
      toFoodEntryBody({
        day: '2026-11-30',
        meal: 'snack',
        amountG: 100,
        name: 'Яблуко',
        kcalPer100g: 52,
      }),
    ).toEqual({
      day: '2026-11-30',
      meal: 'snack',
      amount_g: 100,
      name: 'Яблуко',
      kcal_per_100g: 52,
    });
  });

  it('keeps one decimal place, as the backend does', () => {
    const body = toFoodEntryBody({
      day: '2026-11-30',
      meal: 'dinner',
      amountG: 33.333,
      name: 'Суп',
      kcalPer100g: 41.26,
    });

    expect(body.amount_g).toBe(33.3);
    expect(body.kcal_per_100g).toBe(41.3);
  });
});

describe('foodEntryPath', () => {
  it('points at one entry', () => {
    expect(foodEntryPath('a b')).toBe('/api/food-logs/a%20b/');
  });
});
