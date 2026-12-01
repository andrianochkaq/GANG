import { calculateAge, calculateNutritionGoals } from '../features/calories/calorieGoals';
import type { CalorieSettings, CalorieSettingsApi } from './calorieSettingsTypes';

const RESPONSE_DELAY_MS = 300;

function wait(delayMs: number): Promise<void> {
  return delayMs > 0 ? new Promise((resolve) => setTimeout(resolve, delayMs)) : Promise.resolve();
}

// Like the backend, an automatic goal follows the measurements on every
// save; a manual goal is never touched.
function applyAutomaticGoals(settings: CalorieSettings): CalorieSettings {
  const { sex, weightKg, heightCm, birthYear, activityLevel } = settings;
  if (
    settings.mode !== 'automatic' ||
    sex === null ||
    weightKg === null ||
    heightCm === null ||
    birthYear === null ||
    activityLevel === null
  ) {
    return settings;
  }
  const goals = calculateNutritionGoals({
    weightKg,
    heightCm,
    ageYears: calculateAge(birthYear, new Date().getFullYear()),
    sex,
    activityLevel,
    goal: settings.goal,
  });
  return {
    ...settings,
    kcalGoal: goals.kcal,
    proteinGoalG: goals.proteinG,
    fatGoalG: goals.fatG,
    carbsGoalG: goals.carbsG,
  };
}

// In-memory stand-in for the calorie settings, switched on with VITE_AUTH_MOCK=true.
export function createMockCalorieSettingsApi(
  delayMs = RESPONSE_DELAY_MS,
  initial: Partial<CalorieSettings> = {},
): CalorieSettingsApi {
  let settings: CalorieSettings = {
    isEnabled: true,
    mode: 'manual',
    sex: 'female',
    weightKg: null,
    heightCm: null,
    birthYear: null,
    activityLevel: null,
    goal: 'maintain',
    kcalGoal: null,
    proteinGoalG: null,
    fatGoalG: null,
    carbsGoalG: null,
    ...initial,
  };
  return {
    async getSettings() {
      await wait(delayMs);
      return { ...settings };
    },
    async updateSettings(patch) {
      await wait(delayMs);
      settings = applyAutomaticGoals({ ...settings, ...patch });
      return { ...settings };
    },
  };
}
