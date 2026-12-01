import type { ActivityLevel, BodySex, WeightGoal } from '../features/calories/calorieGoals';

export type CalorieGoalMode = 'manual' | 'automatic';

// The calorie part of /api/me/profile/ (ProfileSerializer): the switch, the
// goal mode, the measurements the automatic goals come from and the goals.
export type CalorieSettings = {
  isEnabled: boolean;
  mode: CalorieGoalMode;
  // The user's gender, read-only here; the formula needs it. Null when unset.
  sex: BodySex | null;
  weightKg: number | null;
  heightCm: number | null;
  birthYear: number | null;
  activityLevel: ActivityLevel | null;
  goal: WeightGoal;
  kcalGoal: number | null;
  proteinGoalG: number | null;
  fatGoalG: number | null;
  carbsGoalG: number | null;
};

export type CalorieSettingsPatch = Partial<Omit<CalorieSettings, 'sex'>>;

// One contract for the real backend and the mock used with
// VITE_AUTH_MOCK=true. Screens only talk to this interface.
export interface CalorieSettingsApi {
  getSettings(): Promise<CalorieSettings>;
  updateSettings(patch: CalorieSettingsPatch): Promise<CalorieSettings>;
}
