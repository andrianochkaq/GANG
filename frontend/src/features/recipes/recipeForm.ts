import type { ProductUnit } from '../../api/fridgeItemsTypes';
import type { RecipeDetail, RecipeInput } from '../../api/recipesTypes';
import {
  RECIPE_MAX_INGREDIENTS,
  RECIPE_MAX_MINUTES,
  RECIPE_MAX_SERVINGS,
  RECIPE_MAX_STEPS,
  RECIPE_TITLE_MAX_LENGTH,
} from '../../api/recipesTypes';
import { parseQuantity, quantityInputText } from '../fridge/quantityInput';

// The editor keeps what the person typed as text and turns it into numbers
// only on save, so half-typed amounts are not lost.
export type IngredientRowState = {
  key: string;
  name: string;
  catalogProduct: string | null;
  quantity: string;
  unit: ProductUnit;
};

export type StepRowState = { key: string; text: string };

export type RecipeFormState = {
  title: string;
  description: string;
  servings: string;
  minutes: string;
  photoUrl: string;
  ingredients: IngredientRowState[];
  steps: StepRowState[];
};

// An error is a key of recipes.editor.error.* in uk.json.
export type RecipeFormErrors = {
  title?: string;
  servings?: string;
  minutes?: string;
  photoUrl?: string;
  // By row key.
  ingredients: Record<string, { name?: string; quantity?: string }>;
  steps: Record<string, string>;
  hasAny: boolean;
};

let nextRowKey = 1;

export function newRowKey(): string {
  return `row-${nextRowKey++}`;
}

export function newIngredientRow(): IngredientRowState {
  return { key: newRowKey(), name: '', catalogProduct: null, quantity: '', unit: 'g' };
}

export function newStepRow(): StepRowState {
  return { key: newRowKey(), text: '' };
}

export function emptyForm(): RecipeFormState {
  return {
    title: '',
    description: '',
    servings: '1',
    minutes: '',
    photoUrl: '',
    ingredients: [newIngredientRow()],
    steps: [newStepRow()],
  };
}

export function formFromRecipe(recipe: RecipeDetail): RecipeFormState {
  return {
    title: recipe.title,
    description: recipe.description,
    servings: String(recipe.servings),
    minutes: recipe.minutes === null ? '' : String(recipe.minutes),
    photoUrl: recipe.photoUrl,
    ingredients: recipe.ingredients.map((ingredient) => ({
      key: newRowKey(),
      name: ingredient.name,
      catalogProduct: ingredient.catalogProduct,
      quantity: ingredient.quantity === null ? '' : quantityInputText(ingredient.quantity),
      unit: ingredient.unit ?? 'g',
    })),
    steps: recipe.steps.map((text) => ({ key: newRowKey(), text })),
  };
}

function parseWholeNumber(text: string, max: number): number | null {
  if (!/^\d+$/.test(text.trim())) return null;
  const value = Number(text.trim());
  return value >= 1 && value <= max ? value : null;
}

function isWebAddress(text: string): boolean {
  try {
    const url = new URL(text);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

// Rows left empty are dropped on save, so only half-filled rows are errors:
// an amount without a name.
export function validateForm(form: RecipeFormState): RecipeFormErrors {
  const errors: RecipeFormErrors = { ingredients: {}, steps: {}, hasAny: false };
  const title = form.title.trim();
  if (!title) errors.title = 'title';
  else if (title.length > RECIPE_TITLE_MAX_LENGTH) errors.title = 'titleLong';
  if (parseWholeNumber(form.servings, RECIPE_MAX_SERVINGS) === null) errors.servings = 'servings';
  if (form.minutes.trim() && parseWholeNumber(form.minutes, RECIPE_MAX_MINUTES) === null) {
    errors.minutes = 'minutes';
  }
  if (form.photoUrl.trim() && !isWebAddress(form.photoUrl.trim())) errors.photoUrl = 'photoUrl';
  for (const row of form.ingredients) {
    const hasName = row.name.trim().length > 0;
    const hasQuantity = row.quantity.trim().length > 0;
    if (hasQuantity && !hasName) errors.ingredients[row.key] = { name: 'ingredientName' };
    else if (hasName && hasQuantity && parseQuantity(row.quantity) === null) {
      errors.ingredients[row.key] = { quantity: 'quantity' };
    }
  }
  const ingredientCount = form.ingredients.filter((row) => row.name.trim()).length;
  const stepCount = form.steps.filter((row) => row.text.trim()).length;
  const isTooLong = ingredientCount > RECIPE_MAX_INGREDIENTS || stepCount > RECIPE_MAX_STEPS;
  errors.hasAny =
    Boolean(errors.title || errors.servings || errors.minutes || errors.photoUrl) ||
    Object.keys(errors.ingredients).length > 0 ||
    isTooLong;
  return errors;
}

// The form must pass validateForm first.
export function toRecipeInput(form: RecipeFormState): RecipeInput {
  return {
    title: form.title.trim(),
    description: form.description.trim(),
    servings: parseWholeNumber(form.servings, RECIPE_MAX_SERVINGS) ?? 1,
    minutes: form.minutes.trim() ? parseWholeNumber(form.minutes, RECIPE_MAX_MINUTES) : null,
    photoUrl: form.photoUrl.trim(),
    ingredients: form.ingredients
      .filter((row) => row.name.trim())
      .map((row) => {
        const quantity = row.quantity.trim() ? parseQuantity(row.quantity) : null;
        return {
          name: row.name.trim(),
          catalogProduct: row.catalogProduct,
          quantity,
          unit: quantity === null ? null : row.unit,
        };
      }),
    steps: form.steps.map((row) => row.text.trim()).filter(Boolean),
  };
}
