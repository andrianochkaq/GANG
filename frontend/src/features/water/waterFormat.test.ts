import { describe, expect, it } from 'vitest';

import { formatClockTime, formatLiters, formatWeight, getProgressPercent } from './waterFormat';

describe('formatLiters', () => {
  it.each([
    [0, '0'],
    [250, '0,25'],
    [1200, '1,2'],
    [2000, '2'],
    [2350, '2,35'],
  ])('writes %i ml as %s with a decimal comma', (amountMl, text) => {
    expect(formatLiters(amountMl)).toBe(text);
  });
});

describe('getProgressPercent', () => {
  it('rounds to whole percents and stays between 0 and 100', () => {
    expect(getProgressPercent(1200, 2000)).toBe(60);
    expect(getProgressPercent(2600, 2000)).toBe(100);
    expect(getProgressPercent(0, 2000)).toBe(0);
  });

  it('gives 0 when there is no goal', () => {
    expect(getProgressPercent(500, 0)).toBe(0);
  });
});

describe('formatClockTime', () => {
  it('writes the local time as 24-hour HH:MM', () => {
    expect(formatClockTime(new Date(2026, 10, 29, 9, 5).toISOString())).toBe('09:05');
    expect(formatClockTime(new Date(2026, 10, 29, 21, 32).toISOString())).toBe('21:32');
  });

  it('gives an empty text for a broken time', () => {
    expect(formatClockTime('not a time')).toBe('');
  });
});

describe('formatWeight', () => {
  it('uses a decimal comma and drops a zero fraction', () => {
    expect(formatWeight(65)).toBe('65');
    expect(formatWeight(65.5)).toBe('65,5');
  });
});
