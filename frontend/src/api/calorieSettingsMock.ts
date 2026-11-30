import type { CalorieSettings, CalorieSettingsApi } from './calorieSettingsTypes';

const RESPONSE_DELAY_MS = 300;

function wait(delayMs: number): Promise<void> {
  return delayMs > 0 ? new Promise((resolve) => setTimeout(resolve, delayMs)) : Promise.resolve();
}

// In-memory stand-in for the calorie settings, switched on with VITE_AUTH_MOCK=true.
export function createMockCalorieSettingsApi(
  delayMs = RESPONSE_DELAY_MS,
  initial: Partial<CalorieSettings> = {},
): CalorieSettingsApi {
  let settings: CalorieSettings = { isEnabled: true, mode: 'manual', ...initial };
  return {
    async getSettings() {
      await wait(delayMs);
      return { ...settings };
    },
    async updateSettings(patch) {
      await wait(delayMs);
      settings = { ...settings, ...patch };
      return { ...settings };
    },
  };
}
