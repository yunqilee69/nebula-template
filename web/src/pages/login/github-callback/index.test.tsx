import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { AuthService } from '@/api/auth';
import { NebulaProvider } from '@/providers/nebula-provider';
import { useAuthStore } from '@/stores/auth-store';
import type { CurrentUserResp, GitHubLoginStatusResp, TenantInvitation } from '@/types/auth';
import { readTenantSelection } from '@/utils/auth/tenant-selection';
import { clearAuthTokens, saveAuthTokens } from '@/utils/auth/token-session';
import { GitHubCallbackPage } from './index';

const tokenSessionState = vi.hoisted(() => ({ revision: 0 }));
const clearAuthTokensMock = vi.hoisted(() => vi.fn());

vi.mock('@/utils/auth/token-session', () => ({
  saveAuthTokens: vi.fn(() => { tokenSessionState.revision += 1; }),
  getStoredAccessToken: vi.fn(() => null),
  getStoredRefreshToken: vi.fn(() => null),
  captureAuthTokenSnapshot: vi.fn(() => ({ revision: tokenSessionState.revision, sessionId: String(tokenSessionState.revision) })),
  clearAuthTokens: clearAuthTokensMock,
  clearAuthTokensIfCurrent: vi.fn((snapshot: { revision: number }) => {
    if (snapshot.revision !== tokenSessionState.revision) return false;
    clearAuthTokensMock();
    tokenSessionState.revision += 1;
    return true;
  }),
}));

function createMockAuthService(partial?: Partial<AuthService>): AuthService {
  return {
    unifiedCredentials: partial?.unifiedCredentials,
    getAuthConfig: partial?.getAuthConfig ?? vi.fn(),
    getInit: partial?.getInit ?? vi.fn(),
    login: partial?.login ?? vi.fn(),
    personLogin: partial?.personLogin ?? vi.fn(),
    acceptInvitationForPerson: partial?.acceptInvitationForPerson,
    phoneLogin: partial?.phoneLogin ?? vi.fn(),
    emailLogin: partial?.emailLogin ?? vi.fn(),
    register: partial?.register ?? vi.fn(),
    sendPhoneCode: partial?.sendPhoneCode ?? vi.fn(),
    sendEmailCode: partial?.sendEmailCode ?? vi.fn(),
    sendForgotPasswordCode: partial?.sendForgotPasswordCode ?? vi.fn(),
    verifyForgotPasswordCode: partial?.verifyForgotPasswordCode ?? vi.fn(),
    changeForgottenPassword: partial?.changeForgottenPassword ?? vi.fn(),
    refreshToken: partial?.refreshToken ?? vi.fn(),
    logout: partial?.logout ?? vi.fn(),
    getCurrentUser: partial?.getCurrentUser ?? vi.fn(),
    prepareGitHubRedirect: partial?.prepareGitHubRedirect ?? vi.fn(),
    getGitHubLoginStatus: partial?.getGitHubLoginStatus ?? vi.fn(),
    prepareOidcRedirect: partial?.prepareOidcRedirect ?? vi.fn(),
    getOidcLoginStatus: partial?.getOidcLoginStatus ?? vi.fn(),
    completeGitHubRedirectCallback: partial?.completeGitHubRedirectCallback ?? vi.fn(),
    prepareWechatWebRedirect: partial?.prepareWechatWebRedirect ?? vi.fn(),
    getWechatWebLoginStatus: partial?.getWechatWebLoginStatus ?? vi.fn(),
    completeWechatWebCallback: partial?.completeWechatWebCallback ?? vi.fn(),
    claimWechatWebToken: partial?.claimWechatWebToken ?? vi.fn(),
  };
}

function TenantSelectionProbe() {
  const location = useLocation();
  const selection = readTenantSelection(location.state?.key);
  return <div>{selection?.persist === false ? 'Session-only tenant selection' : 'Unexpected selection'}</div>;
}

