import { describe, expect, it } from 'vitest';

import {
  foodEntryPath,
  toCaloriesSettings,
  toFoodDay,
  toFoodEntry,
  toNewFoodEntryBody,
} from './caloriesHttp';

const ENTRY = {
  id: 'e1',
  day: '2026-06-15',
  meal: 'lunch',
  catalog_product: 'p1',
  recipe: null,
  servings: null,
  is_approximate: false,
  name: 'Молоко',
  amount_g: '250.0',
  kcal: '150.0',
  protein_g: '8.0',
  fat_g: '6.0',
  carbs_g: '12.0',
  kcal_per_100g: '60.0',
  protein_per_100g: '3.0',
  fat_per_100g: '2.5',
  carbs_per_100g: '5.0',
  created_at: '2026-06-15T10:00:00Z',
};

describe('calories API mapping', () => {
  it('reads an entry with decimals sent as strings', () => {
    expect(toFoodEntry(ENTRY)).toMatchObject({
      id: 'e1',
      meal: 'lunch',
      amountG: 250,
      kcal: 150,
      proteinG: 8,
      catalogProduct: 'p1',
      servings: null,
    });
  });

  it('joins the list and the summary into one day with every meal', () => {
    const totals = { kcal: '150.0', protein_g: '8.0', fat_g: '6.0', carbs_g: '12.0' };
    const day = toFoodDay(
      { date: '2026-06-15', entries: [ENTRY] },
      {
        date: '2026-06-15',
        totals,
        goals: { kcal: 2000, protein_g: null, fat_g: 70, carbs_g: 250 },
        remaining: { kcal: '1850.0', protein_g: null, fat_g: '64.0', carbs_g: '238.0' },
        meals: [{ meal: 'lunch', totals }],
      },
    );

    expect(day.entries).toHaveLength(1);
    expect(day.totals.kcal).toBe(150);
    expect(day.goals).toEqual({ kcal: 2000, proteinG: null, fatG: 70, carbsG: 250 });
    expect(day.meals.lunch.kcal).toBe(150);
    expect(day.meals.breakfast).toEqual({ kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 });
  });

  it('reads the tracker switch from the profile', () => {
    expect(toCaloriesSettings({ is_calories_enabled: false })).toEqual({ isEnabled: false });
  });

  it('writes a catalog product with grams only', () => {
    const body = toNewFoodEntryBody({
      kind: 'catalog',
      day: '2026-06-15',
      meal: 'lunch',
      catalogProduct: 'p1',
      amountG: 120,
    });
    expect(body).toEqual({
      day: '2026-06-15',
      meal: 'lunch',
      catalog_product: 'p1',
      amount_g: 120,
    });
  });

  it('writes a recipe with servings and no grams', () => {
    const body = toNewFoodEntryBody({
      kind: 'recipe',
      day: '2026-06-15',
      meal: 'dinner',
      recipe: 'r1',
      servings: 1.5,
    });
    expect(body).toEqual({ day: '2026-06-15', meal: 'dinner', recipe: 'r1', servings: 1.5 });
  });

  it('writes a custom food with its values per 100 g', () => {
    const body = toNewFoodEntryBody({
      kind: 'custom',
      day: '2026-06-15',
      meal: 'snack',
      name: 'Хліб',
      amountG: 50,
      kcalPer100g: 240,
      proteinPer100g: 8,
      fatPer100g: 2,
      carbsPer100g: 48,
    });
    expect(body).toMatchObject({ name: 'Хліб', amount_g: 50, kcal_per_100g: 240 });
  });

  it('builds the path of one entry', () => {
    expect(foodEntryPath('a b')).toBe('/api/food-logs/a%20b/');
  });
});
