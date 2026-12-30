import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NebulaProvider } from '@/providers/nebula-provider';
import type { AuthService } from '@/api/auth';
import { captureAuthTokenSnapshot, clearAuthTokens, saveAuthTokens } from '@/utils/auth/token-session';
import { AcceptInvitationPage } from './index';

function createService(overrides: Partial<AuthService> = {}): AuthService {
  return {
    getInit: vi.fn().mockResolvedValue({}),
    login: vi.fn(),
    register: vi.fn(),
    registerInvitation: vi.fn().mockResolvedValue({ status: 'ACCEPTED' }),
    sendInvitationCode: vi.fn().mockResolvedValue(undefined),
    continueTenantSelection: vi.fn(),
    sendPersonPhoneCode: vi.fn(),
    sendPersonEmailCode: vi.fn(),
    sendForgotPasswordCode: vi.fn(),
    verifyForgotPasswordCode: vi.fn(),
    changeForgottenPassword: vi.fn(),
    refreshToken: vi.fn(),
    logout: vi.fn(),
    getCurrentUser: vi.fn().mockResolvedValue({ id: 'user-1', username: 'alice' }),
    prepareGitHubRedirect: vi.fn(),
    getGitHubLoginStatus: vi.fn(),
    completeGitHubRedirectCallback: vi.fn(),
    prepareWechatWebRedirect: vi.fn(),
    getWechatWebLoginStatus: vi.fn(),
    completeWechatWebCallback: vi.fn(),
    claimWechatWebToken: vi.fn(),
    ...overrides,
  };
}

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="login-href">{`${location.pathname}${location.search}`}</output>;
}

function renderInvitationPage(initialEntry: string, overrides: {
  authService?: AuthService;
  onLoginSuccess?: ReturnType<typeof vi.fn>;
} = {}) {
  const authService = overrides.authService ?? createService();
  const onLoginSuccess = overrides.onLoginSuccess ?? vi.fn();
  return {
    authService,
    onLoginSuccess,
    ...render(
      <MemoryRouter initialEntries={[initialEntry]}>
        <NebulaProvider loginBadge={{ authService, onLoginSuccess }}>
          <Routes>
            <Route path="/invitations/accept" element={<AcceptInvitationPage />} />
            <Route path="/login" element={<LocationProbe />} />
          </Routes>
        </NebulaProvider>
      </MemoryRouter>,
    ),
  };
}

describe('AcceptInvitationPage', () => {
  afterEach(clearAuthTokens);

  it('shows the verification registration form and sends each contact code independently', async () => {
    const user = userEvent.setup();
    const sendInvitationCode = vi.fn().mockResolvedValue(undefined);
    renderInvitationPage('/invitations/accept?code=AB12CD34', {
      authService: createService({ sendInvitationCode }),
    });

    expect(await screen.findByLabelText('邮箱')).toBeInTheDocument();
    expect(screen.getByLabelText('手机号')).toBeInTheDocument();
    await user.type(screen.getByLabelText('邮箱'), 'alice@example.com');
    await user.click(screen.getByRole('button', { name: '发送邮箱验证码' }));

    expect(sendInvitationCode).toHaveBeenCalledWith('AB12CD34', { channel: 'EMAIL', contact: 'alice@example.com' });
    expect(await screen.findByText(/秒后可重新发送/)).toBeInTheDocument();
  });

  it('registers both verified contacts and offers normal sign-in without creating a session', async () => {
    const user = userEvent.setup();
    const registerInvitation = vi.fn().mockResolvedValue({ status: 'ACCEPTED' });
    const onLoginSuccess = vi.fn().mockResolvedValue(undefined);
    const authService = createService({ registerInvitation });
    const beforeRegistration = captureAuthTokenSnapshot();
    renderInvitationPage('/invitations/accept?code=AB12CD34', { authService, onLoginSuccess });

    await user.type(await screen.findByLabelText('邮箱'), 'alice@example.com');
    await user.type(screen.getByLabelText('邮箱验证码'), '112233');
    await user.type(screen.getByLabelText('手机号'), '13800138000');
    await user.type(screen.getByLabelText('短信验证码'), '445566');
    await user.type(screen.getByLabelText('显示名称'), 'Alice');
    await user.click(screen.getByRole('button', { name: '验证并加入' }));

    await waitFor(() => expect(registerInvitation).toHaveBeenCalledWith('AB12CD34', {
      email: 'alice@example.com', emailCode: '112233',
      phone: '13800138000', phoneCode: '445566', displayName: 'Alice',
    }));
    expect(await screen.findByRole('alert')).toHaveTextContent('邀请注册成功');
    const login = screen.getByRole('button', { name: '前往登录' });
    await user.click(login);
    expect(await screen.findByTestId('login-href')).toHaveTextContent(/^\/login$/);
    expect(onLoginSuccess).not.toHaveBeenCalled();
    expect(captureAuthTokenSnapshot()).toEqual(beforeRegistration);
  });

  it('supports legacy token links and gives existing members an honest login fallback', async () => {
    const user = userEvent.setup();
    renderInvitationPage('/invitations/accept?token=OLDTOKEN');

    const login = await screen.findByRole('link', { name: '前往登录' });
    expect(login.parentElement?.textContent).toMatch(/邀请仍须在本页通过验证码验证后加入企业|return here to verify the invitation/);
    await user.click(login);
    expect(await screen.findByTestId('login-href')).toHaveTextContent(/^\/login$/);
  });

  it('shows an error when the invitation URL has no code', () => {
    renderInvitationPage('/invitations/accept');
    expect(screen.getByRole('alert')).toHaveTextContent('邀请链接缺少邀请码');
  });

  it('confirms one verified contact without invoking a session handoff', async () => {
    const onLoginSuccess = vi.fn().mockRejectedValue(new Error('handoff failed'));
    const { authService } = renderInvitationPage('/invitations/accept?code=AB12CD34', { onLoginSuccess });

    fireEvent.change(screen.getByLabelText('邮箱'), { target: { value: 'alice@example.com' } });
    fireEvent.change(screen.getByLabelText('邮箱验证码'), { target: { value: '112233' } });
    fireEvent.submit(screen.getByLabelText('邮箱').closest('form')!);

    expect(await screen.findByRole('alert')).toHaveTextContent('邀请注册成功');
    expect(authService.registerInvitation).toHaveBeenCalledWith('AB12CD34', { email: 'alice@example.com', emailCode: '112233' });
    expect(onLoginSuccess).not.toHaveBeenCalled();
    expect(captureAuthTokenSnapshot()).toEqual({
      accessToken: null,
      refreshToken: null,
      tenantCode: null,
      sessionId: null,
    });
  });

  it('rejects a response without explicit acceptance and preserves an existing session', async () => {
    saveAuthTokens({ accessToken: 'existing-access', refreshToken: 'existing-refresh' });
    const authService = createService({
      registerInvitation: vi.fn().mockResolvedValue({ status: 'PENDING' } as never),
    });
    const { onLoginSuccess } = renderInvitationPage('/invitations/accept?code=AB12CD34', { authService });

    fireEvent.change(screen.getByLabelText('手机号'), { target: { value: '13800138000' } });
    fireEvent.change(screen.getByLabelText('短信验证码'), { target: { value: '445566' } });
    fireEvent.submit(screen.getByLabelText('手机号').closest('form')!);

    expect(await screen.findByRole('alert')).toHaveTextContent('无法完成加入');
    expect(onLoginSuccess).not.toHaveBeenCalled();
    expect(captureAuthTokenSnapshot().accessToken).toBe('existing-access');
  });
});
