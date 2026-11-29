import type { WaterEntry, WaterSettings, WaterStatus } from '../../api/waterTypes';

export const MIN_GOAL_ML = 500;
export const MAX_GOAL_ML = 10000;
export const GOAL_STEP_ML = 50;
export const MIN_WEIGHT_KG = 20;
export const MAX_WEIGHT_KG = 500;
export const DEFAULT_WEIGHT_KG = 60;

// The same rule as the backend (calculate_water_goal_ml): 30 ml per kg,
// rounded to the nearest 50 ml. Used for the "about N l a day" hint only;
// the saved goal always comes from the backend.
const WATER_ML_PER_KG = 30;

export function estimateGoalMl(weightKg: number): number {
  return Math.round((weightKg * WATER_ML_PER_KG) / GOAL_STEP_ML) * GOAL_STEP_ML;
}

export function clampNumber(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

// The status after a drink, before the backend has answered. Once the goal
// is reached nobody is behind.
export function addWaterToStatus(status: WaterStatus, entry: WaterEntry): WaterStatus {
  const totalMl = status.totalMl + entry.amountMl;
  const isGoalReached = totalMl >= status.goalMl;
  return {
    ...status,
    totalMl,
    isGoalReached,
    isBehind: isGoalReached ? false : status.isBehind,
    entries: [...status.entries, entry],
  };
}

// The status after a drink is taken back. «Behind» is not guessed here: the
// next answer from the backend sets it.
export function removeWaterFromStatus(status: WaterStatus, entryId: string): WaterStatus {
  const removed = status.entries.find((entry) => entry.id === entryId);
  if (!removed) {
    return status;
  }
  const totalMl = Math.max(0, status.totalMl - removed.amountMl);
  return {
    ...status,
    totalMl,
    isGoalReached: totalMl >= status.goalMl,
    entries: status.entries.filter((entry) => entry.id !== entryId),
  };
}

// The banner shows while the user is behind and stays until the goal is reached.
export function shouldShowBehindBanner(status: WaterStatus | undefined): boolean {
  return Boolean(status && status.isBehind && !status.isGoalReached);
}

// The goal the backend will use: by weight in automatic mode (when a weight
// is known), the typed goal otherwise.
export function getEffectiveGoalMl(settings: WaterSettings): number {
  return settings.mode === 'automatic' && settings.weightKg !== null
    ? estimateGoalMl(settings.weightKg)
    : settings.goalMl;
}

// A new goal shows at once, before the backend has answered.
export function changeStatusGoal(status: WaterStatus, goalMl: number): WaterStatus {
  const isGoalReached = status.totalMl >= goalMl;
  return {
    ...status,
    goalMl,
    isGoalReached,
    isBehind: isGoalReached ? false : status.isBehind,
  };
}
