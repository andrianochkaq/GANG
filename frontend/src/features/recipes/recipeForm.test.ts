import { describe, expect, it } from 'vitest';

import type { RecipeDetail } from '../../api/recipesTypes';
import {
  emptyForm,
  formFromRecipe,
  newIngredientRow,
  newStepRow,
  toRecipeInput,
  validateForm,
} from './recipeForm';
import type { RecipeFormState } from './recipeForm';
import { moveRow } from './recipeReorder';

function filledForm(patch: Partial<RecipeFormState> = {}): RecipeFormState {
  return { ...emptyForm(), title: 'Борщ', servings: '4', minutes: '90', ...patch };
}

describe('validateForm', () => {
  it('accepts a recipe with only a title and servings', () => {
    expect(validateForm(filledForm()).hasAny).toBe(false);
  });

  it('asks for a title, servings in range and minutes in range', () => {
    const errors = validateForm(filledForm({ title: ' ', servings: '0', minutes: '2000' }));
    expect(errors).toMatchObject({ title: 'title', servings: 'servings', minutes: 'minutes' });
    expect(errors.hasAny).toBe(true);
  });

  it('asks for a name when a row has an amount, and for a number as the amount', () => {
    const noName = { ...newIngredientRow(), quantity: '100' };
    const badAmount = { ...newIngredientRow(), name: 'Сіль', quantity: 'багато' };
    const errors = validateForm(filledForm({ ingredients: [noName, badAmount] }));
    expect(errors.ingredients[noName.key]).toEqual({ name: 'ingredientName' });
    expect(errors.ingredients[badAmount.key]).toEqual({ quantity: 'quantity' });
  });

  it('accepts a photo only as a web address', () => {
    expect(validateForm(filledForm({ photoUrl: 'photo.jpg' })).photoUrl).toBe('photoUrl');
    expect(validateForm(filledForm({ photoUrl: 'https://example.com/a.jpg' })).hasAny).toBe(false);
  });
});

describe('toRecipeInput', () => {
  it('drops empty rows, reads a decimal comma and keeps the order', () => {
    const input = toRecipeInput(
      filledForm({
        ingredients: [
          { ...newIngredientRow(), name: ' Молоко ', quantity: '1,5', unit: 'l' },
          newIngredientRow(),
          { ...newIngredientRow(), name: 'Сіль', quantity: '', unit: 'g' },
        ],
        steps: [
          { ...newStepRow(), text: ' Зваріть. ' },
          newStepRow(),
          { ...newStepRow(), text: 'Подайте.' },
        ],
      }),
    );
    expect(input.ingredients).toEqual([
      { name: 'Молоко', catalogProduct: null, quantity: 1.5, unit: 'l' },
      { name: 'Сіль', catalogProduct: null, quantity: null, unit: null },
    ]);
    expect(input.steps).toEqual(['Зваріть.', 'Подайте.']);
    expect(input).toMatchObject({ title: 'Борщ', servings: 4, minutes: 90 });
  });

  it('sends no minutes when none were typed', () => {
    expect(toRecipeInput(filledForm({ minutes: '' })).minutes).toBeNull();
  });
});

describe('formFromRecipe', () => {
  it('turns a recipe back into what the editor shows', () => {
    const recipe: RecipeDetail = {
      id: 'r1',
      title: 'Омлет',
      description: 'Швидко',
      servings: 2,
      minutes: null,
      photoUrl: '',
      isPhotoAiGenerated: false,
      photoStatus: '',
      photoMessage: '',
      kcalPerServing: null,
      source: 'own',
      createdAt: '2026-11-30T10:00:00Z',
      ingredients: [{ name: 'Яйця', catalogProduct: null, quantity: 2.5, unit: 'pcs' }],
      steps: ['Збийте.'],
    };
    const form = formFromRecipe(recipe);
    expect(form).toMatchObject({ title: 'Омлет', servings: '2', minutes: '' });
    expect(form.ingredients[0]).toMatchObject({ name: 'Яйця', quantity: '2,5', unit: 'pcs' });
    expect(form.steps[0].text).toBe('Збийте.');
  });
});

describe('moveRow', () => {
  it('moves a row one place and stays put at the ends', () => {
    expect(moveRow(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moveRow(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b']);
    expect(moveRow(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c']);
    expect(moveRow(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c']);
  });
});
