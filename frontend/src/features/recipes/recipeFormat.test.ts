import { describe, expect, it } from 'vitest';

import '../../i18n';
import i18n from '../../i18n';
import type { RecipeSummary } from '../../api/recipesTypes';
import { getAvailability } from './recipeAvailability';
import { availabilityText, recipeMetaText } from './recipeFormat';
import { getDefaultMeal } from './RecipeLogMealSheet';

const RECIPE: RecipeSummary = {
  id: 'r1',
  title: 'Борщ',
  servings: 1,
  minutes: 15,
  photoUrl: '',
  isPhotoAiGenerated: false,
  photoStatus: '',
  photoMessage: '',
  kcalPerServing: 320.4,
  source: 'own',
  createdAt: '2026-11-30T10:00:00Z',
};

describe('recipeMetaText', () => {
  it('joins servings, time and calories with « · »', () => {
    expect(recipeMetaText(i18n.t, RECIPE)).toBe('1 порція · 15 хв · 320 ккал');
  });

  it('uses the Ukrainian plural of servings and leaves out what is not known', () => {
    const plain = { ...RECIPE, minutes: null, kcalPerServing: null };
    expect(recipeMetaText(i18n.t, { ...plain, servings: 2 })).toBe('2 порції');
    expect(recipeMetaText(i18n.t, { ...plain, servings: 5 })).toBe('5 порцій');
  });
});

describe('availabilityText', () => {
  it('says nothing until the fridge is known', () => {
    expect(availabilityText(i18n.t, undefined)).toBe('');
  });

  it('says everything is at home, or lists what is missing', () => {
    const none = getAvailability(
      [{ name: 'Буряк', catalogProduct: null, quantity: null, unit: null }],
      [],
    );
    expect(availabilityText(i18n.t, none)).toBe('Бракує: буряк');
    expect(availabilityText(i18n.t, [])).toBe('Усі продукти є вдома');
  });
});

describe('getDefaultMeal', () => {
  it('picks the meal that fits the hour', () => {
    expect(getDefaultMeal(new Date(2026, 11, 2, 8))).toBe('breakfast');
    expect(getDefaultMeal(new Date(2026, 11, 2, 13))).toBe('lunch');
    expect(getDefaultMeal(new Date(2026, 11, 2, 19))).toBe('dinner');
    expect(getDefaultMeal(new Date(2026, 11, 2, 22))).toBe('snack');
  });
});
