import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import { NebulaProvider } from '@/providers/nebula-provider';
import { useAuthStore } from '@/stores/auth-store';
import { useTenantBrandStore } from '@/stores/tenant-brand-store';
import type { AuthService } from '@/api/auth';
import type {
  AuthInitResp,
  BuiltInLoginMethodKey,
  LoginResp,
  NebulaExtraLoginBadge,
  NebulaExtraLoginBadgeRenderContext,
  PersonSummary,
  TenantInvitation,
} from '@/types/auth';
import { captureAuthTokenSnapshot, clearAuthTokens, saveAuthTokens } from '@/utils/auth/token-session';
import { clearTenantSelection, readTenantSelection } from '@/utils/auth/tenant-selection';
import { NebulaBusinessError } from '@/request/create-request-client';
import { clearTenantCode, getStoredTenantCode, saveTenantCode } from '@/utils/tenant/tenant-host';
import { LoginPage } from './index';

const redirectToAuthorizeUrlMock = vi.hoisted(() => vi.fn());
const redirectToTenantLoginMock = vi.hoisted(() => vi.fn());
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

vi.mock('./wechat-redirect-navigation', () => ({
  redirectToAuthorizeUrl: redirectToAuthorizeUrlMock,
}));

vi.mock('./tenant-login-navigation', () => ({
  redirectToTenantLogin: redirectToTenantLoginMock,
}));

type AuthServiceTestOverrides = Partial<AuthService> & {
  unifiedCredentials?: true;
  loginConfigLoader?: (tenantCode?: string) => Promise<AuthInitResp>;
};

function createMockAuthService(partial?: AuthServiceTestOverrides): AuthService & { getInit: ReturnType<typeof vi.fn> } {
  const loginConfigLoader = vi.fn(partial?.loginConfigLoader ?? (async () => passwordOnlyConfig));
  const getInit = partial?.getInit ?? vi.fn(async (tenantCode?: string) => {
    return { loginConfig: await loginConfigLoader(tenantCode) };
  });
  const service = {
    unifiedCredentials: partial?.unifiedCredentials,
    acceptInvitationForPerson: partial?.acceptInvitationForPerson,
    getAccountOnlyPerson: partial?.getAccountOnlyPerson,
    setAccountOnlyPassword: partial?.setAccountOnlyPassword,
    getInit,
    resolveTenantLoginEntry: partial && Object.hasOwn(partial, 'resolveTenantLoginEntry')
      ? partial.resolveTenantLoginEntry
      : vi.fn(),
    login: partial?.login ?? vi.fn(),
    personPhoneLogin: partial?.personPhoneLogin,
    personEmailLogin: partial?.personEmailLogin,
    register: partial?.register ?? vi.fn(),
    sendPersonPhoneCode: partial?.sendPersonPhoneCode,
    sendPersonEmailCode: partial?.sendPersonEmailCode,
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
  return service as AuthService & { getInit: ReturnType<typeof vi.fn> };
}

const fullConfig: AuthInitResp = {
  usernameEnabled: true,
  phoneEnabled: true,
  emailEnabled: true,
  usernameRegisterAllowed: true,
  githubEnabled: true,
  phoneSendIntervalSeconds: 60,
  emailSendIntervalSeconds: 60,
};

const passwordOnlyConfig: AuthInitResp = {
  usernameEnabled: true,
  phoneEnabled: false,
  emailEnabled: false,
  usernameRegisterAllowed: true,
};

const loginResp: LoginResp = {
  accessToken: 'test-access-token',
  refreshToken: 'test-refresh-token',
  accessTokenExpiresIn: 7200,
  refreshTokenExpiresIn: 604800,
};

const currentUserResp = {
  id: 'user-1',
  username: 'alice',
  nickname: 'Alice',
  roleCodeList: ['ADMIN'],
  permissionCodeList: ['MENU:dashboard:Allow'],
  orgCodeList: ['TECH'],
  menuList: [
    {
      id: 'dashboard-menu',
      code: 'dashboard',
      name: 'Dashboard',
      path: '/dashboard',
      component: 'DashboardPage',
      status: 1,
    },
  ],
};

function LocationSnapshot() {
  const location = useLocation();

  return (
    <>
      <span data-testid="current-location">{`${location.pathname}${location.search}${location.hash}`}</span>
      <span data-testid="location-state">{location.state ? JSON.stringify(location.state) : ''}</span>
    </>
  );
}

function renderLoginPage(
  overrides: {
    authService?: AuthService;
    onLoginSuccess?: Mock;
    extraLoginBadges?: NebulaExtraLoginBadge[];
    defaultLoginMethods?: BuiltInLoginMethodKey[];
    initialEntry?: string;
  } = {},
) {
  const authService = overrides.authService ?? createMockAuthService();
  const onLoginSuccess = overrides.onLoginSuccess ?? vi.fn();

  return {
    authService,
    onLoginSuccess,
    ...render(
      <MemoryRouter initialEntries={overrides.initialEntry ? [overrides.initialEntry] : undefined}>
        <NebulaProvider
          loginBadge={{
            authService,
            onLoginSuccess,
            extraLoginBadges: overrides.extraLoginBadges,
            defaultLoginMethods: overrides.defaultLoginMethods,
          }}
        >
          <LoginPage />
        </NebulaProvider>
      </MemoryRouter>,
    ),
  };
}

function createPasswordLoginAuthService(): AuthService {
  return createMockAuthService({
    loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
    login: vi.fn().mockResolvedValue(loginResp),
    getCurrentUser: vi.fn().mockResolvedValue(currentUserResp),
  });
}

async function submitPasswordLogin(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await waitFor(() => {
    expect(screen.getByRole('textbox', { name: '用户名' })).toBeInTheDocument();
  });

  await user.type(screen.getByRole('textbox', { name: '用户名' }), 'admin');
  await user.type(screen.getByLabelText('密码'), 'password123');
  await user.click(screen.getByRole('button', { name: /^登\s*录$/ }));
}

function renderPasswordLoginRoutes(initialEntry: string, authService: AuthService) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <NebulaProvider loginBadge={{ authService }}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/login/tenant-selection" element={<LocationSnapshot />} />
          <Route path="/" element={<div>Workspace Home</div>} />
          <Route path="/dashboard" element={<><div>Dashboard Target</div><LocationSnapshot /></>} />
        </Routes>
      </NebulaProvider>
    </MemoryRouter>,
  );
}

