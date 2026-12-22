import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/request/request', () => ({
  request: vi.fn(),
}));

vi.mock('@/i18n/overrides', () => ({
  applyI18nOverridesFromInit: vi.fn().mockReturnValue(true),
}));

import { request } from '@/request/request';
import { applyI18nOverridesFromInit } from '@/i18n/overrides';
import { authService } from './auth';
import type {
  AuthInitResp,
  FrontendInitResp,
  LoginReq,
  LoginResp,
  RegisterReq,
  PhoneLoginReq,
  EmailLoginReq,
  ForgotPasswordChangeReq,
  ForgotPasswordSendCodeReq,
  ForgotPasswordVerifyCodeReq,
  ForgotPasswordVerifyCodeResp,
  SendPhoneCodeReq,
  SendEmailCodeReq,
  RefreshTokenReq,
  CurrentUserResp,
  GitHubRedirectPrepareResp,
  GitHubLoginStatusResp,
  GitHubCallbackResp,
} from '@/types/auth';

const mockedRequest = vi.mocked(request);
const mockedApplyI18nOverridesFromInit = vi.mocked(applyI18nOverridesFromInit);

beforeEach(() => {
  vi.clearAllMocks();
});

describe('authService', () => {
  describe('acceptInvitationForPerson', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
      localStorage.removeItem('nebula-web.access-token');
      localStorage.removeItem('nebula-web.refresh-token');
      localStorage.removeItem('nebula-web.tenant-code');
    });

    it.each(['0', 0])('POSTs only the invitation token with the supplied bearer even with a stored tenant session (code %j)', async (code) => {
      localStorage.setItem('nebula-web.access-token', 'stale-business-access');
      localStorage.setItem('nebula-web.refresh-token', 'stale-business-refresh');
      localStorage.setItem('nebula-web.tenant-code', 'stale-tenant');
      const invitation = { id: 'invitation-1', tenantId: 'tenant-1', status: 'ACCEPTED' };
      const fetchMock = vi.fn().mockResolvedValue(Response.json({ code, message: 'success', data: invitation }));
      vi.stubGlobal('fetch', fetchMock);

      expect(authService.acceptInvitationForPerson).toBeTypeOf('function');
      await expect(authService.acceptInvitationForPerson!('restricted-access', 'manual-token')).resolves.toEqual(invitation);
      expect(fetchMock).toHaveBeenCalledExactlyOnceWith(`${window.location.origin}/api/auth/invitations/accept-for-person`, expect.objectContaining({
        method: 'POST',
        headers: { Authorization: 'Bearer restricted-access', 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: 'manual-token' }),
        credentials: 'omit',
        redirect: 'error',
        mode: 'same-origin',
        signal: expect.any(AbortSignal),
      }));
      expect(mockedRequest).not.toHaveBeenCalled();
    });

    it.each([['array with numeric zero', [0]], ['array with string zero', ['0']]])(
      'rejects a malformed coercible API result code: %s', async (_label, code) => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
          code,
          message: 'success',
          data: { id: 'invitation-1', tenantId: 'tenant-1', status: 'ACCEPTED' },
        })));

        await expect(authService.acceptInvitationForPerson!('restricted-access', 'manual-token'))
          .rejects.toThrow('接受企业邀请失败');
      },
    );

    it.each([
      ['HTTP 401', 401, 'auth.10001', null],
      ['business rejection', 200, 'auth.10001', null],
      ['missing confirmation', 200, '0', null],
    ])('fails safely on %s without refresh or logging the response', async (_label, status, code, data) => {
      const fetchMock = vi.fn().mockResolvedValue(Response.json({ code, message: 'echo: manual-token', data }, { status }));
      vi.stubGlobal('fetch', fetchMock);
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});

      await expect(authService.acceptInvitationForPerson!('restricted-access', 'manual-token'))
        .rejects.toThrow('接受企业邀请失败');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(mockedRequest).not.toHaveBeenCalled();
      expect(log).not.toHaveBeenCalled();
    });
  });

  it('unifiedLogin calls POST /api/auth/unified-login with platform identifier and password', async () => {
    const data = { identifier: 'yunqi', password: 'secret' };
    const mockResp = { flowStatus: 'TENANT_SELECTION', selectionTicket: 'ticket-1', expiresIn: 300, tenants: [] };
    mockedRequest.mockResolvedValueOnce(mockResp);

    const result = await authService.unifiedLogin!(data);

    expect(result).toBe(mockResp);
    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'POST',
      url: '/api/auth/unified-login',
      data,
      _nebulaAnonymous: true,
      _nebulaSkipAuthRefresh: true,
    });
  });

  it('continues a ticket-authorized tenant selection without sending credentials or tokens', async () => {
    const data = { selectionTicket: 'ticket-1', tenantId: 'tenant-1' };
    const mockResp = { flowStatus: 'SESSION', accessToken: 'tenant-token', tenantCode: 'acme' };
    mockedRequest.mockResolvedValueOnce(mockResp);

    const result = await authService.continueTenantSelection!(data);

    expect(result).toBe(mockResp);
    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'POST',
      url: '/api/auth/tenant-selection/continue',
      data,
      _nebulaAnonymous: true,
      _nebulaSkipAuthRefresh: true,
    });
  });

  it('uses global person phone OTP endpoints and PERSON_LOGIN purpose', async () => {
    const loginData = { phone: '13800000000', code: '123456', tenantCode: 'acme' };
    const codeData = { phone: '13800000000', purpose: 'PERSON_LOGIN' as const, tenantCode: 'acme' };
    mockedRequest.mockResolvedValueOnce({ accessToken: 'person-phone-token' });
    mockedRequest.mockResolvedValueOnce(undefined);

    await authService.personPhoneLogin!(loginData);
    await authService.sendPersonPhoneCode!(codeData);

    expect(mockedRequest).toHaveBeenNthCalledWith(1, {
      method: 'POST',
      url: '/api/auth/person/phone-login',
      data: loginData,
      _nebulaAnonymous: true,
      _nebulaSkipAuthRefresh: true,
    });
    expect(mockedRequest).toHaveBeenNthCalledWith(2, {
      method: 'POST',
      url: '/api/auth/person/send-phone-code',
      data: codeData,
      _nebulaAnonymous: true,
      _nebulaSkipAuthRefresh: true,
    });
  });

  it('uses global person email OTP endpoints and PERSON_LOGIN purpose', async () => {
    const loginData = { email: 'alice@example.com', code: '123456', tenantCode: 'acme' };
    const codeData = { email: 'alice@example.com', purpose: 'PERSON_LOGIN' as const, tenantCode: 'acme' };
    mockedRequest.mockResolvedValueOnce({ accessToken: 'person-email-token' });
    mockedRequest.mockResolvedValueOnce(undefined);

    await authService.personEmailLogin!(loginData);
    await authService.sendPersonEmailCode!(codeData);

    expect(mockedRequest).toHaveBeenNthCalledWith(1, {
      method: 'POST',
      url: '/api/auth/person/email-login',
      data: loginData,
      _nebulaAnonymous: true,
      _nebulaSkipAuthRefresh: true,
    });
    expect(mockedRequest).toHaveBeenNthCalledWith(2, {
      method: 'POST',
      url: '/api/auth/person/send-email-code',
      data: codeData,
      _nebulaAnonymous: true,
      _nebulaSkipAuthRefresh: true,
    });
  });

  it('requests login configuration anonymously for an explicit optional target', async () => {
    const loginConfig: AuthInitResp = {
      usernameEnabled: true,
      phoneEnabled: false,
      emailEnabled: true,
      githubEnabled: false,
    };
    mockedRequest.mockResolvedValueOnce(loginConfig);

    const result = await authService.getAuthConfig('acme');

    expect(result).toBe(loginConfig);
    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'GET',
      url: '/api/auth/get-auth-config',
      params: { tenantCode: 'acme' },
      _nebulaAnonymous: true,
      _nebulaSilent: true,
    });
  });

  it('resolves the tenant login entry anonymously by code', async () => {
    const entry = {
      tenantCode: 'acme',
      tenantName: 'Acme',
      loginUrl: 'https://acme.app.example.com/login',
    };
    mockedRequest.mockResolvedValueOnce(entry);

    const result = await authService.resolveTenantLoginEntry?.('acme');

    expect(result).toEqual(entry);
    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'GET',
      url: '/api/auth/tenant-login-entry',
      params: { tenantCode: 'acme' },
      _nebulaAnonymous: true,
      _nebulaSilent: true,
    });
  });

  it('getInit consumes the i18n overrides carried by the init response', async () => {
    const i18n = { version: 'v1', namespaces: { common: { actions: { delete: '移除' } } } };
    mockedRequest.mockResolvedValueOnce({ i18n } as FrontendInitResp);

    await authService.getInit();

    // 覆写只随 init 下发：没有任何独立的 overrides 请求，init 响应里的 i18n 节点被直接消费
    expect(mockedApplyI18nOverridesFromInit).toHaveBeenCalledWith(i18n);
    expect(mockedRequest).toHaveBeenCalledTimes(1);
    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'GET',
      url: '/api/frontend/init',
      _nebulaSilent: true,
    });
  });

  it('tolerates an init response without the i18n node', async () => {
    mockedRequest.mockResolvedValueOnce({ loginConfig: {} } as FrontendInitResp);

    await expect(authService.getInit()).resolves.toEqual({ loginConfig: {} });

    expect(mockedApplyI18nOverridesFromInit).toHaveBeenCalledWith(undefined);
  });

  it('login calls POST /api/auth/login and returns accessToken/refreshToken with expiry', async () => {
    const mockResp: LoginResp = {
      accessToken: 'access-t',
      refreshToken: 'refresh-rt',
      accessTokenExpiresIn: 7200,
      refreshTokenExpiresIn: 604800,
    };
    mockedRequest.mockResolvedValueOnce(mockResp);

    const data: LoginReq = { username: 'admin', password: '123456', tenantCode: 'acme', autoLogin: false };
    const result = await authService.login(data);

    expect(result).toBe(mockResp);
    expect(result.accessToken).toBe('access-t');
    expect(result.refreshToken).toBe('refresh-rt');
    expect(result.accessTokenExpiresIn).toBe(7200);
    expect(result.refreshTokenExpiresIn).toBe(604800);
    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'POST',
      url: '/api/auth/login',
      data: { username: 'admin', password: '123456', tenantCode: 'acme' },
      _nebulaAnonymous: true,
    });
  });

  it('personLogin calls POST /api/auth/person-login and returns LoginResp', async () => {
    const mockResp: LoginResp = {
      accessToken: 'person-access',
      refreshToken: 'person-refresh',
      accessTokenExpiresIn: 7200,
      refreshTokenExpiresIn: 604800,
    };
    mockedRequest.mockResolvedValueOnce(mockResp);

    const data: LoginReq = { username: 'platform_admin', password: '123456' };
    const result = await authService.personLogin(data);

    expect(result).toBe(mockResp);
    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'POST',
      url: '/api/auth/person-login',
      data,
    });
  });

  it('phoneLogin calls POST /api/auth/phone-login and returns LoginResp', async () => {
    const mockResp: LoginResp = {
      accessToken: 'phone-access',
      refreshToken: 'phone-refresh',
      accessTokenExpiresIn: 7200,
      refreshTokenExpiresIn: 604800,
    };
    mockedRequest.mockResolvedValueOnce(mockResp);

    const data: PhoneLoginReq = { phone: '13800000000', code: '1234' };
    const result = await authService.phoneLogin(data);

    expect(result).toBe(mockResp);
    expect(result.accessToken).toBe('phone-access');
    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'POST',
      url: '/api/auth/phone-login',
      data,
    });
  });

  it('emailLogin calls POST /api/auth/email-login and returns LoginResp', async () => {
    const mockResp: LoginResp = {
      accessToken: 'email-access',
      refreshToken: 'email-refresh',
      accessTokenExpiresIn: 7200,
      refreshTokenExpiresIn: 604800,
    };
    mockedRequest.mockResolvedValueOnce(mockResp);

    const data: EmailLoginReq = { email: 'a@b.com', code: '5678' };
    const result = await authService.emailLogin(data);

    expect(result).toBe(mockResp);
    expect(result.accessToken).toBe('email-access');
    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'POST',
      url: '/api/auth/email-login',
      data,
    });
  });

  it('register sends the target in the body with global credentials, not in a tenant header', async () => {
    mockedRequest.mockResolvedValueOnce(undefined);

    const data: RegisterReq = {
      platformUsername: 'newuser',
      platformDisplayName: 'New User',
      platformPassword: 'global-password',
      tenantCode: 'acme',
    };
    await authService.register(data);

    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'POST',
      url: '/api/auth/register',
      data,
      _nebulaAnonymous: true,
      _nebulaSkipAuthRefresh: true,
    });
  });

  it('sendPhoneCode calls POST /api/auth/send-phone-code with phone', async () => {
    mockedRequest.mockResolvedValueOnce(undefined);

    const data: SendPhoneCodeReq = { phone: '13800000000' };
    await authService.sendPhoneCode(data);

    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'POST',
      url: '/api/auth/send-phone-code',
      data,
    });
  });

  it('sendEmailCode calls POST /api/auth/send-email-code with email', async () => {
    mockedRequest.mockResolvedValueOnce(undefined);

    const data: SendEmailCodeReq = { email: 'a@b.com' };
    await authService.sendEmailCode(data);

    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'POST',
      url: '/api/auth/send-email-code',
      data,
    });
  });

  it('sendForgotPasswordCode calls POST /api/auth/forgot-password/send-code with identity', async () => {
    mockedRequest.mockResolvedValueOnce(undefined);

    const data: ForgotPasswordSendCodeReq = { identity: 'alice@example.com' };
    await authService.sendForgotPasswordCode(data);

    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'POST',
      url: '/api/auth/forgot-password/send-code',
      data,
      _nebulaAnonymous: true,
      _nebulaSkipAuthRefresh: true,
    });
  });

  it('verifyForgotPasswordCode calls POST /api/auth/forgot-password/verify-code and returns change token', async () => {
    const mockResp: ForgotPasswordVerifyCodeResp = {
      passwordChangeToken: 'change-token-1',
      expiresInSeconds: 600,
    };
    mockedRequest.mockResolvedValueOnce(mockResp);

    const data: ForgotPasswordVerifyCodeReq = { identity: 'alice@example.com', code: '123456' };
    const result = await authService.verifyForgotPasswordCode(data);

    expect(result).toBe(mockResp);
    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'POST',
      url: '/api/auth/forgot-password/verify-code',
      data,
      _nebulaAnonymous: true,
      _nebulaSkipAuthRefresh: true,
    });
  });

  it('changeForgottenPassword calls POST /api/auth/forgot-password/change with password change token', async () => {
    mockedRequest.mockResolvedValueOnce({ flowStatus: 'RESET_COMPLETE' });

    const data: ForgotPasswordChangeReq = { passwordChangeToken: 'change-token-1', newPassword: 'newSecret' };
    await expect(authService.changeForgottenPassword(data)).resolves.toEqual({ flowStatus: 'RESET_COMPLETE' });

    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'POST',
      url: '/api/auth/forgot-password/change',
      data,
      _nebulaAnonymous: true,
      _nebulaSkipAuthRefresh: true,
    });
  });

  it('refreshToken calls POST /api/auth/refresh with skip auth refresh flag', async () => {
    const mockResp: LoginResp = {
      accessToken: 'new-access',
      refreshToken: 'new-refresh',
      accessTokenExpiresIn: 7200,
      refreshTokenExpiresIn: 604800,
    };
    mockedRequest.mockResolvedValueOnce(mockResp);

    const data: RefreshTokenReq = { refreshToken: 'old-rt' };
    const result = await authService.refreshToken(data);

    expect(result).toBe(mockResp);
    expect(result.accessToken).toBe('new-access');
    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'POST',
      url: '/api/auth/refresh',
      data,
      _nebulaSkipAuthRefresh: true,
    });
  });

  it('logout calls POST /api/auth/logout', async () => {
    mockedRequest.mockResolvedValueOnce(undefined);

    await authService.logout();

    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'POST',
      url: '/api/auth/logout',
    });
  });

  it('getCurrentUser calls GET /api/auth/current-user', async () => {
    const mockResp: CurrentUserResp = {
      id: '1',
      nickname: 'Admin',
      roleCodeList: ['admin'],
      permissionCodeList: ['read'],
    };
    mockedRequest.mockResolvedValueOnce(mockResp);

    const result = await authService.getCurrentUser();

    expect(result).toBe(mockResp);
    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'GET',
      url: '/api/auth/current-user',
    });
  });

  it('prepareGitHubRedirect calls POST /api/auth/github/redirect/prepare with redirectAfterLogin body', async () => {
    const mockResp: GitHubRedirectPrepareResp = {
      loginId: 'redirect-login-id',
      state: 'redirect-state',
      status: 'WAITING',
      authorizeUrl: 'https://github.com/login/oauth/authorize?state=redirect-state',
    };
    mockedRequest.mockResolvedValueOnce(mockResp);

    const result = await authService.prepareGitHubRedirect({ scope: 'PLATFORM', tenantCode: 'acme', redirectAfterLogin: '/workspace' });

    expect(result).toBe(mockResp);
    expect(result.authorizeUrl).toContain('redirect-state');
    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'POST',
      url: '/api/auth/github/redirect/prepare',
      data: { scope: 'PLATFORM', tenantCode: 'acme', redirectAfterLogin: '/workspace' },
      _nebulaAnonymous: true,
    });
  });

  it('getGitHubLoginStatus calls GET /api/auth/github/status with loginId param', async () => {
    const mockResp: GitHubLoginStatusResp = {
      loginId: 'test-login-id',
      status: 'SUCCESS',
      state: 'state-value',
      loginResult: {
        accessToken: 'github-access',
        refreshToken: 'github-refresh',
        accessTokenExpiresIn: 7200,
        refreshTokenExpiresIn: 604800,
      },
      returnPath: '/dashboard',
    };
    mockedRequest.mockResolvedValueOnce(mockResp);

    const result = await authService.getGitHubLoginStatus('test-login-id', 'github-poll-token');

    expect(result).toBe(mockResp);
    expect(result.loginResult?.accessToken).toBe('github-access');
    expect(result.loginId).toBe('test-login-id');
    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'GET',
      url: '/api/auth/github/status',
      params: { loginId: 'test-login-id' },
      headers: { 'X-OAuth2-Poll-Token': 'github-poll-token' },
      _nebulaAnonymous: true,
    });
  });

  it('prepareOidcRedirect calls POST /api/auth/oidc/redirect/prepare with enterprise scope', async () => {
    const mockResp: GitHubRedirectPrepareResp = {
      loginId: 'oidc-login-id',
      state: 'oidc-state',
      status: 'WAITING',
      authorizeUrl: 'https://idp.example.com/authorize?state=oidc-state',
      pollToken: 'oidc-poll-token',
    };
    mockedRequest.mockResolvedValueOnce(mockResp);

    await expect(authService.prepareOidcRedirect!({
      scope: 'ENTERPRISE', tenantCode: 'acme', redirectAfterLogin: '/workspace',
    })).resolves.toBe(mockResp);

    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'POST',
      url: '/api/auth/oidc/redirect/prepare',
      data: { scope: 'ENTERPRISE', tenantCode: 'acme', redirectAfterLogin: '/workspace' },
      _nebulaAnonymous: true,
    });
  });

  it('getOidcLoginStatus passes the polling credential only as an anonymous request header', async () => {
    mockedRequest.mockResolvedValueOnce({ loginId: 'oidc-login-id', status: 'WAITING', state: 'oidc-state' });

    await authService.getOidcLoginStatus!('oidc-login-id', 'oidc-poll-token');

    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'GET',
      url: '/api/auth/oidc/status',
      params: { loginId: 'oidc-login-id' },
      headers: { 'X-OAuth2-Poll-Token': 'oidc-poll-token' },
      _nebulaAnonymous: true,
    });
  });

  it('passes the WeChat polling credential only as an anonymous request header', async () => {
    mockedRequest.mockResolvedValueOnce({ loginId: 'wechat-login', status: 'WAITING' });

    await authService.getWechatWebLoginStatus('wechat-login', 'wechat-poll-token');

    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'GET',
      url: '/api/auth/wechat/web/status',
      params: { loginId: 'wechat-login' },
      headers: { 'X-OAuth2-Poll-Token': 'wechat-poll-token' },
      _nebulaAnonymous: true,
    });
  });

  it('completeGitHubRedirectCallback calls POST /api/auth/github/redirect/callback without token fields', async () => {
    const mockResp: GitHubCallbackResp = {
      loginId: 'redirect-login-id',
      status: 'SUCCESS',
      returnPath: '/workspace',
    };
    mockedRequest.mockResolvedValueOnce(mockResp);

    const result = await authService.completeGitHubRedirectCallback({ code: 'github-code', state: 'redirect-state' });

    expect(result).toBe(mockResp);
    expect(result.returnPath).toBe('/workspace');
    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'POST',
      url: '/api/auth/github/redirect/callback',
      data: { code: 'github-code', state: 'redirect-state' },
      _nebulaAnonymous: true,
    });
  });
});
