import { describe, expect, it } from 'vitest';

import {
  formatDayLabel,
  getDayRelation,
  getDefaultMeal,
  parseDateKey,
  shiftDateKey,
  toDateKey,
} from './caloriesDate';

describe('date keys', () => {
  it('writes the local day as YYYY-MM-DD', () => {
    expect(toDateKey(new Date(2026, 10, 30, 23, 59))).toBe('2026-11-30');
    expect(toDateKey(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('reads a key back as that local day', () => {
    const moment = parseDateKey('2026-11-30');

    expect([moment.getFullYear(), moment.getMonth(), moment.getDate()]).toEqual([2026, 10, 30]);
  });

  it('moves by days across a month and a year', () => {
    expect(shiftDateKey('2026-11-30', 1)).toBe('2026-12-01');
    expect(shiftDateKey('2026-12-01', -1)).toBe('2026-11-30');
    expect(shiftDateKey('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('getDayRelation', () => {
  it('tells today, yesterday and any other day', () => {
    expect(getDayRelation('2026-11-30', '2026-11-30')).toBe('today');
    expect(getDayRelation('2026-11-29', '2026-11-30')).toBe('yesterday');
    expect(getDayRelation('2026-11-12', '2026-11-30')).toBe('other');
  });
});

describe('formatDayLabel', () => {
  it('writes the day and the month in Ukrainian', () => {
    expect(formatDayLabel('2026-11-12')).toBe('12 листопада');
  });
});

describe('getDefaultMeal', () => {
  it('follows the time of day', () => {
    expect(getDefaultMeal(new Date(2026, 10, 30, 8))).toBe('breakfast');
    expect(getDefaultMeal(new Date(2026, 10, 30, 13))).toBe('lunch');
    expect(getDefaultMeal(new Date(2026, 10, 30, 19))).toBe('dinner');
    expect(getDefaultMeal(new Date(2026, 10, 30, 22))).toBe('snack');
  });
});
