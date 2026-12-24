import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, isPlatformAdmin, useAuth } from './auth-context';
import { saveTokens } from '@/lib/token';

function SessionStatus() {
  const { status } = useAuth();
  return <span>{status}</span>;
}

describe('platform admin check', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('only accepts platform sessions with the platform admin flag', () => {
    expect(isPlatformAdmin(null)).toBe(false);
    expect(isPlatformAdmin({ id: 'p1', platformAdmin: false })).toBe(false);
    expect(isPlatformAdmin({ id: 'p1', platformAdmin: true })).toBe(false);
    expect(isPlatformAdmin({ personId: 'p1', sessionType: 'TENANT', platformAdmin: true })).toBe(false);
    expect(isPlatformAdmin({ personId: 'p1', sessionType: 'PLATFORM', platformAdmin: true })).toBe(true);
  });

  it.each(['TENANT', 'ACCOUNT_ONLY'])('rejects a stored %s session during Control bootstrap', async (sessionType) => {
    saveTokens({ accessToken: 'business-access', refreshToken: 'business-refresh' });
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({
        code: '0',
        data: { personId: 'person-1', sessionType, platformAdmin: true },
      }))
      .mockResolvedValueOnce(Response.json({ code: '0', data: null }));
    vi.stubGlobal('fetch', fetchMock);

    render(<AuthProvider><SessionStatus /></AuthProvider>);

    expect(await screen.findByText('anonymous')).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/auth/current-user',
      '/api/auth/logout',
    ]);
    expect(localStorage.getItem('nebula-control.access-token')).toBeNull();
    expect(localStorage.getItem('nebula-control.refresh-token')).toBeNull();
  });
});