function renderCallbackPage(initialEntry: string, authService: AuthService, onLoginSuccess?: Mock, provider: 'github' | 'oidc' = 'github') {
  const callbackPath = provider === 'oidc' ? '/login/oidc-callback' : '/login/github-callback';
  const page = (service: AuthService, callback = onLoginSuccess, loginPath = '/login') => (
    <StrictMode><MemoryRouter initialEntries={[initialEntry]}>
      <NebulaProvider loginBadge={{ authService: service, onLoginSuccess: callback, loginPath }}>
        <Routes>
          <Route path="/login" element={<div>Start a new login</div>} />
          <Route path="/auth/sign-in" element={<div>Embedded login entry</div>} />
          <Route path={callbackPath} element={<GitHubCallbackPage provider={provider} />} />
          <Route path="/login/tenant-selection" element={<TenantSelectionProbe />} />
          <Route path="/dashboard" element={<div>Dashboard Home</div>} />
          <Route path="/" element={<div>Workspace Home</div>} />
        </Routes>
      </NebulaProvider>
    </MemoryRouter></StrictMode>
  );
  const view = render(page(authService));
  return {
    replaceAuthService: (service: AuthService) => view.rerender(page(service)),
    replaceLoginSuccess: (callback: Mock) => view.rerender(page(authService, callback)),
    rerenderWithLoginPath: (loginPath: string) => view.rerender(page(authService, onLoginSuccess, loginPath)),
    unmount: view.unmount,
  };
}

