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

function createMockAuthService(partial?: Partial<AuthService>): AuthService {
  return {
    getAuthConfig: partial?.getAuthConfig ?? vi.fn(),
    getInit: partial?.getInit ?? vi.fn(),
    login: partial?.login ?? vi.fn(),
    personLogin: partial?.personLogin ?? vi.fn(),
    phoneLogin: partial?.phoneLogin ?? vi.fn(),
    emailLogin: partial?.emailLogin ?? vi.fn(),
    unifiedLogin: partial?.unifiedLogin ?? vi.fn(),
    continueTenantSelection: partial?.continueTenantSelection ?? vi.fn(),
    sendPersonPhoneCode: partial?.sendPersonPhoneCode ?? vi.fn(),
    sendPersonEmailCode: partial?.sendPersonEmailCode ?? vi.fn(),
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
  it('registers linked platform identity and requires verified optional contact codes', async () => {
    const user = userEvent.setup();
    const register = vi.fn().mockResolvedValue('user-1');
    const sendPersonPhoneCode = vi.fn().mockResolvedValue(undefined);
    const sendPersonEmailCode = vi.fn().mockResolvedValue(undefined);
    const authService = createMockAuthService({
      getAuthConfig: vi.fn().mockResolvedValue({ ...defaultConfig, tenantEnabled: true }),
      register,
      sendPersonPhoneCode,
      sendPersonEmailCode,
    });

    renderRegisterPage({ authService });

    await user.type(await screen.findByLabelText('用户名'), 'tenant-alice');
    await user.type(screen.getByLabelText('密码'), 'tenant-password');
    await user.type(screen.getByLabelText('确认密码'), 'tenant-password');
    await user.type(screen.getByLabelText('个人身份用户名'), 'alice');
    await user.type(screen.getByLabelText('个人身份显示名称'), 'Alice');
    await user.type(screen.getByLabelText('个人身份密码'), 'platform-password');
    await user.type(screen.getByLabelText('确认个人身份密码'), 'platform-password');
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
      username: 'tenant-alice',
      password: 'tenant-password',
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
    ['shorter than the tenant minimum', 'short'],
    ['longer than the tenant maximum', 'platform-password-over-limit'],
  ])('does not apply tenant password bounds to a platform password %s', async (_description, platformPassword) => {
    const user = userEvent.setup();
    const register = vi.fn().mockResolvedValue('user-1');
    const authService = createMockAuthService({
      getAuthConfig: vi.fn().mockResolvedValue({
        ...defaultConfig,
        tenantEnabled: true,
        usernamePasswordMinLength: 8,
        usernamePasswordMaxLength: 12,
      }),
      register,
    });

    renderRegisterPage({ authService });

    await user.type(await screen.findByLabelText('用户名'), 'tenant-alice');
    await user.type(screen.getByLabelText('密码'), 'tenant-pass');
    await user.type(screen.getByLabelText('确认密码'), 'tenant-pass');
    await user.type(screen.getByLabelText('个人身份用户名'), 'alice');
    await user.type(screen.getByLabelText('个人身份显示名称'), 'Alice');
    await user.type(screen.getByLabelText('个人身份密码'), platformPassword);
    await user.type(screen.getByLabelText('确认个人身份密码'), platformPassword);
    await user.click(screen.getByRole('button', { name: /注\s*册/ }));

    await waitFor(() => expect(register).toHaveBeenCalledWith(expect.objectContaining({
      username: 'tenant-alice',
      password: 'tenant-pass',
      platformUsername: 'alice',
      platformDisplayName: 'Alice',
      platformPassword,
    })));
  });

  it('shows alert when usernameRegisterAllowed is false', async () => {
    const authService = createMockAuthService({
      getAuthConfig: vi.fn().mockResolvedValue({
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
      getAuthConfig: vi.fn().mockRejectedValue(new Error('Stack trace: internal host leaked')),
    });

    renderRegisterPage({ authService });

    await waitFor(() => {
      expect(screen.getByText(/加载认证配置失败/i)).toBeInTheDocument();
    });
    expect(screen.getByText('请稍后重试，或联系管理员检查认证配置。')).toBeInTheDocument();
    expect(screen.queryByText(/internal host/i)).not.toBeInTheDocument();
  });

  it('lets the user replace an unknown tenant code before registering', async () => {
    const user = userEvent.setup();
    const getAuthConfig = vi.fn()
      .mockRejectedValueOnce(new NebulaBusinessError('auth.19002', '租户不存在'))
      .mockResolvedValueOnce(defaultConfig);

    try {
      renderRegisterPage({ authService: createMockAuthService({ getAuthConfig }) });

      await user.type(await screen.findByLabelText('企业代码'), 'acme');
      await user.click(screen.getByRole('button', { name: '进入企业' }));

      expect(await screen.findByLabelText('用户名')).toBeInTheDocument();
    } finally {
      clearTenantCode();
    }
  });

  it('does not ask for a different tenant code when the tenant is disabled', async () => {
    const getAuthConfig = vi.fn().mockRejectedValue(new NebulaBusinessError('auth.19003', '租户已停用'));
    renderRegisterPage({ authService: createMockAuthService({ getAuthConfig }) });

    expect(await screen.findByText('加载认证配置失败')).toBeInTheDocument();
    expect(screen.queryByLabelText('企业代码')).not.toBeInTheDocument();
  });

  it('validates confirm password mismatch', async () => {
    const user = userEvent.setup();
    const authService = createMockAuthService({
      getAuthConfig: vi.fn().mockResolvedValue(defaultConfig),
    });

    renderRegisterPage({ authService });

    await waitFor(() => {
      expect(screen.getByLabelText('用户名')).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText('用户名'), 'newuser');
    await user.type(screen.getByLabelText('密码'), 'password123');
    await user.type(screen.getByLabelText('确认密码'), 'different456');
    await user.click(screen.getByRole('button', { name: /注\s*册/ }));

    await waitFor(() => {
      expect(screen.getByText(/两次密码不一致/i)).toBeInTheDocument();
    });
  });

  it('calls authService.register without confirmPassword and onRegisterSuccess after success', async () => {
    const user = userEvent.setup();
    const authService = createMockAuthService({
      getAuthConfig: vi.fn().mockResolvedValue(defaultConfig),
      register: vi.fn().mockResolvedValue(undefined),
    });
    const onRegisterSuccess = vi.fn();

    renderRegisterPage({ authService, onRegisterSuccess });

    await waitFor(() => {
      expect(screen.getByLabelText('用户名')).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText('用户名'), 'newuser');
    await user.type(screen.getByLabelText('密码'), 'password123');
    await user.type(screen.getByLabelText('确认密码'), 'password123');
    await user.click(screen.getByRole('button', { name: /注\s*册/ }));

    await waitFor(() => {
      expect(authService.register).toHaveBeenCalledWith({
        username: 'newuser',
        password: 'password123',
      });
    });

    expect(onRegisterSuccess).toHaveBeenCalled();
  });

  it('validates password minimum length from config', async () => {
    const user = userEvent.setup();
    const authService = createMockAuthService({
      getAuthConfig: vi.fn().mockResolvedValue({
        ...defaultConfig,
        usernamePasswordMinLength: 6,
      }),
    });

    renderRegisterPage({ authService });

    await waitFor(() => {
      expect(screen.getByLabelText('用户名')).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText('用户名'), 'newuser');
    await user.type(screen.getByLabelText('密码'), 'abc');
    await user.click(screen.getByRole('button', { name: /注\s*册/ }));

    await waitFor(() => {
      expect(screen.getByText(/密码长度不能少于/i)).toBeInTheDocument();
    });
  });

  it('renders login link pointing to loginPath', async () => {
    const authService = createMockAuthService({
      getAuthConfig: vi.fn().mockResolvedValue(defaultConfig),
    });

    renderRegisterPage({ authService });

    await waitFor(() => {
      expect(screen.getByLabelText('用户名')).toBeInTheDocument();
    });

    const loginLink = screen.getByRole('link', { name: /立即登录/ });
    expect(loginLink).toBeInTheDocument();
    expect(loginLink).toHaveAttribute('href', '/login');
  });

  it('navigates back to login after successful registration when no custom callback redirects', async () => {
    const user = userEvent.setup();
    const authService = createMockAuthService({
      getAuthConfig: vi.fn().mockResolvedValue(defaultConfig),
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
      expect(screen.getByLabelText('用户名')).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText('用户名'), 'newuser');
    await user.type(screen.getByLabelText('密码'), 'password123');
    await user.type(screen.getByLabelText('确认密码'), 'password123');
    await user.click(screen.getByRole('button', { name: /注\s*册/ }));

    expect(await screen.findByText('Login Route')).toBeInTheDocument();
  });
});
