import type {
  CalorieGoalMode,
  CalorieSettings,
  CalorieSettingsPatch,
} from '../../api/calorieSettingsTypes';
import type {
  ActivityLevel,
  BodySex,
  GoalInputs,
  NutritionGoals,
  WeightGoal,
} from './calorieGoals';
import { calculateAge, calculateNutritionGoals } from './calorieGoals';
import { parseDecimal } from './caloriesFormat';

// What the person typed, as text, so half-typed numbers do not jump around.
// The manual goals and the measurements are kept apart: changing the weight
// never moves a manual goal, and typing a manual goal never moves the weight.
export type CalorieSettingsFormState = {
  mode: CalorieGoalMode;
  manualKcal: string;
  manualProtein: string;
  manualFat: string;
  manualCarbs: string;
  weight: string;
  height: string;
  birthYear: string;
  activityLevel: ActivityLevel | null;
  goal: WeightGoal;
};

export const KCAL_RANGE = { min: 500, max: 10_000 } as const;
export const MACRO_RANGE = { min: 0, max: 1_000 } as const;
export const WEIGHT_RANGE = { min: 20, max: 500 } as const;
export const HEIGHT_RANGE = { min: 50, max: 260 } as const;
export const MIN_BIRTH_YEAR = 1900;

const WHOLE_NUMBER_PATTERN = /^\d+$/;

function toText(value: number | null): string {
  return value === null ? '' : String(value).replace('.', ',');
}

export function createFormState(settings: CalorieSettings): CalorieSettingsFormState {
  return {
    mode: settings.mode,
    manualKcal: toText(settings.kcalGoal),
    manualProtein: toText(settings.proteinGoalG),
    manualFat: toText(settings.fatGoalG),
    manualCarbs: toText(settings.carbsGoalG),
    weight: toText(settings.weightKg),
    height: toText(settings.heightCm),
    birthYear: toText(settings.birthYear),
    activityLevel: settings.activityLevel,
    goal: settings.goal,
  };
}

// A whole number inside the range, or null.
export function parseWholeNumber(
  text: string,
  range: { min: number; max: number },
): number | null {
  const trimmed = text.trim();
  if (!WHOLE_NUMBER_PATTERN.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed);
  return value >= range.min && value <= range.max ? value : null;
}

// A weight in kg with at most one decimal place, inside the range, or null.
export function parseWeight(text: string): number | null {
  const value = parseDecimal(text);
  if (value === null || value < WEIGHT_RANGE.min || value > WEIGHT_RANGE.max) {
    return null;
  }
  return Math.round(value * 10) / 10 === value ? value : null;
}

export function parseBirthYear(text: string, currentYear: number): number | null {
  return parseWholeNumber(text, { min: MIN_BIRTH_YEAR, max: currentYear - 1 });
}

export type ManualGoals = {
  kcalGoal: number;
  proteinGoalG: number;
  fatGoalG: number;
  carbsGoalG: number;
};

// The four typed goals, or null while any of them is empty or out of range.
export function getManualGoals(state: CalorieSettingsFormState): ManualGoals | null {
  const kcalGoal = parseWholeNumber(state.manualKcal, KCAL_RANGE);
  const proteinGoalG = parseWholeNumber(state.manualProtein, MACRO_RANGE);
  const fatGoalG = parseWholeNumber(state.manualFat, MACRO_RANGE);
  const carbsGoalG = parseWholeNumber(state.manualCarbs, MACRO_RANGE);
  if (kcalGoal === null || proteinGoalG === null || fatGoalG === null || carbsGoalG === null) {
    return null;
  }
  return { kcalGoal, proteinGoalG, fatGoalG, carbsGoalG };
}

// Everything the formula needs, or null while something is missing or invalid.
export function getGoalInputs(
  state: CalorieSettingsFormState,
  sex: BodySex | null,
  currentYear: number,
): GoalInputs | null {
  const weightKg = parseWeight(state.weight);
  const heightCm = parseWholeNumber(state.height, HEIGHT_RANGE);
  const birthYear = parseBirthYear(state.birthYear, currentYear);
  if (
    sex === null ||
    weightKg === null ||
    heightCm === null ||
    birthYear === null ||
    state.activityLevel === null
  ) {
    return null;
  }
  return {
    weightKg,
    heightCm,
    ageYears: calculateAge(birthYear, currentYear),
    sex,
    activityLevel: state.activityLevel,
    goal: state.goal,
  };
}

// The goals shown before saving in automatic mode; null while the inputs are not complete.
export function getPreviewGoals(
  state: CalorieSettingsFormState,
  sex: BodySex | null,
  currentYear: number,
): NutritionGoals | null {
  const inputs = getGoalInputs(state, sex, currentYear);
  return inputs ? calculateNutritionGoals(inputs) : null;
}

// What to save for the chosen mode: the typed goals for manual, the
// measurements for automatic (the backend works the goals out). Null while
// the form is not complete.
export function buildPatch(
  state: CalorieSettingsFormState,
  sex: BodySex | null,
  currentYear: number,
): CalorieSettingsPatch | null {
  if (state.mode === 'manual') {
    const goals = getManualGoals(state);
    return goals ? { mode: 'manual', ...goals } : null;
  }
  const inputs = getGoalInputs(state, sex, currentYear);
  if (inputs === null) {
    return null;
  }
  return {
    mode: 'automatic',
    weightKg: inputs.weightKg,
    heightCm: inputs.heightCm,
    birthYear: parseBirthYear(state.birthYear, currentYear) ?? undefined,
    activityLevel: inputs.activityLevel,
    goal: inputs.goal,
  };
}
