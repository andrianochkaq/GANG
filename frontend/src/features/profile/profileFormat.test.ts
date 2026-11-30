import { describe, expect, it } from 'vitest';

import { DEFAULT_THEME_ID } from '../../theme/themes';
import { getProfileDisplayName, getProfileInitials } from './profileFormat';

const BASE = { themeColor: DEFAULT_THEME_ID, isOnboardingDone: true };

describe('getProfileDisplayName', () => {
  it('prefers the name, then the nickname, then the email', () => {
    expect(getProfileDisplayName({ ...BASE, name: 'Марта', nickname: 'M', email: 'a@b.ua' })).toBe(
      'Марта',
    );
    expect(getProfileDisplayName({ ...BASE, nickname: 'M', email: 'a@b.ua' })).toBe('M');
    expect(getProfileDisplayName({ ...BASE, email: 'a@b.ua' })).toBe('a@b.ua');
    expect(getProfileDisplayName(BASE)).toBe('');
  });
});

describe('getProfileInitials', () => {
  it('takes up to two capital letters', () => {
    expect(getProfileInitials('марта коваль')).toBe('МК');
    expect(getProfileInitials('Марта')).toBe('М');
    expect(getProfileInitials('marta.koval@example.com')).toBe('MK');
    expect(getProfileInitials('')).toBe('');
  });
});
