import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { NebulaProvider } from '@/providers/nebula-provider';
import type { AuthService } from '@/api/auth';
import { NebulaBusinessError } from '@/request/business-error';
import type { AuthInitResp } from '@/types/auth';
import { clearTenantCode } from '@/utils/tenant/tenant-host';
import { RegisterPage } from './index';

type LegacyRegisterAuthServiceOverrides = Partial<AuthService> & {
  loginConfigLoader?: (tenantCode?: string) => Promise<AuthInitResp>;
};

function createMockAuthService(partial?: LegacyRegisterAuthServiceOverrides): AuthService {
  const legacyConfigLoader = partial?.loginConfigLoader;
  return {
    getInit: partial?.getInit ?? vi.fn(async (tenantCode?: string) => ({
      loginConfig: legacyConfigLoader ? await legacyConfigLoader(tenantCode) : defaultConfig,
    })),
    login: partial?.login ?? vi.fn(),
    continueTenantSelection: partial?.continueTenantSelection ?? vi.fn(),
    sendPersonPhoneCode: partial?.sendPersonPhoneCode ?? vi.fn(),
    sendPersonEmailCode: partial?.sendPersonEmailCode ?? vi.fn(),
    register: partial?.register ?? vi.fn(),
    sendForgotPasswordCode: partial?.sendForgotPasswordCode ?? vi.fn(),
    verifyForgotPasswordCode: partial?.verifyForgotPasswordCode ?? vi.fn(),
    changeForgottenPassword: partial?.changeForgottenPassword ?? vi.fn(),
    refreshToken: partial?.refreshToken ?? vi.fn(),
    logout: partial?.logout ?? vi.fn(),
    getCurrentUser: partial?.getCurrentUser ?? vi.fn(),
    prepareGitHubRedirect: partial?.prepareGitHubRedirect ?? vi.fn(),
    getGitHubLoginStatus: partial?.getGitHubLoginStatus ?? vi.fn(),
        completeGitHubRedirectCallback: partial?.completeGitHubRedirectCallback ?? vi.fn(),
    prepareWechatWebRedirect: partial?.prepareWechatWebRedirect ?? vi.fn(),
    getWechatWebLoginStatus: partial?.getWechatWebLoginStatus ?? vi.fn(),
    completeWechatWebCallback: partial?.completeWechatWebCallback ?? vi.fn(),
    claimWechatWebToken: partial?.claimWechatWebToken ?? vi.fn(),
  };
}

const defaultConfig: AuthInitResp = {
  usernameEnabled: true,
  phoneEnabled: false,
  emailEnabled: false,
  usernameRegisterAllowed: true,
  usernamePasswordMinLength: 6,
  usernamePasswordMaxLength: 20,
};

function renderRegisterPage(overrides: { authService?: AuthService; onRegisterSuccess?: ReturnType<typeof vi.fn> } = {}) {
  const authService = overrides.authService ?? createMockAuthService();
  const onRegisterSuccess = overrides.onRegisterSuccess ?? vi.fn();

  return {
    authService,
    onRegisterSuccess,
    ...render(
      <MemoryRouter>
        <NebulaProvider
          loginBadge={{
            authService,
            onRegisterSuccess,
          }}
        >
          <RegisterPage />
        </NebulaProvider>
      </MemoryRouter>,
    ),
  };
}

