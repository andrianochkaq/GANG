import { z } from 'zod';

import { toAuthApiError } from './authErrors';
import { apiClient } from './client';
import type {
  WaterApi,
  WaterEntry,
  WaterEntryAdded,
  WaterSettings,
  WaterSettingsPatch,
  WaterStatus,
} from './waterTypes';

export const WATER_PATH = '/api/water/';
export const WATER_ENTRIES_PATH = '/api/water/entries/';
export const WATER_SETTINGS_PATH = '/api/me/profile/';

const entrySchema = z.object({
  id: z.string(),
  amount_ml: z.number(),
  logged_at: z.string(),
});

const statusSchema = z.object({
  date: z.string(),
  goal_ml: z.number(),
  total_ml: z.number(),
  expected_ml: z.number(),
  is_goal_reached: z.boolean(),
  is_behind: z.boolean(),
  entries: z.array(entrySchema),
});

const entryAddedSchema = z.object({
  entry: entrySchema,
  status: statusSchema,
});

// weight_kg is a decimal: the backend may send it as a string ("65.0").
const settingsSchema = z.object({
  is_water_enabled: z.boolean(),
  has_water_in_header: z.boolean(),
  water_goal_ml: z.number(),
  water_mode: z.string(),
  weight_kg: z.union([z.string(), z.number()]).nullable().optional(),
});

function toWaterEntry(data: z.infer<typeof entrySchema>): WaterEntry {
  return { id: data.id, amountMl: data.amount_ml, loggedAt: data.logged_at };
}

export function toWaterStatus(data: unknown): WaterStatus {
  const parsed = statusSchema.parse(data);
  return {
    date: parsed.date,
    goalMl: parsed.goal_ml,
    totalMl: parsed.total_ml,
    expectedMl: parsed.expected_ml,
    isGoalReached: parsed.is_goal_reached,
    isBehind: parsed.is_behind,
    entries: parsed.entries.map(toWaterEntry),
  };
}

export function toWaterEntryAdded(data: unknown): WaterEntryAdded {
  const parsed = entryAddedSchema.parse(data);
  return { entry: toWaterEntry(parsed.entry), status: toWaterStatus(parsed.status) };
}

export function toWaterSettings(data: unknown): WaterSettings {
  const parsed = settingsSchema.parse(data);
  const weight = parsed.weight_kg === null || parsed.weight_kg === undefined
    ? Number.NaN
    : Number(parsed.weight_kg);
  return {
    isEnabled: parsed.is_water_enabled,
    hasInHeader: parsed.has_water_in_header,
    goalMl: parsed.water_goal_ml,
    // An unknown mode (from a newer backend) is treated as manual.
    mode: parsed.water_mode === 'automatic' ? 'automatic' : 'manual',
    weightKg: Number.isFinite(weight) ? weight : null,
  };
}

// PATCH only sends the fields that changed, in the API's snake_case.
export function toWaterSettingsBody(patch: WaterSettingsPatch): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (patch.isEnabled !== undefined) {
    body.is_water_enabled = patch.isEnabled;
  }
  if (patch.hasInHeader !== undefined) {
    body.has_water_in_header = patch.hasInHeader;
  }
  if (patch.goalMl !== undefined) {
    body.water_goal_ml = patch.goalMl;
  }
  if (patch.mode !== undefined) {
    body.water_mode = patch.mode;
  }
  if (patch.weightKg !== undefined && patch.weightKg !== null) {
    body.weight_kg = patch.weightKg;
  }
  return body;
}

export function waterEntryPath(entryId: string): string {
  return `${WATER_ENTRIES_PATH}${encodeURIComponent(entryId)}/`;
}

export const httpWaterApi: WaterApi = {
  async getStatus() {
    try {
      const response = await apiClient.get(WATER_PATH);
      return toWaterStatus(response.data);
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
  async addEntry(amountMl) {
    try {
      const response = await apiClient.post(WATER_ENTRIES_PATH, { amount_ml: amountMl });
      return toWaterEntryAdded(response.data);
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
  async removeEntry(entryId) {
    try {
      await apiClient.delete(waterEntryPath(entryId));
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
  async getSettings() {
    try {
      const response = await apiClient.get(WATER_SETTINGS_PATH);
      return toWaterSettings(response.data);
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
  async updateSettings(patch) {
    try {
      const response = await apiClient.patch(WATER_SETTINGS_PATH, toWaterSettingsBody(patch));
      return toWaterSettings(response.data);
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
};
