import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuthService } from '@/api/auth';
import { getCurrentReturnPath, prepareOAuthRedirect } from './oauth-redirect';

function setBrowserPath(path: string): void {
  window.history.pushState(null, '', path);
}

describe('getCurrentReturnPath', () => {
  afterEach(() => {
    setBrowserPath('/');
  });

  it('keeps non-auth page paths as the post-login return path', () => {
    setBrowserPath('/dashboard?tab=home');

    expect(getCurrentReturnPath()).toBe('/dashboard?tab=home');
  });

  it.each([
    '/login',
    '/login?from=github',
    '/login/github-callback?loginId=callback-login',
    '/register',
    '/forgot-password',
  ])('normalizes auth page path %s to the workspace root', (path) => {
    setBrowserPath(path);

    expect(getCurrentReturnPath()).toBe('/');
  });
});

describe('prepareOAuthRedirect enterprise OIDC', () => {
  afterEach(() => {
    sessionStorage.clear();
  });

  it('always requests enterprise scope with the target tenant and stores only the poll credential', async () => {
    const prepareOidcRedirect = vi.fn().mockResolvedValue({
      loginId: 'oidc-login-id',
      state: 'oidc-state',
      status: 'WAITING',
      authorizeUrl: 'https://idp.example.com/authorize?state=oidc-state',
      pollToken: 'oidc-poll-token',
    });
    const authService = { prepareOidcRedirect } as unknown as AuthService;

    await expect(prepareOAuthRedirect('oidc', authService, {
      tenantCode: 'acme',
      returnPath: '/dashboard',
    })).resolves.toBe('https://idp.example.com/authorize?state=oidc-state');

    expect(prepareOidcRedirect).toHaveBeenCalledWith({
      scope: 'ENTERPRISE',
      tenantCode: 'acme',
      redirectAfterLogin: '/dashboard',
    });
    expect(JSON.parse(sessionStorage.getItem('nebula-web.github-poll:oidc-login-id') ?? '{}')).toEqual({
      pollToken: 'oidc-poll-token',
      persist: true,
      tenantCode: 'acme',
    });
  });

  it('fails closed when the enterprise OIDC prepare response omits polling credentials', async () => {
    const authService = {
      prepareOidcRedirect: vi.fn().mockResolvedValue({
        loginId: 'oidc-login-id',
        state: 'oidc-state',
        status: 'WAITING',
        authorizeUrl: 'https://idp.example.com/authorize?state=oidc-state',
      }),
    } as unknown as AuthService;

    await expect(prepareOAuthRedirect('oidc', authService)).rejects.toThrow('Missing OIDC polling credentials');
    expect(sessionStorage.length).toBe(0);
  });
});
