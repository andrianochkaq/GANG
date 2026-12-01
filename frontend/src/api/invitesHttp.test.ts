import { AxiosError } from 'axios';
import { describe, expect, it } from 'vitest';

import { invitePath, toInviteError, toInviteInfo, toJoinResult } from './invitesHttp';
import { InviteUnavailableError } from './invitesTypes';

function createApiError(status: number, code: string): AxiosError {
  const error = new AxiosError('failed');
  error.response = {
    status,
    data: { code },
    statusText: '',
    headers: {},
    config: {} as never,
  };
  return error;
}

describe('invitesHttp', () => {
  it('builds the link path from the token', () => {
    expect(invitePath('a/b')).toBe('/api/invites/a%2Fb/');
  });

  it('maps the link info to camelCase', () => {
    expect(
      toInviteInfo({ fridge_name: 'Дача', invited_by: 'Олена', membership_status: 'pending' }),
    ).toEqual({ fridgeName: 'Дача', invitedBy: 'Олена', membershipStatus: 'pending' });
    expect(
      toInviteInfo({ fridge_name: 'Дача', invited_by: 'Олена', membership_status: null })
        .membershipStatus,
    ).toBeNull();
  });

  it('maps the join result', () => {
    expect(toJoinResult({ id: 'm1', fridge_id: 'f1', status: 'pending' })).toEqual({
      id: 'm1',
      fridgeId: 'f1',
      status: 'pending',
    });
  });

  it.each([
    [404, 'invite_not_found', 'notFound'],
    [410, 'invite_revoked', 'revoked'],
    [410, 'invite_expired', 'expired'],
    [410, 'invite_limit_reached', 'limitReached'],
  ])('turns %i %s into an unavailable link', (status, code, reason) => {
    const result = toInviteError(createApiError(status, code));

    expect(result).toBeInstanceOf(InviteUnavailableError);
    expect((result as InviteUnavailableError).reason).toBe(reason);
  });

  it('keeps other errors as they are', () => {
    const error = createApiError(500, 'server_error');

    expect(toInviteError(error)).toBe(error);
  });
});
