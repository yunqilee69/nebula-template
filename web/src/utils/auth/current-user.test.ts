import { describe, expect, it } from 'vitest';
import { toCurrentUser } from './current-user';

describe('toCurrentUser', () => {
  it('preserves the server-provided session eligibility fields', () => {
    expect(toCurrentUser({
      id: 'user-1',
      sessionType: 'TENANT',
      authenticationScope: 'ENTERPRISE',
      loginType: 'OAUTH2',
    })).toMatchObject({
      id: 'user-1',
      sessionType: 'TENANT',
      authenticationScope: 'ENTERPRISE',
      loginType: 'OAUTH2',
    });
  });
});
