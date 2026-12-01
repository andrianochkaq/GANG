import { describe, expect, it } from 'vitest';

import type { CalorieSettings } from '../../api/calorieSettingsTypes';
import {
  buildPatch,
  createFormState,
  getManualGoals,
  getPreviewGoals,
  parseBirthYear,
  parseWeight,
} from './calorieSettingsForm';

const CURRENT_YEAR = 2026;

const SETTINGS: CalorieSettings = {
  isEnabled: true,
  mode: 'manual',
  sex: 'female',
  weightKg: 65,
  heightCm: 170,
  birthYear: 1996,
  activityLevel: 'moderate',
  goal: 'lose',
  kcalGoal: 1800,
  proteinGoalG: 120,
  fatGoalG: 60,
  carbsGoalG: 180,
};

describe('parseWeight', () => {
  it('reads a decimal comma or point with one decimal place', () => {
    expect(parseWeight('65,5')).toBe(65.5);
    expect(parseWeight('65.5')).toBe(65.5);
  });

  it('rejects values outside 20–500 kg or with more decimals', () => {
    expect(parseWeight('19')).toBeNull();
    expect(parseWeight('501')).toBeNull();
    expect(parseWeight('65,55')).toBeNull();
    expect(parseWeight('abc')).toBeNull();
  });
});

describe('parseBirthYear', () => {
  it('accepts 1900 up to last year', () => {
    expect(parseBirthYear('1996', CURRENT_YEAR)).toBe(1996);
    expect(parseBirthYear('1899', CURRENT_YEAR)).toBeNull();
    expect(parseBirthYear('2026', CURRENT_YEAR)).toBeNull();
  });
});

describe('createFormState', () => {
  it('fills the text fields with the saved values', () => {
    const state = createFormState(SETTINGS);
    expect(state).toMatchObject({
      mode: 'manual',
      manualKcal: '1800',
      weight: '65',
      activityLevel: 'moderate',
      goal: 'lose',
    });
  });
});

describe('manual goals', () => {
  it('stay the same when the weight changes', () => {
    const state = createFormState(SETTINGS);
    const heavier = { ...state, weight: '80' };
    expect(getManualGoals(heavier)).toEqual(getManualGoals(state));
  });

  it('are missing while a goal is empty', () => {
    expect(getManualGoals({ ...createFormState(SETTINGS), manualFat: '' })).toBeNull();
  });
});

describe('getPreviewGoals', () => {
  it('follows the weight', () => {
    const state = { ...createFormState(SETTINGS), mode: 'automatic' } as const;
    const before = getPreviewGoals(state, 'female', CURRENT_YEAR);
    const after = getPreviewGoals({ ...state, weight: '80' }, 'female', CURRENT_YEAR);
    expect(before).not.toBeNull();
    expect(after?.kcal).toBeGreaterThan(before?.kcal ?? 0);
  });

  it('is missing without a sex or with an empty field', () => {
    const state = { ...createFormState(SETTINGS), mode: 'automatic' } as const;
    expect(getPreviewGoals(state, null, CURRENT_YEAR)).toBeNull();
    expect(getPreviewGoals({ ...state, height: '' }, 'female', CURRENT_YEAR)).toBeNull();
  });
});

describe('buildPatch', () => {
  it('sends the four goals in manual mode', () => {
    expect(buildPatch(createFormState(SETTINGS), 'female', CURRENT_YEAR)).toEqual({
      mode: 'manual',
      kcalGoal: 1800,
      proteinGoalG: 120,
      fatGoalG: 60,
      carbsGoalG: 180,
    });
  });

  it('sends the measurements in automatic mode', () => {
    const state = { ...createFormState(SETTINGS), mode: 'automatic' } as const;
    expect(buildPatch(state, 'female', CURRENT_YEAR)).toEqual({
      mode: 'automatic',
      weightKg: 65,
      heightCm: 170,
      birthYear: 1996,
      activityLevel: 'moderate',
      goal: 'lose',
    });
  });

  it('is null while the form is not complete', () => {
    const state = { ...createFormState(SETTINGS), mode: 'automatic', weight: '' } as const;
    expect(buildPatch(state, 'female', CURRENT_YEAR)).toBeNull();
  });
});
