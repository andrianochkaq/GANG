import { describe, expect, it } from 'vitest';

import type { FridgeMember } from '../../api/membersTypes';
import { findNextOwner, formatMemberDate, splitMembers } from './membersFormat';

function member(patch: Partial<FridgeMember>): FridgeMember {
  return {
    id: 'a',
    name: 'Ім’я',
    role: 'member',
    status: 'active',
    isYou: false,
    joinedAt: '2026-02-01T00:00:00Z',
    ...patch,
  };
}

describe('findNextOwner', () => {
  it('picks the longest-standing active member who is not the user', () => {
    const next = findNextOwner([
      member({ id: 'you', isYou: true, role: 'owner', joinedAt: '2026-01-01T00:00:00Z' }),
      member({ id: 'late', name: 'Пізня', joinedAt: '2026-03-01T00:00:00Z' }),
      member({ id: 'early', name: 'Рання', joinedAt: '2026-02-01T00:00:00Z' }),
    ]);
    expect(next?.name).toBe('Рання');
  });

  it('breaks a tie by id and skips requests', () => {
    const next = findNextOwner([
      member({ id: 'b', name: 'Б' }),
      member({ id: 'a', name: 'А' }),
      member({ id: '0', name: 'Запит', status: 'pending', joinedAt: '2025-01-01T00:00:00Z' }),
    ]);
    expect(next?.name).toBe('А');
  });

  it('gives nobody when the user is alone', () => {
    expect(findNextOwner([member({ isYou: true })])).toBeUndefined();
  });
});

describe('formatMemberDate', () => {
  it('writes the date in Ukrainian', () => {
    expect(formatMemberDate('2026-01-10T12:00:00Z')).toContain('січня');
  });

  it('gives an empty string for a bad value', () => {
    expect(formatMemberDate('not a date')).toBe('');
  });
});

describe('splitMembers', () => {
  it('separates people from requests', () => {
    const result = splitMembers([member({ id: 'a' }), member({ id: 'b', status: 'pending' })]);
    expect(result.active.map((item) => item.id)).toEqual(['a']);
    expect(result.requests.map((item) => item.id)).toEqual(['b']);
  });
});
