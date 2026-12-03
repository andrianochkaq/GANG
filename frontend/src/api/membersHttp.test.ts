import { describe, expect, it } from 'vitest';

import { invitesPath, membersPath, toInvite, toMember } from './membersHttp';

describe('members API mapping', () => {
  it('turns a member into camelCase', () => {
    expect(
      toMember({
        id: 'm1',
        name: 'Олена',
        role: 'owner',
        status: 'pending',
        is_you: false,
        joined_at: '2026-02-03T18:30:00Z',
      }),
    ).toEqual({
      id: 'm1',
      name: 'Олена',
      role: 'owner',
      status: 'pending',
      isYou: false,
      joinedAt: '2026-02-03T18:30:00Z',
    });
  });

  it('treats an unknown role as a member', () => {
    const member = toMember({
      id: 'm1',
      name: 'Олена',
      role: 'admin',
      status: 'active',
      is_you: true,
      joined_at: '',
    });
    expect(member.role).toBe('member');
  });

  it('turns an invitation into camelCase', () => {
    expect(
      toInvite({
        id: 'i1',
        token: 'secret',
        url: 'https://app.example/join/secret',
        max_uses: 3,
        use_count: 1,
        expires_at: '2026-12-09T10:00:00Z',
        created_by: 'u1',
        created_by_name: 'Марта',
        created_at: '2026-12-02T10:00:00Z',
      }),
    ).toEqual({
      id: 'i1',
      url: 'https://app.example/join/secret',
      maxUses: 3,
      useCount: 1,
      expiresAt: '2026-12-09T10:00:00Z',
      createdBy: 'u1',
      createdByName: 'Марта',
    });
  });

  it('builds the paths', () => {
    expect(membersPath('abc')).toBe('/api/fridges/abc/members/');
    expect(invitesPath('abc')).toBe('/api/fridges/abc/invites/');
  });
});