describe('GitHubCallbackPage', () => {
  afterEach(() => {
    vi.mocked(saveAuthTokens).mockClear();
    vi.mocked(clearAuthTokens).mockClear();
    tokenSessionState.revision = 0;
    useAuthStore.getState().clearUser();
    sessionStorage.clear();
  });

  it('accepts a manual invitation from a restricted GitHub result without initializing a business session', async () => {
    const user = userEvent.setup();
    const acceptInvitationForPerson = vi.fn().mockResolvedValue({ id: 'invite-1', tenantId: 'tenant-1', status: 'ACCEPTED' });
    sessionStorage.setItem('nebula-web.github-poll:callback-login', JSON.stringify({ pollToken: 'browser-poll', persist: true }));
    const authService = createMockAuthService({
      unifiedCredentials: true,
      getGitHubLoginStatus: vi.fn().mockResolvedValue({ status: 'SUCCESS', loginResult: {
        flowStatus: 'ACCOUNT_ONLY', accessToken: 'restricted-access', refreshToken: 'restricted-refresh',
      } }),
      acceptInvitationForPerson,
    });
    const onLoginSuccess = vi.fn();

    renderCallbackPage('/login/github-callback?loginId=callback-login&token=not-a-manual-token', authService, onLoginSuccess);

    expect(await screen.findByText('个人账号已验证')).toBeInTheDocument();
    expect(authService.getGitHubLoginStatus).toHaveBeenCalledWith('callback-login', 'browser-poll');
    expect(authService.getGitHubLoginStatus).toHaveBeenCalledOnce();
    expect(sessionStorage.getItem('nebula-web.github-poll:callback-login')).toBeNull();
    const tokenField = screen.getByLabelText('邀请令牌');
    expect(tokenField).toHaveValue('');
    expect(saveAuthTokens).not.toHaveBeenCalled();
    await user.type(tokenField, '  manual-invitation  ');
    await user.click(screen.getByRole('button', { name: /接受邀请/ }));

    expect(acceptInvitationForPerson).toHaveBeenCalledExactlyOnceWith('restricted-access', 'manual-invitation');
    expect(await screen.findByText('邀请已接受')).toBeInTheDocument();
    expect(screen.queryByLabelText('邀请令牌')).not.toBeInTheDocument();
    expect(saveAuthTokens).not.toHaveBeenCalled();
    expect(authService.getCurrentUser).not.toHaveBeenCalled();
    expect(onLoginSuccess).not.toHaveBeenCalled();
    expect(useAuthStore.getState().user).toBeNull();

    await user.click(screen.getByRole('button', { name: /返回登录/ }));
    expect(await screen.findByText('Start a new login')).toBeInTheDocument();
  });

  it('keeps an account-only GitHub invitation active when the host refreshes its success callback', async () => {
    sessionStorage.setItem('nebula-web.github-poll:callback-login', JSON.stringify({ pollToken: 'browser-poll', persist: true }));
    const acceptInvitationForPerson = vi.fn().mockResolvedValue({ id: 'invite-1', tenantId: 'tenant-1', status: 'ACCEPTED' });
    const authService = createMockAuthService({
      unifiedCredentials: true,
      getGitHubLoginStatus: vi.fn().mockResolvedValue({ status: 'SUCCESS', loginResult: {
        flowStatus: 'ACCOUNT_ONLY', accessToken: 'restricted-access', refreshToken: 'restricted-refresh',
      } }),
      acceptInvitationForPerson,
    });
    const view = renderCallbackPage('/login/github-callback?loginId=callback-login', authService);
    expect(await screen.findByLabelText('邀请令牌')).toBeInTheDocument();

    view.replaceLoginSuccess(vi.fn());

    expect(await screen.findByLabelText('邀请令牌')).toBeInTheDocument();
    expect(authService.getGitHubLoginStatus).toHaveBeenCalledOnce();
  });

  it('returns an accepted GitHub invitation to the configured host login path', async () => {
    sessionStorage.setItem('nebula-web.github-poll:callback-login', JSON.stringify({ pollToken: 'browser-poll', persist: true }));
    const user = userEvent.setup();
    const authService = createMockAuthService({
      unifiedCredentials: true,
      getGitHubLoginStatus: vi.fn().mockResolvedValue({ status: 'SUCCESS', returnPath: '/dashboard', loginResult: {
        flowStatus: 'ACCOUNT_ONLY', accessToken: 'restricted-access', refreshToken: 'restricted-refresh',
      } }),
      acceptInvitationForPerson: vi.fn().mockResolvedValue({ id: 'invite-1', tenantId: 'tenant-1', status: 'ACCEPTED' }),
    });
    const view = renderCallbackPage('/login/github-callback?loginId=callback-login', authService);
    await user.type(await screen.findByLabelText('邀请令牌'), 'manual-invitation');
    await user.click(screen.getByRole('button', { name: /接受邀请/ }));
    expect(await screen.findByText('邀请已接受')).toBeInTheDocument();

    view.rerenderWithLoginPath('/auth/sign-in');
    await user.click(screen.getByRole('button', { name: /返回登录/ }));

    expect(await screen.findByText('Embedded login entry')).toBeInTheDocument();
  });

  it('keeps the invitation retryable after a failed acceptance', async () => {
    const user = userEvent.setup();
    const acceptInvitationForPerson = vi.fn()
      .mockRejectedValueOnce(new Error('echo: invalid-invitation'))
      .mockResolvedValueOnce({ id: 'invite-1', tenantId: 'tenant-1', status: 'ACCEPTED' });
    const authService = createMockAuthService({
      acceptInvitationForPerson,
      getGitHubLoginStatus: vi.fn().mockResolvedValue({ status: 'SUCCESS', loginResult: {
        flowStatus: 'ACCOUNT_ONLY', accessToken: 'restricted-access', refreshToken: 'restricted-refresh',
      } }),
    });
    renderCallbackPage('/login/github-callback?loginId=callback-login', authService);
    const tokenField = await screen.findByLabelText('邀请令牌');
    await user.type(tokenField, 'invalid-invitation');
    await user.click(screen.getByRole('button', { name: /接受邀请/ }));

    expect(await screen.findByText('无法接受邀请')).toBeInTheDocument();
    expect(screen.queryByText(/invalid-invitation/)).not.toBeInTheDocument();
    expect(tokenField).toBeEnabled();
    expect(tokenField).toHaveValue('invalid-invitation');
    await user.clear(tokenField);
    await user.type(tokenField, 'second-invitation');
    await user.click(screen.getByRole('button', { name: /接受邀请/ }));

    expect(acceptInvitationForPerson).toHaveBeenNthCalledWith(2, 'restricted-access', 'second-invitation');
    expect(await screen.findByText('邀请已接受')).toBeInTheDocument();
    expect(saveAuthTokens).not.toHaveBeenCalled();
  });

  it('does not offer invitation acceptance for an incomplete restricted result', async () => {
    const acceptInvitationForPerson = vi.fn();
    const authService = createMockAuthService({
      acceptInvitationForPerson,
      getGitHubLoginStatus: vi.fn().mockResolvedValue({ status: 'SUCCESS', loginResult: {
        flowStatus: 'ACCOUNT_ONLY', accessToken: 'restricted-access', refreshToken: '   ',
      } }),
    });

    renderCallbackPage('/login/github-callback?loginId=callback-login', authService);

    expect(await screen.findByTestId('github-callback-error')).toHaveTextContent('登录结果无效');
    expect(screen.queryByLabelText('邀请令牌')).not.toBeInTheDocument();
    expect(acceptInvitationForPerson).not.toHaveBeenCalled();
    expect(saveAuthTokens).not.toHaveBeenCalled();
    expect(authService.getCurrentUser).not.toHaveBeenCalled();
  });

  it('discards the old invitation flow when the auth service is replaced during acceptance', async () => {
    const user = userEvent.setup();
    let resolveInvitation!: (invitation: TenantInvitation) => void;
    const originalAccept = vi.fn().mockReturnValue(new Promise<TenantInvitation>((resolve) => { resolveInvitation = resolve; }));
    const originalService = createMockAuthService({
      acceptInvitationForPerson: originalAccept,
      getGitHubLoginStatus: vi.fn().mockResolvedValue({ status: 'SUCCESS', loginResult: {
        flowStatus: 'ACCOUNT_ONLY', accessToken: 'old-access', refreshToken: 'old-refresh',
      } }),
    });
    let resolveReplacement!: (result: GitHubLoginStatusResp) => void;
    const replacementAccept = vi.fn().mockResolvedValue({ id: 'invite-2', tenantId: 'tenant-2', status: 'ACCEPTED' });
    const replacementService = createMockAuthService({
      acceptInvitationForPerson: replacementAccept,
      getGitHubLoginStatus: vi.fn().mockReturnValue(new Promise<GitHubLoginStatusResp>((resolve) => { resolveReplacement = resolve; })),
    });
    const view = renderCallbackPage('/login/github-callback?loginId=callback-login', originalService);
    await user.type(await screen.findByLabelText('邀请令牌'), 'old-invitation');
    await user.click(screen.getByRole('button', { name: /接受邀请/ }));
    expect(originalAccept).toHaveBeenCalledExactlyOnceWith('old-access', 'old-invitation');

    view.replaceAuthService(replacementService);
    await waitFor(() => expect(replacementService.getGitHubLoginStatus).toHaveBeenCalledOnce());
    await act(async () => resolveInvitation({ id: 'invite-1', tenantId: 'tenant-1', status: 'ACCEPTED' }));

    expect(screen.queryByText('邀请已接受')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('邀请令牌')).not.toBeInTheDocument();
    expect(replacementAccept).not.toHaveBeenCalled();

    await act(async () => resolveReplacement({ loginId: 'callback-login', state: 'callback-state', status: 'SUCCESS', loginResult: {
      flowStatus: 'ACCOUNT_ONLY', accessToken: 'new-access', refreshToken: 'new-refresh',
    } }));
    const tokenField = await screen.findByLabelText('邀请令牌');
    expect(tokenField).toHaveValue('');
    await user.type(tokenField, 'new-invitation');
    await user.click(screen.getByRole('button', { name: /接受邀请/ }));
    expect(replacementAccept).toHaveBeenCalledExactlyOnceWith('new-access', 'new-invitation');
    expect(await screen.findByText('邀请已接受')).toBeInTheDocument();
    expect(saveAuthTokens).not.toHaveBeenCalled();
  });

  it('ignores a late restricted result from a replaced auth service', async () => {
    let resolveOriginal!: (result: GitHubLoginStatusResp) => void;
    const originalService = createMockAuthService({
      acceptInvitationForPerson: vi.fn(),
      getGitHubLoginStatus: vi.fn().mockReturnValue(new Promise<GitHubLoginStatusResp>((resolve) => { resolveOriginal = resolve; })),
    });
    const replacementService = createMockAuthService({
      acceptInvitationForPerson: vi.fn(),
      getGitHubLoginStatus: vi.fn().mockResolvedValue({ loginId: 'callback-login', status: 'EXPIRED' }),
    });
    const view = renderCallbackPage('/login/github-callback?loginId=callback-login', originalService);
    await waitFor(() => expect(originalService.getGitHubLoginStatus).toHaveBeenCalledOnce());
    view.replaceAuthService(replacementService);
    expect(await screen.findByTestId('github-callback-error')).toHaveTextContent('GitHub 登录已过期');

    await act(async () => resolveOriginal({ loginId: 'callback-login', state: 'callback-state', status: 'SUCCESS', loginResult: {
      flowStatus: 'ACCOUNT_ONLY', accessToken: 'old-access', refreshToken: 'old-refresh',
    } }));

    expect(screen.getByTestId('github-callback-error')).toHaveTextContent('GitHub 登录已过期');
    expect(screen.queryByLabelText('邀请令牌')).not.toBeInTheDocument();
    expect(replacementService.acceptInvitationForPerson).not.toHaveBeenCalled();
    expect(saveAuthTokens).not.toHaveBeenCalled();
  });

  it('does not forward a pending unified poll token to a replacement auth service', async () => {
    sessionStorage.setItem('nebula-web.github-poll:callback-login', JSON.stringify({ pollToken: 'private-poll-token', persist: true }));
    let resolveOriginal!: (value: GitHubLoginStatusResp) => void;
    const originalService = createMockAuthService({
      unifiedCredentials: true,
      getGitHubLoginStatus: vi.fn().mockReturnValue(new Promise<GitHubLoginStatusResp>((resolve) => { resolveOriginal = resolve; })),
    });
    const replacementService = createMockAuthService({
      unifiedCredentials: true,
      getGitHubLoginStatus: vi.fn().mockResolvedValue({ status: 'EXPIRED' }),
    });
    const view = renderCallbackPage('/login/github-callback?loginId=callback-login', originalService);
    await waitFor(() => expect(originalService.getGitHubLoginStatus).toHaveBeenCalledWith('callback-login', 'private-poll-token'));

    view.replaceAuthService(replacementService);

    expect(await screen.findByTestId('github-callback-error')).toHaveTextContent('未找到本次 GitHub 登录请求');
    expect(replacementService.getGitHubLoginStatus).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('nebula-web.github-poll:callback-login')).toBeNull();
    await act(async () => resolveOriginal({ loginId: 'callback-login', state: 'callback-state', status: 'EXPIRED' }));
  });

  it('ignores late user initialization from a replaced auth service', async () => {
    let resolveOriginal!: (user: CurrentUserResp) => void;
    const originalUser = vi.fn().mockReturnValue(new Promise<CurrentUserResp>((resolve) => { resolveOriginal = resolve; }));
    const originalService = createMockAuthService({
      getGitHubLoginStatus: vi.fn().mockResolvedValue({ status: 'SUCCESS', returnPath: '/dashboard', loginResult: {
        flowStatus: 'SESSION', accessToken: 'old-session', refreshToken: 'old-session-refresh',
      } }),
      getCurrentUser: originalUser,
    });
    const replacementService = createMockAuthService({
      getGitHubLoginStatus: vi.fn().mockResolvedValue({ status: 'EXPIRED' }),
    });
    const view = renderCallbackPage('/login/github-callback?loginId=callback-login', originalService);
    await waitFor(() => expect(originalUser).toHaveBeenCalledOnce());
    view.replaceAuthService(replacementService);
    expect(await screen.findByTestId('github-callback-error')).toHaveTextContent('GitHub 登录已过期');

    await act(async () => resolveOriginal({
      id: 'old-user', username: 'oldUser', nickname: 'Old User', roleCodeList: [], permissionCodeList: [], orgCodeList: [],
    }));

    expect(useAuthStore.getState().user).toBeNull();
    expect(screen.getByTestId('github-callback-error')).toHaveTextContent('GitHub 登录已过期');
    expect(screen.queryByText('Dashboard Home')).not.toBeInTheDocument();
  });

  it('preserves callback tokens after the host success handler takes over during unmount', async () => {
    let resolveHandler!: () => void;
    const onLoginSuccess = vi.fn(() => new Promise<void>((resolve) => { resolveHandler = resolve; }));
    const authService = createMockAuthService({
      getGitHubLoginStatus: vi.fn().mockResolvedValue({ status: 'SUCCESS', loginResult: {
        flowStatus: 'SESSION', accessToken: 'callback-access', refreshToken: 'callback-refresh',
      } }),
    });
    vi.mocked(clearAuthTokens).mockClear();
    const view = renderCallbackPage('/login/github-callback?loginId=callback-login', authService, onLoginSuccess);
    await waitFor(() => expect(onLoginSuccess).toHaveBeenCalledOnce());

    view.unmount();

    expect(clearAuthTokens).not.toHaveBeenCalled();
    await act(async () => resolveHandler());
    expect(clearAuthTokens).not.toHaveBeenCalled();
  });

  it('rolls back a rejected host handoff after service replacement', async () => {
    let rejectHandler!: (error: Error) => void;
    const onLoginSuccess = vi.fn(() => new Promise<void>((_resolve, reject) => { rejectHandler = reject; }));
    const originalService = createMockAuthService({
      getGitHubLoginStatus: vi.fn().mockResolvedValue({ status: 'SUCCESS', loginResult: {
        flowStatus: 'SESSION', accessToken: 'callback-access', refreshToken: 'callback-refresh',
      } }),
    });
    const replacementService = createMockAuthService({ unifiedCredentials: true, getGitHubLoginStatus: vi.fn().mockResolvedValue({ status: 'EXPIRED' }) });
    const view = renderCallbackPage('/login/github-callback?loginId=callback-login', originalService, onLoginSuccess);
    await waitFor(() => expect(onLoginSuccess).toHaveBeenCalledOnce());

    view.replaceAuthService(replacementService);
    await waitFor(() => expect(screen.getByTestId('github-callback-error')).toHaveTextContent('未找到本次 GitHub 登录请求'));
    expect(replacementService.getGitHubLoginStatus).not.toHaveBeenCalled();
    await act(async () => rejectHandler(new Error('host handoff failed')));

    expect(clearAuthTokens).toHaveBeenCalledOnce();
  });

  it('does not clear a newer token session after callback rollback', async () => {
    const authService = createMockAuthService({
      getGitHubLoginStatus: vi.fn().mockResolvedValue({ status: 'SUCCESS', loginResult: {
        flowStatus: 'SESSION', accessToken: 'callback-access', refreshToken: 'callback-refresh',
      } }),
      getCurrentUser: vi.fn().mockRejectedValue(new Error('initialization failed')),
    });
    const view = renderCallbackPage('/login/github-callback?loginId=callback-login', authService);
    await waitFor(() => expect(clearAuthTokens).toHaveBeenCalledOnce());
    vi.mocked(saveAuthTokens).mockClear();
    vi.mocked(clearAuthTokens).mockClear();
    saveAuthTokens({ accessToken: 'new-access', refreshToken: 'new-refresh' });

    view.unmount();

    expect(clearAuthTokens).not.toHaveBeenCalled();
  });

  it('does not redeem a unified GitHub result without a poll token from this tab', async () => {
    const authService = createMockAuthService({ unifiedCredentials: true });
    renderCallbackPage('/login/github-callback?loginId=callback-login', authService);

    expect(await screen.findByTestId('github-callback-error')).toHaveTextContent('未找到本次 GitHub 登录请求');
    expect(authService.getGitHubLoginStatus).not.toHaveBeenCalled();
  });

  it('carries the remember-login preference into a unified GitHub tenant selection', async () => {
    sessionStorage.setItem('nebula-web.github-poll:callback-login', JSON.stringify({ pollToken: 'browser-poll', persist: false }));
    const authService = createMockAuthService({
      unifiedCredentials: true,
      getGitHubLoginStatus: vi.fn().mockResolvedValue({ status: 'SUCCESS', loginResult: {
        flowStatus: 'TENANT_SELECTION', selectionTicket: 'memory-only-ticket', expiresIn: 60,
        tenants: [{ tenantId: '1', name: 'Acme', code: 'acme' }],
      } }),
    });

    renderCallbackPage('/login/github-callback?loginId=callback-login', authService);

    expect(await screen.findByText('Session-only tenant selection')).toBeInTheDocument();
    expect(authService.getGitHubLoginStatus).toHaveBeenCalledWith('callback-login', 'browser-poll');
    expect(saveAuthTokens).not.toHaveBeenCalled();
    expect(authService.getCurrentUser).not.toHaveBeenCalled();
  });

  it('claims a successful login result, saves tokens, refreshes the current user, and navigates to the server returnPath', async () => {
    const statusResp: GitHubLoginStatusResp = {
      loginId: 'callback-login',
      state: 'callback-state',
      status: 'SUCCESS',
      returnPath: '/dashboard',
      loginResult: {
        accessToken: 'callback-access',
        refreshToken: 'callback-refresh',
        accessTokenExpiresIn: 7200,
        refreshTokenExpiresIn: 604800,
      },
    };
    const authService = createMockAuthService({
      getGitHubLoginStatus: vi.fn().mockResolvedValue(statusResp),
      getCurrentUser: vi.fn().mockResolvedValue({
        id: 'user-1',
        username: 'alice',
        nickname: 'Alice',
        roleCodeList: ['ADMIN'],
        permissionCodeList: ['DASHBOARD:READ'],
        orgCodeList: ['TECH'],
      }),
    });

    renderCallbackPage('/login/github-callback?loginId=callback-login&returnPath=https://evil.example', authService);

    await waitFor(() => {
      expect(authService.getGitHubLoginStatus).toHaveBeenCalledWith('callback-login');
      expect(saveAuthTokens).toHaveBeenCalledWith(statusResp);
      expect(authService.getCurrentUser).toHaveBeenCalledOnce();
    });
    expect(useAuthStore.getState().user).toMatchObject({ id: 'user-1', name: 'Alice' });
    expect(await screen.findByText('Dashboard Home')).toBeInTheDocument();
  });

  it('navigates to the workspace root when the server returnPath points back to the login page', async () => {
    const statusResp: GitHubLoginStatusResp = {
      loginId: 'callback-login',
      state: 'callback-state',
      status: 'SUCCESS',
      returnPath: '/login',
      loginResult: {
        accessToken: 'callback-access',
        refreshToken: 'callback-refresh',
        accessTokenExpiresIn: 7200,
        refreshTokenExpiresIn: 604800,
      },
    };
    const authService = createMockAuthService({
      getGitHubLoginStatus: vi.fn().mockResolvedValue(statusResp),
      getCurrentUser: vi.fn().mockResolvedValue({
        id: 'user-1',
        username: 'alice',
        nickname: 'Alice',
        roleCodeList: ['ADMIN'],
        permissionCodeList: ['DASHBOARD:READ'],
        orgCodeList: ['TECH'],
      }),
    });

    renderCallbackPage('/login/github-callback?loginId=callback-login', authService);

    await waitFor(() => {
      expect(authService.getGitHubLoginStatus).toHaveBeenCalledWith('callback-login');
      expect(saveAuthTokens).toHaveBeenCalledWith(statusResp);
      expect(authService.getCurrentUser).toHaveBeenCalledOnce();
    });
    expect(await screen.findByText('Workspace Home')).toBeInTheDocument();
  });

  it('does not save tokens when loginId is missing', async () => {
    const authService = createMockAuthService();

    renderCallbackPage('/login/github-callback?returnPath=/dashboard', authService);

    expect(await screen.findByTestId('github-callback-error')).toHaveTextContent('GitHub 登录编号缺失，请重新发起登录。');
    expect(authService.getGitHubLoginStatus).not.toHaveBeenCalled();
    expect(saveAuthTokens).not.toHaveBeenCalled();
  });

  it('shows safe callback errors without claiming status or saving tokens', async () => {
    const authService = createMockAuthService();

    renderCallbackPage('/login/github-callback?loginId=callback-login&error=provider_error', authService);

    expect(await screen.findByTestId('github-callback-error')).toHaveTextContent('GitHub 授权失败，请稍后重试。');
    expect(authService.getGitHubLoginStatus).not.toHaveBeenCalled();
    expect(saveAuthTokens).not.toHaveBeenCalled();
  });

  it('shows consumed status as terminal without saving tokens', async () => {
    const authService = createMockAuthService({
      getGitHubLoginStatus: vi.fn().mockResolvedValue({
        loginId: 'callback-login',
        state: 'callback-state',
        status: 'CONSUMED',
      } satisfies GitHubLoginStatusResp),
    });

    renderCallbackPage('/login/github-callback?loginId=callback-login', authService);

    expect(await screen.findByTestId('github-callback-error')).toHaveTextContent('GitHub 登录结果已被领取，请重新发起登录。');
    expect(saveAuthTokens).not.toHaveBeenCalled();
  });

  it('completes enterprise OIDC through its own status API and callback test identifiers', async () => {
    sessionStorage.setItem('nebula-web.github-poll:oidc-login', JSON.stringify({ pollToken: 'oidc-poll', persist: true, tenantCode: 'acme' }));
    const statusResp: GitHubLoginStatusResp = {
      loginId: 'oidc-login', status: 'SUCCESS', state: 'oidc-state', returnPath: '/dashboard',
      loginResult: { accessToken: 'oidc-access', refreshToken: 'oidc-refresh', accessTokenExpiresIn: 7200, refreshTokenExpiresIn: 604800 },
    };
    const getOidcLoginStatus = vi.fn().mockResolvedValue(statusResp);
    const getGitHubLoginStatus = vi.fn();
    const authService = createMockAuthService({
      getOidcLoginStatus,
      getGitHubLoginStatus,
      getCurrentUser: vi.fn().mockResolvedValue({
        id: 'user-1', username: 'alice', nickname: 'Alice',
        roleCodeList: ['ADMIN'], permissionCodeList: ['DASHBOARD:READ'], orgCodeList: ['TECH'],
      }),
    });

    renderCallbackPage('/login/oidc-callback?loginId=oidc-login', authService, undefined, 'oidc');

    await waitFor(() => {
      expect(getOidcLoginStatus).toHaveBeenCalledWith('oidc-login', 'oidc-poll');
      expect(saveAuthTokens).toHaveBeenCalledWith(statusResp, { persist: true });
      expect(authService.getCurrentUser).toHaveBeenCalledOnce();
    });
    expect(getGitHubLoginStatus).not.toHaveBeenCalled();
    expect(await screen.findByText('Dashboard Home')).toBeInTheDocument();
    expect(sessionStorage.getItem('nebula-web.github-poll:oidc-login')).toBeNull();
  });
});
