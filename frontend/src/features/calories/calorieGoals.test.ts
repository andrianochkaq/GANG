import { describe, expect, it } from 'vitest';

import type { ActivityLevel, BodySex, WeightGoal } from './calorieGoals';
import { calculateAge, calculateNutritionGoals } from './calorieGoals';

// Expected values come from backend/apps/nutrition/calculators.py
// (calculate_nutrition_goals), so both sides give the same goals.
const BACKEND_CASES: Array<
  [number, number, number, BodySex, ActivityLevel, WeightGoal, number, number, number, number]
> = [
  [96.1, 197, 40, 'male', 'sedentary', 'lose', 2037, 192, 68, 164],
  [111.6, 197, 59, 'male', 'sedentary', 'maintain', 2469, 179, 69, 283],
  [123.0, 151, 47, 'male', 'sedentary', 'gain', 2566, 221, 71, 261],
  [109.8, 165, 59, 'male', 'light', 'lose', 2150, 220, 72, 156],
  [44.7, 160, 25, 'male', 'light', 'maintain', 1825, 72, 51, 270],
  [73.5, 165, 42, 'male', 'light', 'gain', 2361, 132, 66, 310],
];

describe('calculateNutritionGoals', () => {
  it.each(BACKEND_CASES)(
    '%s kg, %s cm, %s years, %s, %s, %s',
    (weightKg, heightCm, ageYears, sex, activityLevel, goal, kcal, proteinG, fatG, carbsG) => {
      expect(
        calculateNutritionGoals({ weightKg, heightCm, ageYears, sex, activityLevel, goal }),
      ).toEqual({ kcal, proteinG, fatG, carbsG });
    },
  );

  it('gives more kcal for a higher weight', () => {
    const base = { heightCm: 170, ageYears: 30, sex: 'female', activityLevel: 'moderate' } as const;
    const lighter = calculateNutritionGoals({ ...base, weightKg: 60, goal: 'maintain' });
    const heavier = calculateNutritionGoals({ ...base, weightKg: 70, goal: 'maintain' });
    expect(heavier.kcal).toBeGreaterThan(lighter.kcal);
  });
});

describe('calculateAge', () => {
  it('counts years from the year of birth only', () => {
    expect(calculateAge(1995, 2026)).toBe(31);
  });
});