describe('LoginPage', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.mocked(saveAuthTokens).mockClear();
    vi.mocked(clearAuthTokens).mockClear();
    tokenSessionState.revision = 0;
    redirectToAuthorizeUrlMock.mockClear();
    redirectToTenantLoginMock.mockClear();
    clearTenantCode();
    window.sessionStorage.clear();
    useTenantBrandStore.setState(useTenantBrandStore.getInitialState());
  });

  it('shows username, phone, and email login tabs with concise labels', async () => {
    const user = userEvent.setup();
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue(fullConfig),
    });

    renderLoginPage({ authService });

    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: '用户名' })).toBeInTheDocument();
    });

    expect(screen.getByLabelText('密码')).toBeInTheDocument();
    expect(screen.queryByText(/当前登录方式/)).not.toBeInTheDocument();
    const usernameTab = screen.getByRole('tab', { name: '用户名' });
    const phoneTab = screen.getByRole('tab', { name: '手机号' });
    const emailTab = screen.getByRole('tab', { name: '邮箱' });
    expect(usernameTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByRole('tab')).toHaveLength(3);
    expect(screen.getByText(/其他登录方式/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'GitHub' }).querySelector('.anticon-github')).toBeInTheDocument();
    const registerButton = screen.getByRole('link', { name: '注册' });
    expect(registerButton).toBeInTheDocument();
    expect(registerButton.parentElement).toHaveStyle({ position: 'absolute' });
    expect(registerButton.compareDocumentPosition(usernameTab) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText('没有账号？')).not.toBeInTheDocument();

    await user.click(phoneTab);

    expect(phoneTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('textbox', { name: '手机号' })).toBeInTheDocument();
    expect(authService.getInit).toHaveBeenCalledOnce();

    await user.click(emailTab);

    expect(screen.getByRole('textbox', { name: '邮箱' })).toBeInTheDocument();
    expect(emailTab).toHaveAttribute('aria-selected', 'true');

    await user.click(usernameTab);
    expect(screen.getByRole('textbox', { name: '用户名' })).toBeInTheDocument();
    expect(usernameTab).toHaveAttribute('aria-selected', 'true');
  });

  it('hides the registration link when the server disables username registration', async () => {
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue({
        ...fullConfig,
        usernameRegisterAllowed: false,
      }),
    });

    renderLoginPage({ authService });

    expect(await screen.findByRole('textbox', { name: '用户名' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '注册' })).not.toBeInTheDocument();
  });

  it('keeps the primary username login form unchanged when the unified methods are absent', async () => {
    const user = userEvent.setup();
    const authService = createPasswordLoginAuthService();
    renderLoginPage({ authService });

    expect(await screen.findByRole('textbox', { name: '用户名' })).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: '用户名' }), 'admin');
    await user.type(screen.getByLabelText('密码'), 'password123');
    await user.click(screen.getByRole('button', { name: /^登\s*录$/ }));

    await waitFor(() => expect(authService.login).toHaveBeenCalledWith({ username: 'admin', password: 'password123' }));
  });

  it('RES-01/02: keeps the main login form free of tenant targeting controls', async () => {
    const user = userEvent.setup();
    const authService = createMockAuthService({
      unifiedCredentials: true,
      loginConfigLoader: vi.fn().mockResolvedValue({ ...passwordOnlyConfig, tenantEnabled: true }),
      login: vi.fn().mockResolvedValue({ ...loginResp, flowStatus: 'SESSION' }),
    });
    renderLoginPage({ authService, initialEntry: '/login' });

    expect(await screen.findByRole('textbox', { name: '用户名' })).toBeInTheDocument();
    expect(screen.queryByLabelText('企业代码（选填）')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '企业登录' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '统一身份登录' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '平台账号登录' })).not.toBeInTheDocument();
    await submitPasswordLogin(user);
    expect(authService.login).toHaveBeenCalledWith({ username: 'admin', password: 'password123' });
  });

  it('RES-05: shows a server-locked target without an editable input', async () => {
    const authService = createMockAuthService({
      unifiedCredentials: true,
      loginConfigLoader: vi.fn().mockResolvedValue({ ...passwordOnlyConfig, tenantEnabled: true, lockedTenantCode: 'acme' }),
    });
    renderLoginPage({ authService, initialEntry: '/login' });

    expect(await screen.findByText('登录企业：acme')).toBeInTheDocument();
    expect(screen.queryByLabelText('企业代码（选填）')).not.toBeInTheDocument();
  });

  it('does not show tenant branding details on the single-tenant login page', async () => {
    renderLoginPage({
      authService: createMockAuthService({
        unifiedCredentials: true,
        loginConfigLoader: vi.fn().mockResolvedValue({
          ...passwordOnlyConfig, tenantEnabled: false, lockedTenantCode: 'default',
        }),
      }),
      initialEntry: '/login',
    });

    expect(await screen.findByRole('textbox', { name: '用户名' })).toBeInTheDocument();
    expect(screen.queryByText('登录企业：default')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '企业登录' })).not.toBeInTheDocument();
  });

  it('shows an enterprise login entry on the bare multi-tenant host without replacing direct login', async () => {
    const user = userEvent.setup();
    renderLoginPage({
      authService: createMockAuthService({
        unifiedCredentials: true,
        loginConfigLoader: vi.fn().mockResolvedValue({ ...passwordOnlyConfig, tenantEnabled: true }),
      }),
      initialEntry: '/login',
    });

    await user.click(await screen.findByRole('button', { name: '企业登录' }));

    expect(await screen.findByRole('heading', { name: '企业登录' })).toBeInTheDocument();
    expect(screen.getByLabelText('企业代码')).toHaveValue('');
    expect(screen.queryByText('输入企业代码，前往企业专属登录页')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '下一步' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: '返回统一登录页' }));
    expect(await screen.findByRole('textbox', { name: '用户名' })).toBeInTheDocument();
    expect(screen.queryByLabelText('企业代码（选填）')).not.toBeInTheDocument();
  });

  it('prompts for an empty enterprise code without calling the resolver', async () => {
    const user = userEvent.setup();
    const resolveTenantLoginEntry = vi.fn();
    renderLoginPage({
      authService: createMockAuthService({
        unifiedCredentials: true,
        loginConfigLoader: vi.fn().mockResolvedValue({ ...passwordOnlyConfig, tenantEnabled: true }),
        resolveTenantLoginEntry,
      }),
      initialEntry: '/login',
    });

    await user.click(await screen.findByRole('button', { name: '企业登录' }));
    await user.click(screen.getByRole('button', { name: '下一步' }));

    expect(await screen.findByText('请输入企业代码。')).toBeInTheDocument();
    expect(resolveTenantLoginEntry).not.toHaveBeenCalled();
  });

  it('does not show the enterprise login entry when the tenant host is locked', async () => {
    renderLoginPage({
      authService: createMockAuthService({
        unifiedCredentials: true,
        loginConfigLoader: vi.fn().mockResolvedValue({
          ...passwordOnlyConfig, tenantEnabled: true, lockedTenantCode: 'acme',
        }),
      }),
      initialEntry: '/login',
    });

    expect(await screen.findByText('登录企业：acme')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '企业登录' })).not.toBeInTheDocument();
  });

  it('validates the normalized enterprise code and waits for the user to open the dedicated login page', async () => {
    const user = userEvent.setup();
    const resolveTenantLoginEntry = vi.fn().mockResolvedValue({
      tenantCode: 'acme',
      tenantName: 'Acme',
      loginUrl: 'https://acme.app.example.com/login',
    });
    renderLoginPage({
      authService: createMockAuthService({
        unifiedCredentials: true,
        loginConfigLoader: vi.fn().mockResolvedValue({ ...passwordOnlyConfig, tenantEnabled: true }),
        resolveTenantLoginEntry,
      }),
      initialEntry: '/login?redirect=%2Fdashboard',
    });

    await user.click(await screen.findByRole('button', { name: '企业登录' }));
    await user.type(await screen.findByLabelText('企业代码'), '  ACME  ');
    await user.click(screen.getByRole('button', { name: '下一步' }));

    const openEntry = await screen.findByRole('button', { name: '前往企业登录页' });
    expect(resolveTenantLoginEntry).toHaveBeenCalledWith('acme');
    expect(getStoredTenantCode()).toBeUndefined();
    expect(redirectToTenantLoginMock).not.toHaveBeenCalled();
    await user.click(openEntry);
    expect(redirectToTenantLoginMock).toHaveBeenCalledWith(
      'https://acme.app.example.com/login?redirect=%2Fdashboard',
    );
  });

  it('shows a not-found error and never redirects for an unknown enterprise code', async () => {
    const code = 'auth.19002';
    const message = '企业代码无效或未启用';
    const user = userEvent.setup();
    const resolveTenantLoginEntry = vi.fn()
      .mockRejectedValueOnce(new NebulaBusinessError(code, message));
    renderLoginPage({
      authService: createMockAuthService({
        unifiedCredentials: true,
        loginConfigLoader: vi.fn().mockResolvedValue({ ...passwordOnlyConfig, tenantEnabled: true }),
        resolveTenantLoginEntry,
      }),
      initialEntry: '/login',
    });

    await user.click(await screen.findByRole('button', { name: '企业登录' }));
    await user.type(await screen.findByLabelText('企业代码'), 'acme');
    await user.click(screen.getByRole('button', { name: '下一步' }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(getStoredTenantCode()).toBeUndefined();
    expect(redirectToTenantLoginMock).not.toHaveBeenCalled();
  });

  it('offers the unified login page when an existing enterprise has no dedicated login domain', async () => {
    const user = userEvent.setup();
    const resolveTenantLoginEntry = vi.fn()
      .mockRejectedValueOnce(new NebulaBusinessError('auth.19035', '该企业暂未配置可用的登录域名，请联系企业管理员'));
    renderLoginPage({
      authService: createMockAuthService({
        unifiedCredentials: true,
        loginConfigLoader: vi.fn().mockResolvedValue({ ...passwordOnlyConfig, tenantEnabled: true }),
        resolveTenantLoginEntry,
      }),
      initialEntry: '/login',
    });

    await user.click(await screen.findByRole('button', { name: '企业登录' }));
    await user.type(await screen.findByLabelText('企业代码'), 'acme');
    await user.click(screen.getByRole('button', { name: '下一步' }));

    expect(await screen.findByText('登录企业：acme')).toBeInTheDocument();
    expect(await screen.findByRole('textbox', { name: '用户名' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '企业登录' })).not.toBeInTheDocument();
    expect(getStoredTenantCode()).toBe('acme');
    expect(redirectToTenantLoginMock).not.toHaveBeenCalled();
  });

  it('resolves a dedicated login entry after aggregate init before returning to unified login', async () => {
    const user = userEvent.setup();
    const getInit = vi.fn(async (tenantCode?: string) => tenantCode
      ? {
          tenant: { code: 'acme', name: 'Acme' },
          loginConfig: { ...passwordOnlyConfig, tenantEnabled: true, lockedTenantCode: 'acme' },
        }
      : { loginConfig: { ...passwordOnlyConfig, tenantEnabled: true } });
    const resolveTenantLoginEntry = vi.fn().mockResolvedValue({
      tenantCode: 'acme',
      tenantName: 'Acme',
      loginUrl: 'https://acme.app.example.com/login',
    });
    const authService = createMockAuthService({
      unifiedCredentials: true, getInit, resolveTenantLoginEntry,
    });
    renderLoginPage({ authService, initialEntry: '/login' });

    await user.click(await screen.findByRole('button', { name: '企业登录' }));
    await user.type(screen.getByLabelText('企业代码'), 'acme');
    await user.click(screen.getByRole('button', { name: '下一步' }));

    expect(await screen.findByRole('button', { name: '前往企业登录页' })).toBeInTheDocument();
    expect(getInit).toHaveBeenNthCalledWith(1, undefined);
    expect(getInit).toHaveBeenNthCalledWith(2, 'acme');
    expect(resolveTenantLoginEntry).toHaveBeenCalledExactlyOnceWith('acme');
  });

  it('uses aggregate init without a resolver and keeps only host-independent branding on the bare host', async () => {
    const user = userEvent.setup();
    const getInit = vi.fn(async (tenantCode?: string) => tenantCode
      ? {
          tenant: {
            code: 'acme',
            name: 'Acme',
            logo: '/api/frontend/brand-assets/logo?v=1',
            branding: {
              loginTitle: 'Welcome to Acme',
              themeColor: '#123456',
              favicon: '/api/frontend/brand-assets/favicon?v=1',
              loginBackground: '/api/frontend/brand-assets/login-background?v=1',
            },
          },
          loginConfig: { ...passwordOnlyConfig, tenantEnabled: true, lockedTenantCode: 'acme' },
        }
      : { loginConfig: { ...passwordOnlyConfig, tenantEnabled: true } });
    const authService = createMockAuthService({
      unifiedCredentials: true, getInit, resolveTenantLoginEntry: undefined,
    });
    renderLoginPage({ authService, initialEntry: '/login' });

    await user.click(await screen.findByRole('button', { name: '企业登录' }));
    await user.type(screen.getByLabelText('企业代码'), 'acme');
    await user.click(screen.getByRole('button', { name: '下一步' }));

    expect(await screen.findByText('登录企业：acme')).toBeInTheDocument();
    expect(getInit).toHaveBeenNthCalledWith(1, undefined);
    expect(getInit).toHaveBeenNthCalledWith(2, 'acme');
    expect(useTenantBrandStore.getState().tenant).toEqual({
      code: 'acme',
      name: 'Acme',
      logo: undefined,
      branding: { loginTitle: 'Welcome to Acme', themeColor: '#123456', favicon: undefined, loginBackground: undefined },
    });
  });

  it('requires revalidation after changing the enterprise code', async () => {
    const user = userEvent.setup();
    const resolveTenantLoginEntry = vi.fn().mockResolvedValue({
      tenantCode: 'acme', loginUrl: 'https://acme.example.com/login',
    });
    renderLoginPage({
      authService: createMockAuthService({
        unifiedCredentials: true,
        loginConfigLoader: vi.fn().mockResolvedValue({ ...passwordOnlyConfig, tenantEnabled: true }),
        resolveTenantLoginEntry,
      }),
      initialEntry: '/login',
    });

    await user.click(await screen.findByRole('button', { name: '企业登录' }));
    await user.type(screen.getByLabelText('企业代码'), 'acme');
    await user.click(screen.getByRole('button', { name: '下一步' }));
    expect(await screen.findByRole('button', { name: '前往企业登录页' })).toBeInTheDocument();

    const input = screen.getByLabelText('企业代码');
    await user.type(input, 'beta');
    expect(screen.queryByRole('button', { name: '前往企业登录页' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '下一步' })).toBeInTheDocument();
  });

  it('revalidates an explicitly selected fallback tenant after remounting the login page', async () => {
    const user = userEvent.setup();
    const loginConfigLoader = vi.fn().mockResolvedValue({
      ...passwordOnlyConfig, tenantEnabled: true,
    });
    const resolveTenantLoginEntry = vi.fn()
      .mockRejectedValue(new NebulaBusinessError('auth.19035', '没有专属登录域名'));
    const login = vi.fn().mockResolvedValue({ ...loginResp, flowStatus: 'SESSION', tenantCode: 'acme' });
    const authService = createMockAuthService({ unifiedCredentials: true, loginConfigLoader, resolveTenantLoginEntry, login });
    const view = renderLoginPage({ authService });
    await user.click(await screen.findByRole('button', { name: '企业登录' }));
    await user.type(await screen.findByLabelText('企业代码'), 'acme');
    await user.click(screen.getByRole('button', { name: '下一步' }));
    expect(await screen.findByText('登录企业：acme')).toBeInTheDocument();

    view.unmount();
    loginConfigLoader.mockClear();
    renderLoginPage({ authService });

    expect(await screen.findByText('登录企业：acme')).toBeInTheDocument();
    expect(loginConfigLoader).toHaveBeenNthCalledWith(1, undefined);
    expect(loginConfigLoader).toHaveBeenNthCalledWith(2, 'acme');
    await submitPasswordLogin(user);
    expect(login).toHaveBeenCalledWith({ username: 'admin', password: 'password123', tenantCode: 'acme' });
  });

  it('does not infer an explicit login target from the legacy tenant cache', async () => {
    saveTenantCode('previous');
    const loginConfigLoader = vi.fn().mockResolvedValue({ ...passwordOnlyConfig, tenantEnabled: true });
    const login = vi.fn().mockResolvedValue({ ...loginResp, flowStatus: 'SESSION' });
    renderLoginPage({ authService: createMockAuthService({ unifiedCredentials: true, loginConfigLoader, login }) });

    await submitPasswordLogin(userEvent.setup());
    expect(loginConfigLoader).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(login).toHaveBeenCalledWith({ username: 'admin', password: 'password123' });
  });

  it('never redirects to a non-http enterprise login URL returned by the server', async () => {
    const user = userEvent.setup();
    const resolveTenantLoginEntry = vi.fn().mockResolvedValue({
      tenantCode: 'acme',
      loginUrl: 'javascript:alert(1)',
    });
    renderLoginPage({
      authService: createMockAuthService({
        unifiedCredentials: true,
        loginConfigLoader: vi.fn().mockResolvedValue({ ...passwordOnlyConfig, tenantEnabled: true }),
        resolveTenantLoginEntry,
      }),
      initialEntry: '/login',
    });

    await user.click(await screen.findByRole('button', { name: '企业登录' }));
    await user.type(await screen.findByLabelText('企业代码'), 'acme');
    await user.click(screen.getByRole('button', { name: '下一步' }));

    expect(await screen.findByText('企业登录地址不可用，请联系企业管理员。')).toBeInTheDocument();
    expect(redirectToTenantLoginMock).not.toHaveBeenCalled();
  });

  it('rejects a session for a different tenant than the locked target', async () => {
    const authService = createMockAuthService({
      unifiedCredentials: true,
      loginConfigLoader: vi.fn().mockResolvedValue({ ...passwordOnlyConfig, tenantEnabled: true, lockedTenantCode: 'acme' }),
      login: vi.fn().mockResolvedValue({ ...loginResp, flowStatus: 'SESSION', tenantCode: 'other' }),
    });
    const { onLoginSuccess } = renderLoginPage({ authService });

    await submitPasswordLogin(userEvent.setup());
    expect(await screen.findByText('登录结果无效，请重新开始登录。')).toBeInTheDocument();
    expect(saveAuthTokens).not.toHaveBeenCalled();
    expect(onLoginSuccess).not.toHaveBeenCalled();
    expect(authService.getCurrentUser).not.toHaveBeenCalled();
  });

  it.each([
    ['ACCOUNT_ONLY', '个人账号已验证'],
    ['PLATFORM_SESSION', '登录结果无效，请重新开始登录。'],
    ['TENANT_SELECTION', '登录结果无效，请重新开始登录。'],
  ])('WEB-04/08: %s without a usable tenant session never writes business tokens', async (flowStatus, feedback) => {
    const authService = createMockAuthService({
      unifiedCredentials: true,
      loginConfigLoader: vi.fn().mockResolvedValue({ ...passwordOnlyConfig, tenantEnabled: true }),
      login: vi.fn().mockResolvedValue({ ...loginResp, flowStatus, platformHandoffTicket: 'obsolete' }),
    });
    const { onLoginSuccess } = renderLoginPage({ authService, initialEntry: '/login' });

    await submitPasswordLogin(userEvent.setup());
    expect(await screen.findByText(feedback)).toBeInTheDocument();
    expect(saveAuthTokens).not.toHaveBeenCalled();
    expect(onLoginSuccess).not.toHaveBeenCalled();
    expect(authService.getCurrentUser).not.toHaveBeenCalled();
  });

  it('sets a first global password in ACCOUNT_ONLY without creating a business session', async () => {
    const user = userEvent.setup();
    const getAccountOnlyPerson = vi.fn().mockResolvedValue({
      id: 'person-1', username: 'alice', status: 'ACTIVE', passwordSet: false,
    } satisfies PersonSummary);
    const setAccountOnlyPassword = vi.fn().mockResolvedValue(undefined);
    const authService = Object.assign(createMockAuthService({
      unifiedCredentials: true,
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
      login: vi.fn().mockResolvedValue({
        flowStatus: 'ACCOUNT_ONLY', accessToken: 'account-only-access', refreshToken: 'account-only-refresh',
      }),
    }), { getAccountOnlyPerson, setAccountOnlyPassword });

    renderLoginPage({ authService });
    await submitPasswordLogin(user);

    expect(await screen.findByText('个人账号资料')).toBeInTheDocument();
    expect(getAccountOnlyPerson).toHaveBeenCalledExactlyOnceWith('account-only-access');
    expect(screen.queryByLabelText('当前密码')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('设置新密码'), 'global-password-2026');
    await user.type(screen.getByLabelText('确认新密码'), 'global-password-2026');
    await user.click(screen.getByRole('button', { name: '设置密码' }));

    expect(setAccountOnlyPassword).toHaveBeenCalledExactlyOnceWith('account-only-access', {
      newPassword: 'global-password-2026',
    });
    expect(await screen.findByRole('textbox', { name: '用户名' })).toBeInTheDocument();
    expect(authService.login).toHaveBeenCalledExactlyOnceWith({ username: 'admin', password: 'password123' });
    expect(saveAuthTokens).not.toHaveBeenCalled();
    expect(authService.getCurrentUser).not.toHaveBeenCalled();
  });

  it('accepts a manually supplied invitation in ACCOUNT_ONLY and returns to a fresh login without creating a session', async () => {
    const user = userEvent.setup();
    const acceptInvitationForPerson = vi.fn().mockResolvedValue({ id: 'invite-1', tenantId: 'tenant-1', status: 'ACCEPTED' });
    const authService = createMockAuthService({
      unifiedCredentials: true,
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
      login: vi.fn().mockResolvedValue({
        flowStatus: 'ACCOUNT_ONLY', accessToken: 'account-only-access', refreshToken: 'account-only-refresh',
      }),
      acceptInvitationForPerson,
    });
    const { onLoginSuccess } = renderLoginPage({ authService, initialEntry: '/login?token=not-a-manual-token' });

    await submitPasswordLogin(user);
    expect(await screen.findByText('个人账号已验证')).toBeInTheDocument();
    expect(screen.getByText(/已激活的非管理员个人账号/)).toBeInTheDocument();
    expect(screen.getByText(/只有 OAuth 绑定.*尚未激活全局凭证/)).toBeInTheDocument();
    expect(screen.getByText(/邀请中的每项联系方式.*已验证的个人邮箱或手机号/)).toBeInTheDocument();
    const tokenField = screen.getByLabelText('邀请令牌');
    expect(tokenField).toHaveValue('');
    expect(tokenField).toHaveAttribute('type', 'password');
    expect(saveAuthTokens).not.toHaveBeenCalled();
    await user.type(tokenField, '  manual-invitation  ');
    await user.click(screen.getByRole('button', { name: /接受邀请/ }));

    expect(acceptInvitationForPerson).toHaveBeenCalledExactlyOnceWith('account-only-access', 'manual-invitation');
    expect(await screen.findByText('邀请已接受')).toBeInTheDocument();
    expect(screen.getByText(/请重新登录.*企业会话/)).toBeInTheDocument();
    expect(screen.getByText(/选择企业/)).toBeInTheDocument();
    expect(screen.queryByLabelText('邀请令牌')).not.toBeInTheDocument();
    expect(saveAuthTokens).not.toHaveBeenCalled();
    expect(onLoginSuccess).not.toHaveBeenCalled();
    expect(authService.getCurrentUser).not.toHaveBeenCalled();
    expect(useAuthStore.getState().user).toBeNull();

    await user.click(screen.getByRole('button', { name: /返回登录/ }));
    expect(await screen.findByRole('textbox', { name: '用户名' })).toHaveValue('');
    expect(authService.login).toHaveBeenCalledTimes(1);
  });

  it('uses an invitation token passed in router state only after ACCOUNT_ONLY login', async () => {
    const user = userEvent.setup();
    const invitationToken = 'controlled-invitation-token';
    const acceptInvitationForPerson = vi.fn().mockResolvedValue({ id: 'invite-1', tenantId: 'tenant-1', status: 'ACCEPTED' });
    const authService = createMockAuthService({
      unifiedCredentials: true,
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
      login: vi.fn().mockResolvedValue({
        flowStatus: 'ACCOUNT_ONLY', accessToken: 'account-only-access', refreshToken: 'account-only-refresh',
      }),
      acceptInvitationForPerson,
    });
    render(
      <MemoryRouter initialEntries={[{ pathname: '/login', state: { invitationToken } }]}>
        <NebulaProvider loginBadge={{ authService }}>
          <LoginPage />
          <LocationSnapshot />
        </NebulaProvider>
      </MemoryRouter>,
    );

    await submitPasswordLogin(user);

    const tokenField = await screen.findByLabelText('邀请令牌');
    expect(tokenField).toHaveValue(invitationToken);
    expect(screen.getByTestId('current-location')).toHaveTextContent('/login');
    expect(screen.getByTestId('current-location')).not.toHaveTextContent(invitationToken);
    await waitFor(() => expect(screen.getByTestId('location-state')).toBeEmptyDOMElement());
    expect(saveAuthTokens).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /接受邀请/ }));

    expect(acceptInvitationForPerson).toHaveBeenCalledExactlyOnceWith('account-only-access', invitationToken);
  });

  it('keeps an invitation handoff eligible for ACCOUNT_ONLY on a locked enterprise login route', async () => {
    const user = userEvent.setup();
    const invitationToken = 'locked-enterprise-invitation';
    const acceptInvitationForPerson = vi.fn().mockResolvedValue({ id: 'invite-1', tenantId: 'tenant-1', status: 'ACCEPTED' });
    const authService = createMockAuthService({
      unifiedCredentials: true,
      loginConfigLoader: vi.fn().mockResolvedValue({ ...passwordOnlyConfig, lockedTenantCode: 'acme' }),
      login: vi.fn().mockResolvedValue({
        flowStatus: 'ACCOUNT_ONLY', accessToken: 'account-only-access', refreshToken: 'account-only-refresh',
      }),
      acceptInvitationForPerson,
    });
    render(
      <MemoryRouter initialEntries={[{ pathname: '/login', state: { invitationToken } }] }>
        <NebulaProvider loginBadge={{ authService }}>
          <LoginPage />
        </NebulaProvider>
      </MemoryRouter>,
    );

    await screen.findByRole('textbox', { name: '用户名' });
    await submitPasswordLogin(user);

    const tokenField = await screen.findByLabelText('邀请令牌');
    expect(tokenField).toHaveValue(invitationToken);
    await user.click(screen.getByRole('button', { name: /接受邀请/ }));

    expect(authService.login).toHaveBeenCalledWith({ username: 'admin', password: 'password123', tenantCode: 'acme' });
    expect(acceptInvitationForPerson).toHaveBeenCalledExactlyOnceWith('account-only-access', invitationToken);
  });

  it('keeps ACCOUNT_ONLY retryable after a rejection without exposing the token or starting a business session', async () => {
    const user = userEvent.setup();
    const acceptInvitationForPerson = vi.fn()
      .mockRejectedValueOnce(new Error('echo: rejected-invitation'))
      .mockResolvedValueOnce({ id: 'invite-1', tenantId: 'tenant-1', status: 'ACCEPTED' });
    const authService = createMockAuthService({
      unifiedCredentials: true,
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
      login: vi.fn().mockResolvedValue({
        flowStatus: 'ACCOUNT_ONLY', accessToken: 'account-only-access', refreshToken: 'account-only-refresh',
      }),
      acceptInvitationForPerson,
    });
    const { onLoginSuccess } = renderLoginPage({ authService });
    await submitPasswordLogin(user);

    const tokenField = await screen.findByLabelText('邀请令牌');
    await user.type(tokenField, 'rejected-invitation');
    await user.click(screen.getByRole('button', { name: /接受邀请/ }));

    expect(await screen.findByText('无法接受邀请')).toBeInTheDocument();
    expect(screen.queryByText(/rejected-invitation/)).not.toBeInTheDocument();
    expect(saveAuthTokens).not.toHaveBeenCalled();
    expect(onLoginSuccess).not.toHaveBeenCalled();
    expect(authService.getCurrentUser).not.toHaveBeenCalled();
    expect(useAuthStore.getState().user).toBeNull();

    await user.clear(tokenField);
    await user.type(tokenField, 'replacement-invitation');
    await user.click(screen.getByRole('button', { name: /接受邀请/ }));

    expect(acceptInvitationForPerson).toHaveBeenNthCalledWith(1, 'account-only-access', 'rejected-invitation');
    expect(acceptInvitationForPerson).toHaveBeenNthCalledWith(2, 'account-only-access', 'replacement-invitation');
    expect(await screen.findByText('邀请已接受')).toBeInTheDocument();
  });

  it('keeps the invitation form open when the service resolves without ACCEPTED status', async () => {
    const user = userEvent.setup();
    const acceptInvitationForPerson = vi.fn().mockResolvedValue({
      id: 'invite-1', tenantId: 'tenant-1', status: 'PENDING',
    });
    const authService = createMockAuthService({
      unifiedCredentials: true,
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
      login: vi.fn().mockResolvedValue({
        flowStatus: 'ACCOUNT_ONLY', accessToken: 'account-only-access', refreshToken: 'account-only-refresh',
      }),
      acceptInvitationForPerson,
    });
    renderLoginPage({ authService });
    await submitPasswordLogin(user);

    const tokenField = await screen.findByLabelText('邀请令牌');
    await user.type(tokenField, 'manual-invitation');
    await user.click(screen.getByRole('button', { name: /接受邀请/ }));

    expect(await screen.findByText('无法接受邀请')).toBeInTheDocument();
    expect(screen.getByLabelText('邀请令牌')).toBeInTheDocument();
    expect(screen.queryByText('邀请已接受')).not.toBeInTheDocument();
    expect(saveAuthTokens).not.toHaveBeenCalled();
  });

  it('does not send the restricted token to a replacement auth service', async () => {
    const user = userEvent.setup();
    const originalAccept = vi.fn().mockResolvedValue({ id: 'invite-1', tenantId: 'tenant-1', status: 'ACCEPTED' });
    const originalService = createMockAuthService({
      unifiedCredentials: true,
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
      login: vi.fn().mockResolvedValue({
        flowStatus: 'ACCOUNT_ONLY', accessToken: 'account-only-access', refreshToken: 'account-only-refresh',
      }),
      acceptInvitationForPerson: originalAccept,
    });
    const replacementAccept = vi.fn();
    const replacementService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
      acceptInvitationForPerson: replacementAccept,
    });
    const view = renderLoginPage({ authService: originalService });
    await submitPasswordLogin(user);

    expect(await screen.findByLabelText('邀请令牌')).toBeInTheDocument();
    view.rerender(
      <MemoryRouter>
        <NebulaProvider loginBadge={{ authService: replacementService }}>
          <LoginPage />
        </NebulaProvider>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByLabelText('邀请令牌')).not.toBeInTheDocument());
    expect(replacementAccept).not.toHaveBeenCalled();
    expect(originalAccept).not.toHaveBeenCalled();
  });

  it('ignores completion of an in-flight invitation when its auth service is replaced', async () => {
    const user = userEvent.setup();
    let resolveAcceptance: ((invitation: TenantInvitation) => void) | undefined;
    const originalAccept = vi.fn().mockImplementation(() => new Promise<TenantInvitation>((resolve) => {
      resolveAcceptance = resolve;
    }));
    const originalService = createMockAuthService({
      unifiedCredentials: true,
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
      login: vi.fn().mockResolvedValue({
        flowStatus: 'ACCOUNT_ONLY', accessToken: 'account-only-access', refreshToken: 'account-only-refresh',
      }),
      acceptInvitationForPerson: originalAccept,
    });
    const replacementAccept = vi.fn();
    const replacementService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
      acceptInvitationForPerson: replacementAccept,
    });
    const view = renderLoginPage({ authService: originalService });
    await submitPasswordLogin(user);
    await user.type(await screen.findByLabelText('邀请令牌'), 'manual-invitation');
    await user.click(screen.getByRole('button', { name: /接受邀请/ }));
    await waitFor(() => expect(originalAccept).toHaveBeenCalledTimes(1));

    view.rerender(
      <MemoryRouter>
        <NebulaProvider loginBadge={{ authService: replacementService }}>
          <LoginPage />
        </NebulaProvider>
      </MemoryRouter>,
    );
    await waitFor(() => expect(replacementService.getInit).toHaveBeenCalled());
    await act(async () => resolveAcceptance?.({ id: 'invite-1', tenantId: 'tenant-1', status: 'ACCEPTED' }));

    expect(await screen.findByRole('textbox', { name: '用户名' })).toBeInTheDocument();
    expect(screen.queryByText('邀请已接受')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('邀请令牌')).not.toBeInTheDocument();
    expect(replacementAccept).not.toHaveBeenCalled();
  });

  it('does not dismiss an in-flight invitation acceptance from the login page', async () => {
    const user = userEvent.setup();
    let resolveAcceptance: ((invitation: TenantInvitation) => void) | undefined;
    const acceptInvitationForPerson = vi.fn().mockImplementation(() => new Promise<TenantInvitation>((resolve) => {
      resolveAcceptance = resolve;
    }));
    const authService = createMockAuthService({
      unifiedCredentials: true,
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
      login: vi.fn().mockResolvedValue({
        flowStatus: 'ACCOUNT_ONLY', accessToken: 'account-only-access', refreshToken: 'account-only-refresh',
      }),
      acceptInvitationForPerson,
    });
    renderLoginPage({ authService });
    await submitPasswordLogin(user);

    await user.type(await screen.findByLabelText('邀请令牌'), 'manual-invitation');
    await user.click(screen.getByRole('button', { name: /接受邀请/ }));

    const returnButton = screen.getByRole('button', { name: /返回登录/ });
    expect(returnButton).toBeDisabled();
    expect(screen.getByLabelText('邀请令牌')).toBeDisabled();
    await act(async () => resolveAcceptance?.({ id: 'invite-1', tenantId: 'tenant-1', status: 'ACCEPTED' }));
    expect(await screen.findByText('邀请已接受')).toBeInTheDocument();
  });

  it('ignores a pending login result from a replaced auth service', async () => {
    const user = userEvent.setup();
    let resolveLogin: ((result: LoginResp) => void) | undefined;
    const loginA = vi.fn().mockImplementation(() => new Promise<LoginResp>((resolve) => {
      resolveLogin = resolve;
    }));
    const serviceA = createMockAuthService({
      unifiedCredentials: true,
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
      login: loginA,
      acceptInvitationForPerson: vi.fn(),
    });
    const serviceB = createMockAuthService({
      unifiedCredentials: true,
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
      login: vi.fn().mockResolvedValue({
        flowStatus: 'ACCOUNT_ONLY', accessToken: 'replacement-access', refreshToken: 'replacement-refresh',
      }),
      acceptInvitationForPerson: vi.fn().mockResolvedValue({ id: 'invite-2', tenantId: 'tenant-2', status: 'ACCEPTED' }),
    });
    const view = renderLoginPage({ authService: serviceA });

    await user.type(await screen.findByRole('textbox', { name: '用户名' }), 'admin');
    await user.type(screen.getByLabelText('密码'), 'password123');
    await user.click(screen.getByRole('button', { name: /^登\s*录$/ }));
    await waitFor(() => expect(loginA).toHaveBeenCalledTimes(1));

    view.rerender(
      <MemoryRouter>
        <NebulaProvider loginBadge={{ authService: serviceB }}>
          <LoginPage />
        </NebulaProvider>
      </MemoryRouter>,
    );
    await waitFor(() => expect(serviceB.getInit).toHaveBeenCalled());
    await act(async () => resolveLogin?.({
      flowStatus: 'ACCOUNT_ONLY', accessToken: 'stale-account-access', refreshToken: 'stale-account-refresh',
    }));

    expect(screen.queryByText('个人账号已验证')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('邀请令牌')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '用户名' })).toBeInTheDocument();
    expect(serviceB.acceptInvitationForPerson).not.toHaveBeenCalled();
    expect(saveAuthTokens).not.toHaveBeenCalled();

    await submitPasswordLogin(user);
    await waitFor(() => expect(serviceB.login).toHaveBeenCalledOnce());
    await user.type(await screen.findByLabelText('邀请令牌'), 'replacement-invitation');
    await user.click(screen.getByRole('button', { name: /接受邀请/ }));
    expect(serviceB.acceptInvitationForPerson).toHaveBeenCalledExactlyOnceWith('replacement-access', 'replacement-invitation');
  });

  it('ignores a session initialization that completes after the authentication service is replaced', async () => {
    const user = userEvent.setup();
    let resolveUser: ((value: typeof currentUserResp) => void) | undefined;
    const staleGetCurrentUser = vi.fn().mockImplementation(() => new Promise<typeof currentUserResp>((resolve) => {
      resolveUser = resolve;
    }));
    const serviceA = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
      login: vi.fn().mockResolvedValue(loginResp),
      getCurrentUser: staleGetCurrentUser,
    });
    const serviceB = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
      login: vi.fn().mockResolvedValue(loginResp),
      getCurrentUser: vi.fn().mockResolvedValue({ ...currentUserResp, id: 'user-b', username: 'bobby' }),
    });
    const view = renderPasswordLoginRoutes('/login?redirect=/dashboard', serviceA);

    await submitPasswordLogin(user);
    await waitFor(() => expect(staleGetCurrentUser).toHaveBeenCalledOnce());
    view.rerender(
      <MemoryRouter initialEntries={['/login?redirect=/dashboard']}>
        <NebulaProvider loginBadge={{ authService: serviceB }}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/dashboard" element={<><div>Dashboard Target</div><LocationSnapshot /></>} />
          </Routes>
        </NebulaProvider>
      </MemoryRouter>,
    );
    await waitFor(() => expect(serviceB.getInit).toHaveBeenCalled());

    await act(async () => resolveUser?.(currentUserResp));

    expect(useAuthStore.getState().user).toBeNull();
    expect(screen.getByRole('textbox', { name: '用户名' })).toBeInTheDocument();
    expect(screen.queryByText('Dashboard Target')).not.toBeInTheDocument();
  });

  it('does not clear a replacement session when stale session initialization rejects', async () => {
    const user = userEvent.setup();
    let rejectUser: ((error: Error) => void) | undefined;
    const staleGetCurrentUser = vi.fn().mockImplementation(() => new Promise<typeof currentUserResp>((_resolve, reject) => {
      rejectUser = reject;
    }));
    const serviceA = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
      login: vi.fn().mockResolvedValue(loginResp),
      getCurrentUser: staleGetCurrentUser,
    });
    const serviceB = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
      login: vi.fn().mockResolvedValue(loginResp),
      getCurrentUser: vi.fn().mockResolvedValue({ ...currentUserResp, id: 'user-b', username: 'bobby' }),
    });
    const view = renderPasswordLoginRoutes('/login', serviceA);

    await submitPasswordLogin(user);
    await waitFor(() => expect(staleGetCurrentUser).toHaveBeenCalledOnce());
    view.rerender(
      <MemoryRouter>
        <NebulaProvider loginBadge={{ authService: serviceB }}>
          <Routes><Route path="/login" element={<LoginPage />} /></Routes>
        </NebulaProvider>
      </MemoryRouter>,
    );
    await submitPasswordLogin(user);
    await waitFor(() => expect(serviceB.getCurrentUser).toHaveBeenCalledOnce());
    vi.mocked(clearAuthTokens).mockClear();

    await act(async () => rejectUser?.(new Error('late failure')));

    expect(vi.mocked(saveAuthTokens).mock.calls).toHaveLength(2);
    expect(useAuthStore.getState().user?.username).toBe('bobby');
    expect(clearAuthTokens).not.toHaveBeenCalled();
    expect(screen.queryByText('无法初始化登录会话，请重新登录。')).not.toBeInTheDocument();
  });

  it('preserves tokens after the host success handler takes over during unmount', async () => {
    const user = userEvent.setup();
    let resolveHandler!: () => void;
    const onLoginSuccess = vi.fn(() => new Promise<void>((resolve) => { resolveHandler = resolve; }));
    const authService = createPasswordLoginAuthService();
    const view = renderLoginPage({ authService, onLoginSuccess });

    await submitPasswordLogin(user);
    await waitFor(() => expect(onLoginSuccess).toHaveBeenCalledOnce());
    view.unmount();

    expect(clearAuthTokens).not.toHaveBeenCalled();
    await act(async () => resolveHandler());
    expect(clearAuthTokens).not.toHaveBeenCalled();
  });

  it.each([false, true])('rolls back only the failed host handoff after unmount (replacement: %s)', async (replace) => {
    const user = userEvent.setup();
    let rejectHost!: (error: Error) => void;
    const onLoginSuccess = vi.fn(() => new Promise<void>((_resolve, reject) => { rejectHost = reject; }));
    const view = renderLoginPage({ authService: createPasswordLoginAuthService(), onLoginSuccess });

    await submitPasswordLogin(user);
    await waitFor(() => expect(onLoginSuccess).toHaveBeenCalledOnce());
    view.unmount();
    expect(clearAuthTokens).not.toHaveBeenCalled();
    if (replace) saveAuthTokens({ accessToken: 'replacement', refreshToken: 'replacement-refresh' });
    await act(async () => rejectHost(new Error('host rejected login')));
    expect(clearAuthTokens).toHaveBeenCalledTimes(replace ? 0 : 1);
  });

  it('does not clear a replacement session when the old host handler later rejects', async () => {
    const user = userEvent.setup();
    let rejectHost!: (error: Error) => void;
    const onLoginSuccess = vi.fn(() => new Promise<void>((_resolve, reject) => { rejectHost = reject; }));
    const serviceA = createPasswordLoginAuthService();
    const serviceB = createPasswordLoginAuthService();
    const view = render(
      <MemoryRouter>
        <NebulaProvider loginBadge={{ authService: serviceA, onLoginSuccess }}>
          <Routes><Route path="/" element={<LoginPage />} /></Routes>
        </NebulaProvider>
      </MemoryRouter>,
    );

    await submitPasswordLogin(user);
    await waitFor(() => expect(onLoginSuccess).toHaveBeenCalledOnce());
    view.rerender(
      <MemoryRouter>
        <NebulaProvider loginBadge={{ authService: serviceB }}>
          <Routes><Route path="/" element={<LoginPage />} /></Routes>
        </NebulaProvider>
      </MemoryRouter>,
    );
    await waitFor(() => expect(serviceB.getInit).toHaveBeenCalled());
    const replacementSession = captureAuthTokenSnapshot();
    saveAuthTokens({ accessToken: 'replacement-access', refreshToken: 'replacement-refresh' });
    const newReplacementSession = captureAuthTokenSnapshot();
    vi.mocked(clearAuthTokens).mockClear();
    await act(async () => rejectHost(new Error('stale host callback rejected')));

    expect(clearAuthTokens).not.toHaveBeenCalled();
    expect(newReplacementSession).not.toEqual(replacementSession);
    expect(screen.getByRole('textbox', { name: '用户名' })).toBeInTheDocument();
  });

  it('does not start GitHub authorization with a replaced authentication service', async () => {
    const user = userEvent.setup();
    let resolvePrepare: ((value: { authorizeUrl: string; loginId: string; pollToken: string }) => void) | undefined;
    const serviceA = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue({ ...fullConfig, tenantEnabled: true }),
      prepareGitHubRedirect: vi.fn().mockImplementation(() => new Promise((resolve) => { resolvePrepare = resolve; })),
    });
    const serviceB = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue({ ...fullConfig, tenantEnabled: true }),
      prepareGitHubRedirect: vi.fn().mockResolvedValue({ authorizeUrl: 'https://github.test/b', loginId: 'b', pollToken: 'b-token' }),
    });
    const view = renderLoginPage({ authService: serviceA });

    await user.click(await screen.findByRole('button', { name: 'GitHub' }));
    await waitFor(() => expect(serviceA.prepareGitHubRedirect).toHaveBeenCalledOnce());
    view.rerender(
      <MemoryRouter>
        <NebulaProvider loginBadge={{ authService: serviceB }}>
          <LoginPage />
        </NebulaProvider>
      </MemoryRouter>,
    );
    await waitFor(() => expect(serviceB.getInit).toHaveBeenCalled());
    await act(async () => resolvePrepare?.({ authorizeUrl: 'https://github.test/a', loginId: 'a', pollToken: 'a-token' }));

    expect(redirectToAuthorizeUrlMock).not.toHaveBeenCalled();
  });

  it('does not submit the previous service tenant target while replacement config is loading', async () => {
    const user = userEvent.setup();
    let resolveConfig: ((value: AuthInitResp) => void) | undefined;
    const serviceA = createMockAuthService({
      unifiedCredentials: true,
      loginConfigLoader: vi.fn().mockResolvedValue({ ...passwordOnlyConfig, tenantEnabled: true, lockedTenantCode: 'alpha' }),
      login: vi.fn().mockResolvedValue({ ...loginResp, flowStatus: 'SESSION', tenantCode: 'alpha' }),
    });
    const serviceB = createMockAuthService({
      unifiedCredentials: true,
      loginConfigLoader: vi.fn().mockImplementation(() => new Promise((resolve) => { resolveConfig = resolve; })),
      login: vi.fn().mockResolvedValue({ ...loginResp, flowStatus: 'SESSION', tenantCode: 'beta' }),
    });
    const view = renderLoginPage({ authService: serviceA });
    expect(await screen.findByText('登录企业：alpha')).toBeInTheDocument();
    view.rerender(
      <MemoryRouter>
        <NebulaProvider loginBadge={{ authService: serviceB }}>
          <LoginPage />
        </NebulaProvider>
      </MemoryRouter>,
    );

    expect(screen.queryByText('登录企业：alpha')).not.toBeInTheDocument();
    await act(async () => resolveConfig?.({ ...passwordOnlyConfig, tenantEnabled: true, lockedTenantCode: 'beta' }));
    expect(await screen.findByText('登录企业：beta')).toBeInTheDocument();
    await submitPasswordLogin(user);

    expect(serviceB.login).toHaveBeenCalledWith({ username: 'admin', password: 'password123', tenantCode: 'beta' });
  });

  it.each([
    { accessToken: undefined, refreshToken: 'account-only-refresh' },
    { accessToken: 'account-only-access', refreshToken: '   ' },
  ])('does not open invitation acceptance for ACCOUNT_ONLY with an invalid token pair', async (tokens) => {
    const authService = createMockAuthService({
      unifiedCredentials: true,
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
      login: vi.fn().mockResolvedValue({ flowStatus: 'ACCOUNT_ONLY', ...tokens }),
      acceptInvitationForPerson: vi.fn(),
    });
    const { onLoginSuccess } = renderLoginPage({ authService });

    await submitPasswordLogin(userEvent.setup());

    expect(await screen.findByText('登录结果无效，请重新开始登录。')).toBeInTheDocument();
    expect(screen.queryByLabelText('邀请令牌')).not.toBeInTheDocument();
    expect(authService.acceptInvitationForPerson).not.toHaveBeenCalled();
    expect(saveAuthTokens).not.toHaveBeenCalled();
    expect(onLoginSuccess).not.toHaveBeenCalled();
    expect(authService.getCurrentUser).not.toHaveBeenCalled();
  });

  it('uses the primary account form for tenant-mode hosts without a separate platform login', async () => {
    const user = userEvent.setup();
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue({ ...passwordOnlyConfig, tenantEnabled: true }),
      login: vi.fn().mockResolvedValue(loginResp),
    });
    const onLoginSuccess = vi.fn();

    renderLoginPage({ authService, onLoginSuccess });

    expect(await screen.findByRole('textbox', { name: '用户名' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '平台账号登录' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: '平台账号登录' })).not.toBeInTheDocument();
    await submitPasswordLogin(user);
    expect(authService.login).toHaveBeenCalledWith({ username: 'admin', password: 'password123' });
    expect(onLoginSuccess).toHaveBeenCalledWith(loginResp);
  });

  it('does not offer platform account login outside tenant mode', async () => {
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
    });

    renderLoginPage({ authService });

    expect(await screen.findByRole('textbox', { name: '用户名' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: '平台账号登录' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '平台账号登录' })).not.toBeInTheDocument();
  });

  const otpTargets = [
    { host: 'single tenant', tenantEnabled: false, lockedTenantCode: undefined },
    { host: 'bare domain', tenantEnabled: true, lockedTenantCode: undefined },
    { host: 'enterprise domain', tenantEnabled: true, lockedTenantCode: 'acme' },
  ];

  it.each(otpTargets)('uses the same person phone OTP target for send and login: $host', async ({ tenantEnabled, lockedTenantCode }) => {
    const user = userEvent.setup();
    const target = lockedTenantCode ? { tenantCode: lockedTenantCode } : {};
    const personPhoneLogin = vi.fn().mockResolvedValue({ ...loginResp, flowStatus: 'SESSION', ...target });
    const sendPersonPhoneCode = vi.fn().mockResolvedValue(undefined);
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue({ ...fullConfig, tenantEnabled, lockedTenantCode }),
      personPhoneLogin,
      sendPersonPhoneCode,
    });

    renderLoginPage({ authService });

    await user.click(await screen.findByRole('tab', { name: '手机号' }));
    await user.type(screen.getByRole('textbox', { name: '手机号' }), '13800000000');
    await user.click(screen.getByRole('button', { name: '发送验证码' }));
    await waitFor(() => {
      expect(sendPersonPhoneCode).toHaveBeenCalledWith({ phone: '13800000000', purpose: 'PERSON_LOGIN', ...target });
    });
    await user.type(screen.getByLabelText('验证码'), '123456');
    await user.click(screen.getByRole('button', { name: /^登\s*录$/ }));

    await waitFor(() => {
      expect(personPhoneLogin).toHaveBeenCalledWith({ phone: '13800000000', code: '123456', ...target });
    });
    expect(saveAuthTokens).toHaveBeenCalledWith(expect.objectContaining({ flowStatus: 'SESSION' }), { persist: true });
  });

  it.each(otpTargets)('uses the same person email OTP target for send and login: $host', async ({ tenantEnabled, lockedTenantCode }) => {
    const user = userEvent.setup();
    const target = lockedTenantCode ? { tenantCode: lockedTenantCode } : {};
    const personEmailLogin = vi.fn().mockResolvedValue({ ...loginResp, flowStatus: 'SESSION', ...target });
    const sendPersonEmailCode = vi.fn().mockResolvedValue(undefined);
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue({ ...fullConfig, tenantEnabled, lockedTenantCode }),
      personEmailLogin,
      sendPersonEmailCode,
    });

    renderLoginPage({ authService });

    await screen.findByRole('textbox', { name: '用户名' });
    await user.click(screen.getByRole('tab', { name: '邮箱' }));
    await user.type(screen.getByRole('textbox', { name: '邮箱' }), 'alice@example.com');
    await user.click(screen.getByRole('button', { name: '发送验证码' }));
    await waitFor(() => {
      expect(sendPersonEmailCode).toHaveBeenCalledWith({ email: 'alice@example.com', purpose: 'PERSON_LOGIN', ...target });
    });
    await user.type(screen.getByLabelText('验证码'), '654321');
    await user.click(screen.getByRole('button', { name: /^登\s*录$/ }));

    await waitFor(() => {
      expect(personEmailLogin).toHaveBeenCalledWith({ email: 'alice@example.com', code: '654321', ...target });
    });
    expect(saveAuthTokens).toHaveBeenCalledWith(expect.objectContaining({ flowStatus: 'SESSION' }), { persist: true });
  });

  it.each(['手机号', '邮箱'])('rejects untagged person OTP results from a custom service: %s', async (channel) => {
    const user = userEvent.setup();
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue({ ...fullConfig, tenantEnabled: true }),
      personPhoneLogin: vi.fn().mockResolvedValue(loginResp), sendPersonPhoneCode: vi.fn(),
      personEmailLogin: vi.fn().mockResolvedValue(loginResp), sendPersonEmailCode: vi.fn(),
    });
    const { onLoginSuccess } = renderLoginPage({ authService });
    await user.click(await screen.findByRole('tab', { name: channel }));
    await user.type(screen.getByRole('textbox', { name: channel }), channel === '手机号' ? '13800000000' : 'alice@example.com');
    await user.type(screen.getByLabelText('验证码'), '123456');
    await user.click(screen.getByRole('button', { name: /^登\s*录$/ }));
    expect(saveAuthTokens).not.toHaveBeenCalled();
    expect(onLoginSuccess).not.toHaveBeenCalled();
    expect(await screen.findByText('登录结果无效，请重新开始登录。')).toBeInTheDocument();
  });

  it.each(['ACCOUNT_ONLY', 'TENANT_SELECTION'])('routes bare-domain person OTP to %s without storing a business session', async (flowStatus) => {
    const user = userEvent.setup();
    const result = flowStatus === 'ACCOUNT_ONLY' ? { ...loginResp, flowStatus } : {
      flowStatus, selectionTicket: 'otp-ticket', expiresIn: 180,
      tenants: [{ tenantId: '1', code: 'acme', name: 'Acme' }, { tenantId: '2', code: 'beta', name: 'Beta' }],
    };
    const authService = createMockAuthService({
      unifiedCredentials: true,
      loginConfigLoader: vi.fn().mockResolvedValue({ ...fullConfig, tenantEnabled: true }),
      personPhoneLogin: vi.fn().mockResolvedValue(result), sendPersonPhoneCode: vi.fn(),
    });
    renderPasswordLoginRoutes('/login', authService);
    await user.click(await screen.findByRole('tab', { name: '手机号' }));
    await user.type(screen.getByRole('textbox', { name: '手机号' }), '13800000000');
    await user.type(screen.getByLabelText('验证码'), '123456');
    await user.click(screen.getByRole('button', { name: /^登\s*录$/ }));
    if (flowStatus === 'ACCOUNT_ONLY') {
      expect(await screen.findByText('个人账号已验证')).toBeInTheDocument();
    } else {
      expect(await screen.findByTestId('current-location')).toHaveTextContent('/login/tenant-selection');
      const state = screen.getByTestId('location-state').textContent ?? '';
      expect(state).not.toContain('otp-ticket');
      const { key } = JSON.parse(state);
      expect(readTenantSelection(key)?.selectionTicket).toBe('otp-ticket');
      clearTenantSelection(key);
    }
    expect(saveAuthTokens).not.toHaveBeenCalled();
    expect(authService.getCurrentUser).not.toHaveBeenCalled();
  });

  it('does not persist tenant person phone login results without a SESSION flow', async () => {
    const user = userEvent.setup();
    const personPhoneLogin = vi.fn().mockResolvedValue({ ...loginResp, flowStatus: 'TENANT_SELECTION' });
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue({ ...fullConfig, tenantEnabled: true }),
      personPhoneLogin,
      sendPersonPhoneCode: vi.fn().mockResolvedValue(undefined),
    });

    renderLoginPage({ authService });

    await user.click(await screen.findByRole('tab', { name: '手机号' }));
    await user.type(screen.getByRole('textbox', { name: '手机号' }), '13800000000');
    await user.type(screen.getByLabelText('验证码'), '123456');
    await user.click(screen.getByRole('button', { name: /^登\s*录$/ }));

    await waitFor(() => {
      expect(personPhoneLogin).toHaveBeenCalledWith({ phone: '13800000000', code: '123456' });
    });
    expect(saveAuthTokens).not.toHaveBeenCalled();
  });

  it('fails closed when person phone OTP APIs are unavailable', async () => {
    const user = userEvent.setup();
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue(fullConfig),
      personPhoneLogin: undefined,
      sendPersonPhoneCode: undefined,
    });

    renderLoginPage({ authService });

    await user.click(await screen.findByRole('tab', { name: '手机号' }));

    expect(screen.getByRole('button', { name: '发送验证码' })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^登\s*录$/ })).toBeDisabled();
    expect(screen.getByText('手机号验证码登录暂不可用，请联系管理员。')).toBeInTheDocument();
  });

  it('renders extra login badges from NebulaProvider loginBadge.extraLoginBadges', async () => {
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
    });

    renderLoginPage({
      authService,
      extraLoginBadges: [
        {
          key: 'sso',
          label: '企业 SSO',
          render: (_ctx: NebulaExtraLoginBadgeRenderContext) => (
            <button type="button">企业 SSO 登录</button>
          ),
        },
      ],
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '企业 SSO' })).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: '企业 SSO' }).querySelector('.anticon-login')).toBeInTheDocument();
  });

  it('shows loading state while config is loading', () => {
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockReturnValue(new Promise(() => {})),
    });

    renderLoginPage({ authService });

    expect(screen.getByText('正在加载登录方式')).toBeInTheDocument();
    expect(screen.queryByText('后端服务未启动')).not.toBeInTheDocument();
  });

  it('shows backend startup hint after three seconds while config is loading', async () => {
    vi.useFakeTimers();
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockReturnValue(new Promise(() => {})),
    });

    renderLoginPage({ authService });

    expect(screen.queryByText('后端服务未启动')).not.toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(3000);
    });

    expect(screen.getByText('后端服务未启动')).toBeInTheDocument();
    expect(screen.getByText('登录初始化接口超过 3 秒未返回，请确认后端服务已启动。')).toBeInTheDocument();
  });

  it('does not show backend startup hint when config loads before three seconds', async () => {
    vi.useFakeTimers();
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockImplementation(
        () => new Promise<AuthInitResp>((resolve) => {
          setTimeout(() => resolve(passwordOnlyConfig), 1000);
        }),
      ),
    });

    renderLoginPage({ authService });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });

    expect(screen.getByRole('textbox', { name: '用户名' })).toBeInTheDocument();
    expect(screen.queryByText('后端服务未启动')).not.toBeInTheDocument();
  });

  it('shows an empty login state instead of requiring authService', async () => {
    render(
      <MemoryRouter>
        <NebulaProvider>
          <LoginPage />
        </NebulaProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/暂无可用登录方式/i)).toBeInTheDocument();
    });
    expect(screen.getByText('当前认证服务未返回可用登录方式，请联系系统管理员检查登录管理配置。')).toBeInTheDocument();
    expect(screen.queryByText(/未配置认证服务/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/NebulaProvider/i)).not.toBeInTheDocument();
  });

  it('renders extra login badges without authService', async () => {
    const user = userEvent.setup();
    const onLoginSuccess = vi.fn();
    const extraResp: LoginResp = {
      accessToken: 'extra-token',
      refreshToken: 'extra-refresh',
      accessTokenExpiresIn: 3600,
      refreshTokenExpiresIn: 86400,
    };

    render(
      <MemoryRouter>
        <NebulaProvider
          loginBadge={{
            onLoginSuccess,
            extraLoginBadges: [
              {
                key: 'sso',
                label: 'SSO',
                render: (ctx) => (
                  <button type="button" onClick={() => ctx.onSuccess(extraResp)}>
                    SSO 登录
                  </button>
                ),
              },
            ],
          }}
        >
          <LoginPage />
        </NebulaProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('button', { name: 'SSO' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'SSO 登录' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'SSO 登录' }));

    expect(onLoginSuccess).toHaveBeenCalledWith(extraResp);
    expect(screen.queryByText(/未配置认证服务/i)).not.toBeInTheDocument();
  });

  it('falls back to password login if config loading fails', async () => {
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockRejectedValue(new Error('Stack trace: database password leaked')),
    });

    renderLoginPage({ authService });

    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: '用户名' })).toBeInTheDocument();
    });
    expect(screen.getByLabelText('密码')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '用户名' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByText(/加载认证配置失败/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/database password/i)).not.toBeInTheDocument();
  });

  it('uses project-configured default login methods when config loading fails', async () => {
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockRejectedValue(new Error('config unavailable')),
    });

    renderLoginPage({ authService, defaultLoginMethods: ['phone'] });

    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: '手机号' })).toBeInTheDocument();
    });
    expect(screen.getByText('验证码')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '发送验证码' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '手机号' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('textbox', { name: '用户名' })).not.toBeInTheDocument();
  });

  it('ignores a retired platform login key from an older host fallback configuration', async () => {
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockRejectedValue(new Error('config unavailable')),
    });
    const defaultLoginMethods = ['password', 'person'] as BuiltInLoginMethodKey[];

    renderLoginPage({ authService, defaultLoginMethods });

    expect(await screen.findByRole('textbox', { name: '用户名' })).toBeInTheDocument();
    expect(screen.queryByText('其他登录方式：')).not.toBeInTheDocument();
  });

  it('asks for a tenant code on a bare host and retries after it is entered', async () => {
    const user = userEvent.setup();
    const loginConfigLoader = vi.fn()
      .mockRejectedValueOnce(new NebulaBusinessError('auth.19001', '未指定租户'))
      .mockResolvedValueOnce(passwordOnlyConfig);
    const authService = createMockAuthService({ loginConfigLoader });

    renderLoginPage({ authService });

    expect(await screen.findByText('输入企业代码')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: '用户名' })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('企业代码'), 'acme');
    await user.click(screen.getByRole('button', { name: '进入企业' }));

    expect(await screen.findByRole('textbox', { name: '用户名' })).toBeInTheDocument();
    expect(getStoredTenantCode()).toBe('acme');
    expect(loginConfigLoader).toHaveBeenCalledTimes(2);
  });

  it('password login calls onLoginSuccess with LoginResp', async () => {
    const user = userEvent.setup();
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
      login: vi.fn().mockResolvedValue(loginResp),
    });
    const onLoginSuccess = vi.fn();

    renderLoginPage({ authService, onLoginSuccess });

    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: '用户名' })).toBeInTheDocument();
    });

    await user.type(screen.getByRole('textbox', { name: '用户名' }), 'admin');
    await user.type(screen.getByLabelText('密码'), 'password123');
    await user.click(screen.getByRole('button', { name: /^登\s*录$/ }));

    await waitFor(() => {
      expect(authService.login).toHaveBeenCalledWith({
        username: 'admin',
        password: 'password123',
      });
    });

    expect(onLoginSuccess).toHaveBeenCalledWith(loginResp);
  });

  it('saves auth tokens after password login', async () => {
    const user = userEvent.setup();
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
      login: vi.fn().mockResolvedValue(loginResp),
    });

    renderLoginPage({ authService });

    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: '用户名' })).toBeInTheDocument();
    });

    await user.type(screen.getByRole('textbox', { name: '用户名' }), 'admin');
    await user.type(screen.getByLabelText('密码'), 'password123');
    await user.click(screen.getByRole('button', { name: /^登\s*录$/ }));

    await waitFor(() => {
      expect(saveAuthTokens).toHaveBeenCalledWith(loginResp, { persist: true });
    });
  });

  it('defaults to auto login and persists tokens in session storage when unchecked', async () => {
    const user = userEvent.setup();
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
      login: vi.fn().mockResolvedValue(loginResp),
    });

    renderLoginPage({ authService });

    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: '用户名' })).toBeInTheDocument();
    });

    const autoLogin = screen.getByRole('checkbox', { name: '自动登录' });
    expect(autoLogin).toBeChecked();
    expect(screen.getByRole('link', { name: '忘记密码？' })).toHaveAttribute('href', '/forgot-password');

    await user.click(autoLogin);
    expect(autoLogin).not.toBeChecked();

    await user.type(screen.getByRole('textbox', { name: '用户名' }), 'admin');
    await user.type(screen.getByLabelText('密码'), 'password123');
    await user.click(screen.getByRole('button', { name: /^登\s*录$/ }));

    await waitFor(() => {
      expect(saveAuthTokens).toHaveBeenCalledWith(loginResp, { persist: false });
    });
  });

  it('does not render inline password login errors because request errors are shown globally', async () => {
    const user = userEvent.setup();
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
      login: vi.fn().mockRejectedValue(new Error('invalid credentials')),
    });

    renderLoginPage({ authService });

    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: '用户名' })).toBeInTheDocument();
    });

    await user.type(screen.getByRole('textbox', { name: '用户名' }), 'admin');
    await user.type(screen.getByLabelText('密码'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: /^登\s*录$/ }));

    await waitFor(() => {
      expect(authService.login).toHaveBeenCalledWith({
        username: 'admin',
        password: 'wrong-password',
      });
    });

    expect(screen.queryByText('登录失败，请检查输入后重试。')).not.toBeInTheDocument();
  });

  it('extra badge onSuccess(response) forwards response to onLoginSuccess', async () => {
    const user = userEvent.setup();
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
    });
    const onLoginSuccess = vi.fn();

    const extraResp: LoginResp = {
      accessToken: 'extra-token',
      refreshToken: 'extra-refresh',
      accessTokenExpiresIn: 3600,
      refreshTokenExpiresIn: 86400,
    };

    renderLoginPage({
      authService,
      onLoginSuccess,
      extraLoginBadges: [
        {
          key: 'sso',
          label: 'SSO',
          render: (ctx) => (
            <button type="button" onClick={() => ctx.onSuccess(extraResp)}>
              SSO 登录
            </button>
          ),
        },
      ],
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'SSO' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'SSO' }));

    await user.click(await screen.findByRole('button', { name: 'SSO 登录' }));

    await waitFor(() => {
      expect(onLoginSuccess).toHaveBeenCalledWith(extraResp);
    });
  });

  it('extra badge onSuccess() without response does not call onLoginSuccess', async () => {
    const user = userEvent.setup();
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
    });
    const onLoginSuccess = vi.fn();

    renderLoginPage({
      authService,
      onLoginSuccess,
      extraLoginBadges: [
        {
          key: 'sso',
          label: 'SSO',
          render: (ctx) => (
            <button type="button" onClick={() => ctx.onSuccess()}>
              SSO 无载荷
            </button>
          ),
        },
      ],
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'SSO' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'SSO' }));

    await user.click(await screen.findByRole('button', { name: 'SSO 无载荷' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'SSO 无载荷' })).toBeInTheDocument();
    });

    expect(onLoginSuccess).not.toHaveBeenCalled();
  });

  it('saves auth tokens after extra badge login with token response', async () => {
    const user = userEvent.setup();
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
    });

    const extraResp: LoginResp = {
      accessToken: 'extra-token',
      refreshToken: 'extra-refresh',
      accessTokenExpiresIn: 3600,
      refreshTokenExpiresIn: 86400,
    };

    renderLoginPage({
      authService,
      extraLoginBadges: [
        {
          key: 'sso',
          label: 'SSO',
          render: (ctx) => (
            <button type="button" onClick={() => ctx.onSuccess(extraResp)}>
              SSO 登录
            </button>
          ),
        },
      ],
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'SSO' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'SSO' }));
    await user.click(await screen.findByRole('button', { name: 'SSO 登录' }));

    await waitFor(() => {
      expect(saveAuthTokens).toHaveBeenCalledWith(extraResp, { persist: true });
    });
  });

  it('does not save auth tokens when extra badge succeeds without a response', async () => {
    const user = userEvent.setup();
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
    });

    renderLoginPage({
      authService,
      extraLoginBadges: [
        {
          key: 'sso',
          label: 'SSO',
          render: (ctx) => (
            <button type="button" onClick={() => ctx.onSuccess()}>
              SSO 无载荷
            </button>
          ),
        },
      ],
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'SSO' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'SSO' }));
    await user.click(await screen.findByRole('button', { name: 'SSO 无载荷' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'SSO 无载荷' })).toBeInTheDocument();
    });

    expect(saveAuthTokens).not.toHaveBeenCalled();
  });

  it('navigates to the workspace route after successful password login when no custom callback redirects', async () => {
    const user = userEvent.setup();
    useAuthStore.getState().clearUser();
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue(passwordOnlyConfig),
      login: vi.fn().mockResolvedValue(loginResp),
      getCurrentUser: vi.fn().mockResolvedValue(currentUserResp),
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <NebulaProvider loginBadge={{ authService }}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<div>Workspace Home</div>} />
          </Routes>
        </NebulaProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: '用户名' })).toBeInTheDocument();
    });

    await user.type(screen.getByRole('textbox', { name: '用户名' }), 'admin');
    await user.type(screen.getByLabelText('密码'), 'password123');
    await user.click(screen.getByRole('button', { name: /^登\s*录$/ }));

    await waitFor(() => {
      expect(authService.getCurrentUser).toHaveBeenCalledOnce();
    });
    expect(saveAuthTokens).toHaveBeenCalledWith(loginResp, { persist: true });
    expect(useAuthStore.getState().user).toMatchObject({
      id: 'user-1',
      name: 'Alice',
      roles: ['ADMIN'],
      permissions: ['MENU:dashboard:Allow'],
      menuList: [
        expect.objectContaining({
          code: 'dashboard',
          path: '/dashboard',
          component: 'DashboardPage',
        }),
      ],
    });
    expect(await screen.findByText('Workspace Home')).toBeInTheDocument();
  });

  it('returns to the requested route after successful password login', async () => {
    const user = userEvent.setup();
    useAuthStore.getState().clearUser();
    const authService = createPasswordLoginAuthService();

    renderPasswordLoginRoutes('/login?redirect=%2Fdashboard%3Ftab%3Dhome%23section', authService);

    await submitPasswordLogin(user);

    await waitFor(() => {
      expect(authService.getCurrentUser).toHaveBeenCalledOnce();
    });
    expect(await screen.findByText('Dashboard Target')).toBeInTheDocument();
    expect(screen.getByTestId('current-location')).toHaveTextContent('/dashboard?tab=home#section');
  });

  it.each([
    '//evil.example/dashboard',
    'https://evil.example/dashboard',
    '/login?redirect=/dashboard',
  ])('normalizes unsafe redirect %s to the workspace route after password login', async (redirect) => {
    const user = userEvent.setup();
    useAuthStore.getState().clearUser();
    const authService = createPasswordLoginAuthService();

    renderPasswordLoginRoutes(`/login?redirect=${encodeURIComponent(redirect)}`, authService);

    await submitPasswordLogin(user);

    await waitFor(() => {
      expect(authService.getCurrentUser).toHaveBeenCalledOnce();
    });
    expect(await screen.findByText('Workspace Home')).toBeInTheDocument();
    expect(screen.queryByText('Dashboard Target')).not.toBeInTheDocument();
  });

  it('directly starts GitHub redirect login with the backend authorize URL when GitHub is enabled', async () => {
    const user = userEvent.setup();
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue({ ...passwordOnlyConfig, githubEnabled: true }),
      prepareGitHubRedirect: vi.fn().mockResolvedValue({
        loginId: 'github-login',
        state: 'github-state',
        status: 'WAITING',
        authorizeUrl: 'https://github.com/login/oauth/authorize?client_id=github-client&state=github-state',
      }),
    });

    renderLoginPage({ authService });

    await user.click(await screen.findByRole('button', { name: 'GitHub' }));

    expect(screen.queryByTestId('github-redirect-login')).not.toBeInTheDocument();

    await waitFor(() => {
      expect(authService.prepareGitHubRedirect).toHaveBeenCalledWith({ redirectAfterLogin: '/' });
      expect(redirectToAuthorizeUrlMock).toHaveBeenCalledWith('https://github.com/login/oauth/authorize?client_id=github-client&state=github-state');
    });
  });

  it('prepares GitHub with explicit provider scope, locked tenant and safe return path', async () => {
    const user = userEvent.setup();
    const authService = createMockAuthService({
      unifiedCredentials: true,
      loginConfigLoader: vi.fn().mockResolvedValue({ ...passwordOnlyConfig, githubEnabled: true, lockedTenantCode: 'acme' }),
      prepareGitHubRedirect: vi.fn().mockResolvedValue({
        authorizeUrl: 'https://github.com/login/oauth/authorize', loginId: 'github-locked', pollToken: 'browser-poll',
      }),
    });

    renderPasswordLoginRoutes('/login?redirect=%2Fdashboard', authService);
    await user.click(await screen.findByRole('button', { name: 'GitHub' }));

    expect(authService.prepareGitHubRedirect).toHaveBeenCalledWith({
      scope: 'PLATFORM', tenantCode: 'acme', redirectAfterLogin: '/dashboard',
    });
    expect(sessionStorage.getItem('nebula-web.github-poll:github-locked')).toBe(JSON.stringify({
      pollToken: 'browser-poll', persist: true, tenantCode: 'acme',
    }));
    expect(redirectToAuthorizeUrlMock).toHaveBeenCalledWith('https://github.com/login/oauth/authorize');
  });

  it('starts enterprise OIDC directly with ENTERPRISE scope and stores its polling credential', async () => {
    const user = userEvent.setup();
    const authService = createMockAuthService({
      unifiedCredentials: true,
      loginConfigLoader: vi.fn().mockResolvedValue({
        ...passwordOnlyConfig, oidcEnabled: true, lockedTenantCode: 'acme',
      }),
      prepareOidcRedirect: vi.fn().mockResolvedValue({
        loginId: 'oidc-login', state: 'oidc-state', status: 'WAITING',
        authorizeUrl: 'https://idp.example.com/authorize?state=oidc-state', pollToken: 'oidc-poll',
      }),
    });

    renderPasswordLoginRoutes('/login?redirect=%2Fdashboard', authService);
    await user.click(await screen.findByRole('button', { name: '企业 OIDC' }));

    expect(authService.prepareOidcRedirect).toHaveBeenCalledWith({
      scope: 'ENTERPRISE', tenantCode: 'acme', redirectAfterLogin: '/dashboard',
    });
    expect(sessionStorage.getItem('nebula-web.github-poll:oidc-login')).toBe(JSON.stringify({
      pollToken: 'oidc-poll', persist: true, tenantCode: 'acme',
    }));
    expect(redirectToAuthorizeUrlMock).toHaveBeenCalledWith('https://idp.example.com/authorize?state=oidc-state');
  });

  it('starts enterprise GitHub directly with ENTERPRISE scope instead of the platform provider', async () => {
    const user = userEvent.setup();
    const authService = createMockAuthService({
      unifiedCredentials: true,
      loginConfigLoader: vi.fn().mockResolvedValue({
        ...passwordOnlyConfig,
        githubEnabled: true,
        enterpriseGithubEnabled: true,
        lockedTenantCode: 'acme',
      }),
      prepareGitHubRedirect: vi.fn().mockResolvedValue({
        loginId: 'enterprise-github-login', state: 'enterprise-github-state', status: 'WAITING',
        authorizeUrl: 'https://github.com/login/oauth/authorize?state=enterprise-github-state',
        pollToken: 'enterprise-github-poll',
      }),
    });

    renderPasswordLoginRoutes('/login?redirect=%2Fdashboard', authService);
    await user.click(await screen.findByRole('button', { name: '企业 GitHub' }));

    expect(authService.prepareGitHubRedirect).toHaveBeenCalledWith({
      scope: 'ENTERPRISE', tenantCode: 'acme', redirectAfterLogin: '/dashboard',
    });
    expect(sessionStorage.getItem('nebula-web.github-poll:enterprise-github-login')).toBe(JSON.stringify({
      pollToken: 'enterprise-github-poll', persist: true, tenantCode: 'acme',
    }));
    expect(redirectToAuthorizeUrlMock).toHaveBeenCalledWith(
      'https://github.com/login/oauth/authorize?state=enterprise-github-state',
    );
  });

  it('opens enterprise WeChat scanning only with ENTERPRISE scope', async () => {
    const user = userEvent.setup();
    const authService = createMockAuthService({
      unifiedCredentials: true,
      loginConfigLoader: vi.fn().mockResolvedValue({
        ...passwordOnlyConfig,
        enterpriseWechatWebEnabled: true,
        lockedTenantCode: 'acme',
      }),
      prepareWechatWebRedirect: vi.fn().mockResolvedValue({
        loginId: 'enterprise-wechat-login', state: 'enterprise-wechat-state', status: 'WAITING',
        authorizeUrl: 'https://open.weixin.qq.com/connect/qrconnect?state=enterprise-wechat-state',
        pollToken: 'enterprise-wechat-poll',
      }),
      getWechatWebLoginStatus: vi.fn().mockResolvedValue({
        loginId: 'enterprise-wechat-login', status: 'WAITING',
      }),
    });

    renderPasswordLoginRoutes('/login?redirect=%2Fdashboard', authService);
    await user.click(await screen.findByRole('button', { name: '企业微信扫码' }));

    await waitFor(() => {
      expect(authService.prepareWechatWebRedirect).toHaveBeenCalledWith({
        scope: 'ENTERPRISE', tenantCode: 'acme', redirectAfterLogin: '/dashboard',
      });
    });
  });
});
