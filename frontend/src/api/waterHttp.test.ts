import { describe, expect, it } from 'vitest';

import {
  toWaterEntryAdded,
  toWaterSettings,
  toWaterSettingsBody,
  toWaterStatus,
  waterEntryPath,
} from './waterHttp';

const STATUS = {
  date: '2026-11-29',
  goal_ml: 2000,
  total_ml: 250,
  expected_ml: 800,
  is_goal_reached: false,
  is_behind: true,
  entries: [{ id: 'e1', amount_ml: 250, logged_at: '2026-11-29T08:30:00+02:00' }],
};

describe('water API mapping', () => {
  it('turns the status into camelCase', () => {
    expect(toWaterStatus(STATUS)).toEqual({
      date: '2026-11-29',
      goalMl: 2000,
      totalMl: 250,
      expectedMl: 800,
      isGoalReached: false,
      isBehind: true,
      entries: [{ id: 'e1', amountMl: 250, loggedAt: '2026-11-29T08:30:00+02:00' }],
    });
  });

  it('maps the answer to a new drink', () => {
    const added = toWaterEntryAdded({ entry: STATUS.entries[0], status: STATUS });
    expect(added.entry.amountMl).toBe(250);
    expect(added.status.totalMl).toBe(250);
  });

  it('reads the water settings, with the weight sent as a decimal string', () => {
    const settings = toWaterSettings({
      is_water_enabled: true,
      has_water_in_header: false,
      water_goal_ml: 2400,
      water_mode: 'automatic',
      weight_kg: '65.5',
      height_cm: 170,
    });
    expect(settings).toEqual({
      isEnabled: true,
      hasInHeader: false,
      goalMl: 2400,
      mode: 'automatic',
      weightKg: 65.5,
    });
  });

  it('treats a missing weight as null and an unknown mode as manual', () => {
    const settings = toWaterSettings({
      is_water_enabled: false,
      has_water_in_header: false,
      water_goal_ml: 2000,
      water_mode: 'smart',
      weight_kg: null,
    });
    expect(settings.weightKg).toBeNull();
    expect(settings.mode).toBe('manual');
  });

  it('sends only the changed settings in snake_case', () => {
    expect(toWaterSettingsBody({ hasInHeader: false })).toEqual({ has_water_in_header: false });
    expect(toWaterSettingsBody({ mode: 'automatic', weightKg: 70, goalMl: 2100 })).toEqual({
      water_mode: 'automatic',
      weight_kg: 70,
      water_goal_ml: 2100,
    });
    expect(toWaterSettingsBody({ weightKg: null })).toEqual({});
  });

  it('builds the path of one drink', () => {
    expect(waterEntryPath('abc')).toBe('/api/water/entries/abc/');
  });
});
