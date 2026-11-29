import { describe, expect, it } from 'vitest';

import type { WaterSettings, WaterStatus } from '../../api/waterTypes';
import {
  addWaterToStatus,
  changeStatusGoal,
  estimateGoalMl,
  getEffectiveGoalMl,
  removeWaterFromStatus,
  shouldShowBehindBanner,
} from './waterStatus';

function makeStatus(overrides: Partial<WaterStatus> = {}): WaterStatus {
  return {
    date: '2026-11-29',
    goalMl: 2000,
    totalMl: 1000,
    expectedMl: 1200,
    isGoalReached: false,
    isBehind: true,
    entries: [{ id: 'a', amountMl: 1000, loggedAt: '2026-11-29T08:00:00Z' }],
    ...overrides,
  };
}

describe('estimateGoalMl', () => {
  it('is 30 ml per kg rounded to 50 ml', () => {
    expect(estimateGoalMl(65)).toBe(1950);
    expect(estimateGoalMl(67)).toBe(2000);
    expect(estimateGoalMl(70)).toBe(2100);
  });
});

describe('addWaterToStatus', () => {
  it('adds the drink to the total and the log', () => {
    const next = addWaterToStatus(makeStatus(), { id: 'b', amountMl: 250, loggedAt: 'now' });
    expect(next.totalMl).toBe(1250);
    expect(next.entries.map((entry) => entry.id)).toEqual(['a', 'b']);
    expect(next.isBehind).toBe(true);
  });

  it('reaches the goal and stops being behind', () => {
    const next = addWaterToStatus(makeStatus(), { id: 'b', amountMl: 1000, loggedAt: 'now' });
    expect(next.isGoalReached).toBe(true);
    expect(next.isBehind).toBe(false);
  });
});

describe('removeWaterFromStatus', () => {
  it('takes the drink out of the total and the log', () => {
    const next = removeWaterFromStatus(makeStatus(), 'a');
    expect(next.totalMl).toBe(0);
    expect(next.entries).toEqual([]);
  });

  it('leaves the status alone for an unknown drink', () => {
    const status = makeStatus();
    expect(removeWaterFromStatus(status, 'missing')).toBe(status);
  });
});

describe('changeStatusGoal', () => {
  it('marks the goal reached when the new goal is not above the total', () => {
    const next = changeStatusGoal(makeStatus(), 1000);
    expect(next.isGoalReached).toBe(true);
    expect(next.isBehind).toBe(false);
  });
});

describe('getEffectiveGoalMl', () => {
  const settings: WaterSettings = {
    isEnabled: true,
    hasInHeader: true,
    goalMl: 2400,
    mode: 'manual',
    weightKg: 70,
  };

  it('uses the typed goal in manual mode', () => {
    expect(getEffectiveGoalMl(settings)).toBe(2400);
  });

  it('uses the weight in automatic mode, and the typed goal without a weight', () => {
    expect(getEffectiveGoalMl({ ...settings, mode: 'automatic' })).toBe(2100);
    expect(getEffectiveGoalMl({ ...settings, mode: 'automatic', weightKg: null })).toBe(2400);
  });
});

describe('shouldShowBehindBanner', () => {
  it('shows while behind and hides once the goal is reached', () => {
    expect(shouldShowBehindBanner(makeStatus())).toBe(true);
    expect(shouldShowBehindBanner(makeStatus({ isGoalReached: true }))).toBe(false);
    expect(shouldShowBehindBanner(makeStatus({ isBehind: false }))).toBe(false);
    expect(shouldShowBehindBanner(undefined)).toBe(false);
  });
});
