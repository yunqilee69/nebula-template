import { afterEach, describe, expect, it } from 'vitest';
import { captureAuthTokenSnapshot, clearAuthTokens, clearAuthTokensIfCurrent, getStoredAccessToken, getStoredRefreshToken, getStoredTenantCode, saveAuthTokens } from './token-session';
import type { GitHubLoginStatusResp, LoginResp } from '@/types/auth';

describe('token session storage', () => {
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('stores and reads access and refresh tokens from login responses', () => {
    const response: LoginResp = {
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      accessTokenExpiresIn: 7200,
      refreshTokenExpiresIn: 604800,
    };

    saveAuthTokens(response);

    expect(getStoredAccessToken()).toBe('access-token');
    expect(getStoredRefreshToken()).toBe('refresh-token');
  });

  it.each(['ACCOUNT_ONLY', 'TENANT_SELECTION', 'PLATFORM_SESSION', 'unknown'])
    ('does not store credentials from %s login results', (flowStatus) => {
      saveAuthTokens({ accessToken: 'restricted-access', refreshToken: 'restricted-refresh', flowStatus });

      expect(getStoredAccessToken()).toBeNull();
      expect(getStoredRefreshToken()).toBeNull();
    });

  it('rejects a restricted outer flow and an incomplete tagged session', () => {
    saveAuthTokens({ flowStatus: 'ACCOUNT_ONLY', data: { accessToken: 'restricted', refreshToken: 'restricted' } });
    saveAuthTokens({ loginResult: { flowStatus: 'SESSION', accessToken: 'incomplete' } });

    expect(getStoredAccessToken()).toBeNull();
    expect(getStoredRefreshToken()).toBeNull();
  });

  it('stores the tenant code returned by tenant login', () => {
    saveAuthTokens({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      accessTokenExpiresIn: 7200,
      refreshTokenExpiresIn: 604800,
      tenantCode: 'acme',
    });

    expect(getStoredTenantCode()).toBe('acme');
  });

  it('clears both stored tokens', () => {
    saveAuthTokens({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      accessTokenExpiresIn: 7200,
      refreshTokenExpiresIn: 604800,
    });

    clearAuthTokens();

    expect(getStoredAccessToken()).toBeNull();
    expect(getStoredRefreshToken()).toBeNull();
    expect(getStoredTenantCode()).toBeNull();
  });

  it('only clears the token session captured by the failing login', () => {
    saveAuthTokens({ accessToken: 'old-access', refreshToken: 'old-refresh', tenantCode: 'old-tenant' });
    const oldSession = captureAuthTokenSnapshot();

    saveAuthTokens({ accessToken: 'new-access', refreshToken: 'new-refresh', tenantCode: 'new-tenant' });

    expect(clearAuthTokensIfCurrent(oldSession)).toBe(false);
    expect(getStoredAccessToken()).toBe('new-access');
    expect(getStoredRefreshToken()).toBe('new-refresh');
    expect(getStoredTenantCode()).toBe('new-tenant');
  });

  it('clears the captured token session when it still owns storage', () => {
    saveAuthTokens({ accessToken: 'owned-access', refreshToken: 'owned-refresh' });
    const ownedSession = captureAuthTokenSnapshot();

    expect(clearAuthTokensIfCurrent(ownedSession)).toBe(true);
    expect(getStoredAccessToken()).toBeNull();
    expect(getStoredRefreshToken()).toBeNull();
  });

  it('stores tokens in session storage when auto login is disabled', () => {
    saveAuthTokens(
      {
        accessToken: 'session-access',
        refreshToken: 'session-refresh',
      },
      { persist: false },
    );

    expect(getStoredAccessToken()).toBe('session-access');
    expect(getStoredRefreshToken()).toBe('session-refresh');
    expect(localStorage.getItem('nebula-web.access-token')).toBeNull();
    expect(sessionStorage.getItem('nebula-web.access-token')).toBe('session-access');
  });

  it('removes the previous storage location when the auto login choice changes', () => {
    saveAuthTokens({ accessToken: 'local-access', refreshToken: 'local-refresh' });

    saveAuthTokens({ accessToken: 'session-access', refreshToken: 'session-refresh' }, { persist: false });

    expect(localStorage.getItem('nebula-web.access-token')).toBeNull();
    expect(localStorage.getItem('nebula-web.refresh-token')).toBeNull();
    expect(getStoredAccessToken()).toBe('session-access');
    expect(getStoredRefreshToken()).toBe('session-refresh');
  });

  it('keeps the session storage choice when tokens are saved without an explicit preference', () => {
    saveAuthTokens({ accessToken: 'session-access', refreshToken: 'session-refresh' }, { persist: false });

    // 刷新令牌等后台流程不传 persist：必须沿用会话级存储，不能悄悄升级为持久登录
    saveAuthTokens({ accessToken: 'refreshed-access', refreshToken: 'refreshed-refresh' });

    expect(getStoredAccessToken()).toBe('refreshed-access');
    expect(sessionStorage.getItem('nebula-web.access-token')).toBe('refreshed-access');
    expect(localStorage.getItem('nebula-web.access-token')).toBeNull();
  });

  it('clears tokens from both storage locations', () => {
    saveAuthTokens({ accessToken: 'session-access', refreshToken: 'session-refresh' }, { persist: false });

    clearAuthTokens();

    expect(getStoredAccessToken()).toBeNull();
    expect(getStoredRefreshToken()).toBeNull();
    expect(sessionStorage.getItem('nebula-web.access-token')).toBeNull();
    expect(localStorage.getItem('nebula-web.token-persistence')).toBeNull();
  });

  it('supports optional tokens returned by OAuth login status', () => {
    const response: GitHubLoginStatusResp = {
      loginId: 'github-login-id',
      status: 'SUCCESS',
      state: 'github-state',
      loginResult: {
        accessToken: 'github-access',
        refreshToken: 'github-refresh',
        accessTokenExpiresIn: 7200,
        refreshTokenExpiresIn: 604800,
      },
    };

    saveAuthTokens(response);

    expect(getStoredAccessToken()).toBe('github-access');
    expect(getStoredRefreshToken()).toBe('github-refresh');
  });

  it('stores tokens from snake_case login response fields', () => {
    saveAuthTokens({
      access_token: 'snake-access',
      refresh_token: 'snake-refresh',
    });

    expect(getStoredAccessToken()).toBe('snake-access');
    expect(getStoredRefreshToken()).toBe('snake-refresh');
  });

  it('stores tokens from nested API response data', () => {
    saveAuthTokens({
      data: {
        token: 'nested-access',
        refreshToken: 'nested-refresh',
      },
    });

    expect(getStoredAccessToken()).toBe('nested-access');
    expect(getStoredRefreshToken()).toBe('nested-refresh');
  });
});
