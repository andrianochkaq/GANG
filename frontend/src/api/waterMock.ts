import { estimateGoalMl } from '../features/water/waterStatus';
import type {
  WaterApi,
  WaterEntry,
  WaterSettings,
  WaterStatus,
} from './waterTypes';

const RESPONSE_DELAY_MS = 300;

function wait(delayMs: number): Promise<void> {
  return delayMs > 0 ? new Promise((resolve) => setTimeout(resolve, delayMs)) : Promise.resolve();
}

// In-memory stand-in for the water API (FC-603), switched on with
// VITE_AUTH_MOCK=true. «Behind» is a simple rule here: under half the goal.
export function createMockWaterApi(
  delayMs = RESPONSE_DELAY_MS,
  initialSettings: Partial<WaterSettings> = {},
): WaterApi {
  let settings: WaterSettings = {
    isEnabled: true,
    hasInHeader: true,
    goalMl: 2000,
    mode: 'manual',
    weightKg: null,
    ...initialSettings,
  };
  let entries: WaterEntry[] = [];
  let nextId = 1;

  function buildStatus(): WaterStatus {
    const goalMl =
      settings.mode === 'automatic' && settings.weightKg !== null
        ? estimateGoalMl(settings.weightKg)
        : settings.goalMl;
    const totalMl = entries.reduce((sum, entry) => sum + entry.amountMl, 0);
    const isGoalReached = totalMl >= goalMl;
    return {
      date: new Date().toISOString().slice(0, 10),
      goalMl,
      totalMl,
      expectedMl: Math.round(goalMl / 2),
      isGoalReached,
      isBehind: !isGoalReached && totalMl < goalMl / 2,
      entries: [...entries],
    };
  }

  return {
    async getStatus() {
      await wait(delayMs);
      return buildStatus();
    },
    async addEntry(amountMl) {
      await wait(delayMs);
      const entry: WaterEntry = {
        id: `mock-water-${nextId}`,
        amountMl,
        loggedAt: new Date().toISOString(),
      };
      nextId += 1;
      entries = [...entries, entry];
      return { entry, status: buildStatus() };
    },
    async removeEntry(entryId) {
      await wait(delayMs);
      entries = entries.filter((entry) => entry.id !== entryId);
    },
    async getSettings() {
      await wait(delayMs);
      return { ...settings };
    },
    async updateSettings(patch) {
      await wait(delayMs);
      settings = { ...settings, ...patch };
      if (settings.mode === 'automatic' && settings.weightKg !== null) {
        settings = { ...settings, goalMl: estimateGoalMl(settings.weightKg) };
      }
      return { ...settings };
    },
  };
}
