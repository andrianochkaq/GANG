import { describe, expect, it } from 'vitest';

import { toRecipeBody, toRecipeDetail } from './recipesHttp';

const BASE = {
  id: 'r1',
  title: 'Борщ',
  description: 'Класичний',
  servings: 4,
  cook_time_minutes: 90,
  photo_url: 'https://example.com/a.jpg',
  photo_is_ai_generated: true,
  photo_status: 'ready',
  photo_message: '',
  kcal_per_serving: '320.5',
  source: 'own',
  created_at: '2026-11-30T10:00:00Z',
  updated_at: '2026-11-30T10:00:00Z',
};

describe('toRecipeDetail', () => {
  it('reads a whole recipe: decimals as numbers, the photo mark, the steps as text', () => {
    const recipe = toRecipeDetail({
      ...BASE,
      ingredients: [
        { position: 1, name: 'Буряк', catalog_product: 'p1', quantity: '300.000', unit: 'g' },
        { position: 2, name: 'Сіль', catalog_product: null, quantity: null, unit: '' },
      ],
      steps: [
        { position: 1, text: 'Зваріть бульйон.' },
        { position: 2, text: 'Додайте буряк.' },
      ],
    });
    expect(recipe).toMatchObject({
      minutes: 90,
      isPhotoAiGenerated: true,
      photoStatus: 'ready',
      kcalPerServing: 320.5,
      steps: ['Зваріть бульйон.', 'Додайте буряк.'],
    });
    expect(recipe.ingredients).toEqual([
      { name: 'Буряк', catalogProduct: 'p1', quantity: 300, unit: 'g' },
      { name: 'Сіль', catalogProduct: null, quantity: null, unit: null },
    ]);
  });

  it('has no calories when the backend could not count them', () => {
    const recipe = toRecipeDetail({ ...BASE, kcal_per_serving: null, ingredients: [], steps: [] });
    expect(recipe.kcalPerServing).toBeNull();
  });
});

describe('toRecipeBody', () => {
  it('sends an amount with its unit, or neither', () => {
    const body = toRecipeBody({
      title: 'Борщ',
      description: '',
      servings: 4,
      minutes: null,
      photoUrl: '',
      ingredients: [
        { name: 'Буряк', catalogProduct: null, quantity: 300, unit: 'g' },
        { name: 'Сіль', catalogProduct: null, quantity: null, unit: null },
      ],
      steps: ['Зваріть.'],
    });
    expect(body).toMatchObject({
      cook_time_minutes: null,
      ingredients: [
        { name: 'Буряк', quantity: 300, unit: 'g' },
        { name: 'Сіль', quantity: null, unit: '' },
      ],
      steps: [{ text: 'Зваріть.' }],
    });
  });
});
