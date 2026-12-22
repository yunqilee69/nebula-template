import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/request/request', () => ({ request: vi.fn() }));

import { request } from '@/request/request';
import { personService } from './person';
import { saveAuthTokens, captureAuthTokenSnapshot } from '@/utils/auth/token-session';

const mockedRequest = vi.mocked(request);

describe('person association API', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    saveAuthTokens({ accessToken: 'enterprise-access', refreshToken: 'enterprise-refresh', tenantCode: 'acme' });
    vi.clearAllMocks();
  });

  it('validates global credentials with the current enterprise bearer to issue a ticket', async () => {
    const session = captureAuthTokenSnapshot();
    mockedRequest.mockResolvedValueOnce({ ticket: 'a'.repeat(64) });

    await expect(personService.associateTicket({ username: 'global-user', password: 'global-secret' }, session))
      .resolves.toEqual({ ticket: 'a'.repeat(64) });

    expect(mockedRequest).toHaveBeenCalledExactlyOnceWith({
      method: 'POST',
      url: '/api/auth/account/person/claim/associate/ticket',
      data: { username: 'global-user', password: 'global-secret' },
      _nebulaSkipAuthRefresh: true,
      _nebulaIsCurrentSession: expect.any(Function),
    });
    const config = mockedRequest.mock.calls[0]?.[0];
    expect(config?._nebulaIsCurrentSession?.()).toBe(true);
  });

  it('completes association using a one-use ticket and the same session snapshot', async () => {
    const session = captureAuthTokenSnapshot();
    mockedRequest.mockResolvedValueOnce(undefined);

    await personService.associateComplete('b'.repeat(64), session);

    expect(mockedRequest).toHaveBeenCalledExactlyOnceWith({
      method: 'POST',
      url: '/api/auth/account/person/claim/associate/complete',
      data: { ticket: 'b'.repeat(64) },
      _nebulaSkipAuthRefresh: true,
      _nebulaIsCurrentSession: expect.any(Function),
    });
    const config = mockedRequest.mock.calls[0]?.[0];
    expect(config?._nebulaIsCurrentSession?.()).toBe(true);
  });

  it('does not authorize a pending association request after the token session changes', async () => {
    const session = captureAuthTokenSnapshot();
    saveAuthTokens({ accessToken: 'replacement-access', refreshToken: 'replacement-refresh', tenantCode: 'acme' });
    mockedRequest.mockResolvedValueOnce(undefined);

    await personService.associateComplete('c'.repeat(64), session);

    const config = mockedRequest.mock.calls[0]?.[0];
    expect(config?._nebulaIsCurrentSession?.()).toBe(false);
  });
});
