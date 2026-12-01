// The daily calorie and macro goals worked out from the body measurements.
// This is the same formula as backend/apps/nutrition/calculators.py (FC-602):
// Mifflin–St Jeor × activity × goal, protein per kg, fat as a share of the
// calories, carbs from what is left. It only shows the goals before saving;
// the backend works them out again when the profile is saved.
// All sums are whole numbers (tenths of a kilogram, hundredths of a kcal), so
// rounding half up gives exactly the backend's numbers.

export type BodySex = 'male' | 'female';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type WeightGoal = 'lose' | 'maintain' | 'gain';

export type GoalInputs = {
  weightKg: number;
  heightCm: number;
  ageYears: number;
  sex: BodySex;
  activityLevel: ActivityLevel;
  goal: WeightGoal;
};

export type NutritionGoals = {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
};

// Factors in thousandths (activity), hundredths (goal, fat share) and
// tenths of a gram per kilogram (protein).
const ACTIVITY_FACTORS_PER_MILLE: Record<ActivityLevel, number> = {
  sedentary: 1200,
  light: 1375,
  moderate: 1550,
  active: 1725,
  very_active: 1900,
};
const GOAL_FACTORS_PER_CENT: Record<WeightGoal, number> = {
  lose: 85,
  maintain: 100,
  gain: 110,
};
const PROTEIN_TENTHS_G_PER_KG: Record<WeightGoal, number> = {
  lose: 20,
  maintain: 16,
  gain: 18,
};
const FAT_SHARES_PER_CENT: Record<WeightGoal, number> = {
  lose: 30,
  maintain: 25,
  gain: 25,
};
const SEX_OFFSETS_KCAL: Record<BodySex, number> = {
  male: 5,
  female: -161,
};
const PROTEIN_KCAL_PER_G = 4;
const FAT_KCAL_PER_G = 9;
const CARBS_KCAL_PER_G = 4;

export const ACTIVITY_LEVELS = Object.keys(ACTIVITY_FACTORS_PER_MILLE) as ActivityLevel[];
export const WEIGHT_GOALS = Object.keys(GOAL_FACTORS_PER_CENT) as WeightGoal[];

// numerator / denominator rounded half up (away from zero), as the backend does.
function roundHalfUp(numerator: number, denominator: number): number {
  const sign = numerator < 0 ? -1 : 1;
  return sign * Math.floor((2 * Math.abs(numerator) + denominator) / (2 * denominator));
}

export function isActivityLevel(value: unknown): value is ActivityLevel {
  return typeof value === 'string' && value in ACTIVITY_FACTORS_PER_MILLE;
}

export function isWeightGoal(value: unknown): value is WeightGoal {
  return typeof value === 'string' && value in GOAL_FACTORS_PER_CENT;
}

// The age from the year of birth only, so it can be a year off (as in the backend).
export function calculateAge(birthYear: number, currentYear: number): number {
  return currentYear - birthYear;
}

export function calculateNutritionGoals(inputs: GoalInputs): NutritionGoals {
  const weightTenths = Math.round(inputs.weightKg * 10);
  // Basal rate in hundredths of a kcal: 10 × kg + 6.25 × cm − 5 × years + offset.
  const basalHundredths =
    100 * weightTenths +
    625 * inputs.heightCm -
    500 * inputs.ageYears +
    100 * SEX_OFFSETS_KCAL[inputs.sex];
  const kcal = roundHalfUp(
    basalHundredths *
      ACTIVITY_FACTORS_PER_MILLE[inputs.activityLevel] *
      GOAL_FACTORS_PER_CENT[inputs.goal],
    10_000_000,
  );
  const proteinG = roundHalfUp(weightTenths * PROTEIN_TENTHS_G_PER_KG[inputs.goal], 100);
  const fatG = roundHalfUp(kcal * FAT_SHARES_PER_CENT[inputs.goal], 100 * FAT_KCAL_PER_G);
  const leftKcal = kcal - proteinG * PROTEIN_KCAL_PER_G - fatG * FAT_KCAL_PER_G;
  const carbsG = Math.max(0, roundHalfUp(leftKcal, CARBS_KCAL_PER_G));
  return { kcal, proteinG, fatG, carbsG };
}
