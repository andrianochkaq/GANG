import { describe, expect, it } from 'vitest';

import { getNutrientStatus } from './caloriesStatus';

describe('getNutrientStatus', () => {
  it('is «low» under 90 % of the goal', () => {
    expect(getNutrientStatus(0, 100)).toBe('low');
    expect(getNutrientStatus(89, 100)).toBe('low');
  });

  it('is «ok» from 90 % to 110 % of the goal', () => {
    expect(getNutrientStatus(90, 100)).toBe('ok');
    expect(getNutrientStatus(100, 100)).toBe('ok');
    expect(getNutrientStatus(110, 100)).toBe('ok');
  });

  it('is «over» above 110 % of the goal', () => {
    expect(getNutrientStatus(111, 100)).toBe('over');
  });

  it('is null when there is no goal', () => {
    expect(getNutrientStatus(50, null)).toBeNull();
    expect(getNutrientStatus(50, 0)).toBeNull();
  });
});