describe('RegisterPage', () => {
  it('registers a global identity in single-tenant mode and requires verified optional contact codes', async () => {
    const user = userEvent.setup();
    const register = vi.fn().mockResolvedValue('user-1');
    const sendPersonPhoneCode = vi.fn().mockResolvedValue(undefined);
    const sendPersonEmailCode = vi.fn().mockResolvedValue(undefined);
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue(defaultConfig),
      register,
      sendPersonPhoneCode,
      sendPersonEmailCode,
    });

    renderRegisterPage({ authService });

    await user.type(await screen.findByLabelText('全局用户名'), 'alice');
    await user.type(screen.getByLabelText('全局显示名称'), 'Alice');
    await user.type(screen.getByLabelText('全局密码'), 'platform-password');
    await user.type(screen.getByLabelText('确认全局密码'), 'platform-password');
    await user.type(screen.getByLabelText('个人手机号'), '13800000000');
    await user.click(screen.getByRole('button', { name: '发送个人手机验证码' }));
    await waitFor(() => expect(sendPersonPhoneCode).toHaveBeenCalledWith({
      phone: '13800000000',
      purpose: 'REGISTER_CONTACT',
    }));

    await user.click(screen.getByRole('button', { name: /注\s*册/ }));
    expect(await screen.findByText('请输入个人手机验证码')).toBeInTheDocument();
    expect(register).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('个人手机验证码'), '123456');
    await user.type(screen.getByLabelText('个人邮箱'), 'alice@example.com');
    await user.click(screen.getByRole('button', { name: '发送个人邮箱验证码' }));
    await waitFor(() => expect(sendPersonEmailCode).toHaveBeenCalledWith({
      email: 'alice@example.com',
      purpose: 'REGISTER_CONTACT',
    }));
    await user.type(screen.getByLabelText('个人邮箱验证码'), '654321');
    await user.click(screen.getByRole('button', { name: /注\s*册/ }));

    await waitFor(() => expect(register).toHaveBeenCalledWith({
      platformUsername: 'alice',
      platformDisplayName: 'Alice',
      platformPassword: 'platform-password',
      personalPhone: '13800000000',
      personalPhoneCode: '123456',
      personalEmail: 'alice@example.com',
      personalEmailCode: '654321',
    }));
  });

  it.each([
    ['shorter than the legacy tenant minimum', 'short'],
    ['longer than the legacy tenant maximum', 'platform-password-over-limit'],
  ])('does not apply legacy tenant password bounds to a global password %s', async (_description, platformPassword) => {
    const user = userEvent.setup();
    const register = vi.fn().mockResolvedValue('user-1');
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue({
        ...defaultConfig,
        tenantEnabled: true,
        lockedTenantCode: 'acme',
        usernamePasswordMinLength: 8,
        usernamePasswordMaxLength: 12,
      }),
      register,
    });

    renderRegisterPage({ authService });

    await user.type(await screen.findByLabelText('全局用户名'), 'alice');
    await user.type(screen.getByLabelText('全局显示名称'), 'Alice');
    await user.type(screen.getByLabelText('全局密码'), platformPassword);
    await user.type(screen.getByLabelText('确认全局密码'), platformPassword);
    await user.click(screen.getByRole('button', { name: /注\s*册/ }));

    await waitFor(() => expect(register).toHaveBeenCalledWith(expect.objectContaining({
      platformUsername: 'alice',
      platformDisplayName: 'Alice',
      platformPassword,
    })));
  });

  it('shows alert when usernameRegisterAllowed is false', async () => {
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue({
        ...defaultConfig,
        usernameRegisterAllowed: false,
      }),
    });

    renderRegisterPage({ authService });

    await waitFor(() => {
      expect(screen.getByText(/暂不开放注册/i)).toBeInTheDocument();
    });
  });

  it('shows registration unavailable instead of requiring authService', async () => {
    render(
      <MemoryRouter>
        <NebulaProvider>
          <RegisterPage />
        </NebulaProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/注册功能未启用/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/未配置认证服务/i)).not.toBeInTheDocument();
  });

  it('shows alert if config loading fails', async () => {
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockRejectedValue(new Error('Stack trace: internal host leaked')),
    });

    renderRegisterPage({ authService });

    await waitFor(() => {
      expect(screen.getByText(/加载认证配置失败/i)).toBeInTheDocument();
    });
    expect(screen.getByText('请稍后重试，或联系管理员检查认证配置。')).toBeInTheDocument();
    expect(screen.queryByText(/internal host/i)).not.toBeInTheDocument();
  });

  it('requires and validates a target company before showing the form on the bare host', async () => {
    const user = userEvent.setup();
    const register = vi.fn().mockResolvedValue('member-1');
    const sendPersonEmailCode = vi.fn().mockResolvedValue(undefined);
    const loginConfigLoader = vi.fn()
      .mockResolvedValueOnce({ ...defaultConfig, tenantEnabled: true })
      .mockResolvedValueOnce({ ...defaultConfig, tenantEnabled: true });

    try {
      renderRegisterPage({ authService: createMockAuthService({ loginConfigLoader, register, sendPersonEmailCode }) });

      const tenantCodeInput = await screen.findByLabelText('企业代码');
      expect(screen.queryByLabelText('全局用户名')).not.toBeInTheDocument();
      await user.type(tenantCodeInput, 'acme');
      await user.click(screen.getByRole('button', { name: '进入企业' }));

      expect(await screen.findByLabelText('全局用户名')).toBeInTheDocument();
      expect(loginConfigLoader).toHaveBeenLastCalledWith('acme');
      await user.type(screen.getByLabelText('全局用户名'), 'alice');
      await user.type(screen.getByLabelText('全局显示名称'), 'Alice');
      await user.type(screen.getByLabelText('全局密码'), 'person-secret');
      await user.type(screen.getByLabelText('确认全局密码'), 'person-secret');
      await user.type(screen.getByLabelText('个人邮箱'), 'alice@example.com');
      await user.click(screen.getByRole('button', { name: '发送个人邮箱验证码' }));
      expect(sendPersonEmailCode).toHaveBeenCalledWith({
        tenantCode: 'acme', email: 'alice@example.com', purpose: 'REGISTER_CONTACT',
      });
      await user.type(screen.getByLabelText('个人邮箱验证码'), '654321');
      await user.click(screen.getByRole('button', { name: /注\s*册/ }));
      await waitFor(() => expect(register).toHaveBeenCalledWith(expect.objectContaining({ tenantCode: 'acme' })));
    } finally {
      clearTenantCode();
    }
  });

  it('does not ask for a different tenant code when the tenant is disabled', async () => {
    const loginConfigLoader = vi.fn().mockRejectedValue(new NebulaBusinessError('auth.19003', '租户已停用'));
    renderRegisterPage({ authService: createMockAuthService({ loginConfigLoader }) });

    expect(await screen.findByText('加载认证配置失败')).toBeInTheDocument();
    expect(screen.queryByLabelText('企业代码')).not.toBeInTheDocument();
  });

  it('validates global password confirmation mismatch', async () => {
    const user = userEvent.setup();
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue(defaultConfig),
    });

    renderRegisterPage({ authService });

    await waitFor(() => {
      expect(screen.getByLabelText('全局用户名')).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText('全局用户名'), 'newuser');
    await user.type(screen.getByLabelText('全局显示名称'), 'New User');
    await user.type(screen.getByLabelText('全局密码'), 'password123');
    await user.type(screen.getByLabelText('确认全局密码'), 'different456');
    await user.click(screen.getByRole('button', { name: /注\s*册/ }));

    await waitFor(() => {
      expect(screen.getByText('两次个人身份密码不一致')).toBeInTheDocument();
    });
  });

  it('calls authService.register with global credentials and onRegisterSuccess after success', async () => {
    const user = userEvent.setup();
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue(defaultConfig),
      register: vi.fn().mockResolvedValue(undefined),
    });
    const onRegisterSuccess = vi.fn();

    renderRegisterPage({ authService, onRegisterSuccess });

    await waitFor(() => {
      expect(screen.getByLabelText('全局用户名')).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText('全局用户名'), 'newuser');
    await user.type(screen.getByLabelText('全局显示名称'), 'New User');
    await user.type(screen.getByLabelText('全局密码'), 'password123');
    await user.type(screen.getByLabelText('确认全局密码'), 'password123');
    await user.click(screen.getByRole('button', { name: /注\s*册/ }));

    await waitFor(() => {
      expect(authService.register).toHaveBeenCalledWith({
        platformUsername: 'newuser',
        platformDisplayName: 'New User',
        platformPassword: 'password123',
      });
    });

    expect(onRegisterSuccess).toHaveBeenCalled();
  });

  it('requires the global display name in addition to the username and password', async () => {
    const user = userEvent.setup();
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue({
        ...defaultConfig,
        usernamePasswordMinLength: 6,
      }),
    });

    renderRegisterPage({ authService });

    await screen.findByLabelText('全局用户名');
    await user.type(screen.getByLabelText('全局用户名'), 'newuser');
    await user.type(screen.getByLabelText('全局密码'), 'password123');
    await user.type(screen.getByLabelText('确认全局密码'), 'password123');
    await user.click(screen.getByRole('button', { name: /注\s*册/ }));

    await waitFor(() => {
      expect(screen.getByText('请输入个人身份显示名称')).toBeInTheDocument();
    });
  });

  it('renders login link pointing to loginPath', async () => {
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue(defaultConfig),
    });

    renderRegisterPage({ authService });

    await waitFor(() => {
      expect(screen.getByLabelText('全局用户名')).toBeInTheDocument();
    });

    const loginLink = screen.getByRole('link', { name: /立即登录/ });
    expect(loginLink).toBeInTheDocument();
    expect(loginLink).toHaveAttribute('href', '/login');
  });

  it('navigates back to login after successful registration when no custom callback redirects', async () => {
    const user = userEvent.setup();
    const authService = createMockAuthService({
      loginConfigLoader: vi.fn().mockResolvedValue(defaultConfig),
      register: vi.fn().mockResolvedValue(undefined),
    });

    render(
      <MemoryRouter initialEntries={['/register']}>
        <NebulaProvider loginBadge={{ authService }}>
          <Routes>
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/login" element={<div>Login Route</div>} />
          </Routes>
        </NebulaProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText('全局用户名')).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText('全局用户名'), 'newuser');
    await user.type(screen.getByLabelText('全局显示名称'), 'New User');
    await user.type(screen.getByLabelText('全局密码'), 'password123');
    await user.type(screen.getByLabelText('确认全局密码'), 'password123');
    await user.click(screen.getByRole('button', { name: /注\s*册/ }));

    expect(await screen.findByText('Login Route')).toBeInTheDocument();
  });
});
