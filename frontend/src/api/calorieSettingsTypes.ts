export type CalorieGoalMode = 'manual' | 'automatic';

// The calorie part of /api/me/profile/ (ProfileSerializer).
export type CalorieSettings = {
  isEnabled: boolean;
  mode: CalorieGoalMode;
};

export type CalorieSettingsPatch = Partial<CalorieSettings>;

// One contract for the real backend and the mock used with
// VITE_AUTH_MOCK=true. Screens only talk to this interface.
export interface CalorieSettingsApi {
  getSettings(): Promise<CalorieSettings>;
  updateSettings(patch: CalorieSettingsPatch): Promise<CalorieSettings>;
}
