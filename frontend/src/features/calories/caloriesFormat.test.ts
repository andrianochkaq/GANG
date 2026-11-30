import { describe, expect, it } from 'vitest';

import { formatNumber, getPercent, parseDecimal } from './caloriesFormat';

describe('formatNumber', () => {
  it('puts a thin non-breaking space between the thousands', () => {
    expect(formatNumber(1240)).toBe('1\u202f240');
    expect(formatNumber(1234567)).toBe('1\u202f234\u202f567');
    expect(formatNumber(999)).toBe('999');
  });

  it('writes a decimal comma and keeps only the decimals asked for', () => {
    expect(formatNumber(88.5, 1)).toBe('88,5');
    expect(formatNumber(1234.5678, 1)).toBe('1\u202f234,6');
    expect(formatNumber(88.04, 1)).toBe('88');
    expect(formatNumber(77.6)).toBe('78');
  });

  it('keeps the sign of a negative number', () => {
    expect(formatNumber(-5)).toBe('-5');
    expect(formatNumber(0)).toBe('0');
  });
});

describe('parseDecimal', () => {
  it('reads a number typed with a comma or a dot', () => {
    expect(parseDecimal('150')).toBe(150);
    expect(parseDecimal('0,5')).toBe(0.5);
    expect(parseDecimal(' 0.5 ')).toBe(0.5);
  });

  it('refuses anything that is not a plain positive number', () => {
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('abc')).toBeNull();
    expect(parseDecimal('-1')).toBeNull();
    expect(parseDecimal('1,2,3')).toBeNull();
    expect(parseDecimal('12 г')).toBeNull();
  });
});

describe('getPercent', () => {
  it('rounds to whole numbers between 0 and 100', () => {
    expect(getPercent(50, 100)).toBe(50);
    expect(getPercent(1, 3)).toBe(33);
    expect(getPercent(250, 100)).toBe(100);
  });

  it('gives 0 without a goal', () => {
    expect(getPercent(50, null)).toBe(0);
    expect(getPercent(50, 0)).toBe(0);
  });
});
