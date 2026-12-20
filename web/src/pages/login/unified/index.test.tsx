import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuthService } from '@/api/auth';
import { NebulaProvider } from '@/providers/nebula-provider';
import { saveAuthTokens } from '@/utils/auth/token-session';
import { TenantSelectionPage } from '../tenant-selection';
import { UnifiedLoginPage } from './index';

vi.mock('@/utils/auth/token-session', () => ({
  saveAuthTokens: vi.fn(),
  getStoredAccessToken: vi.fn(() => null),
  getStoredRefreshToken: vi.fn(() => null),
  clearAuthTokens: vi.fn(),
}));

function makeAuthService(authService: Partial<AuthService>): AuthService {
  return authService as AuthService;
}

function renderUnifiedLogin(authService: AuthService, initialEntry = '/login/unified?redirect=%2Fdashboard') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <NebulaProvider loginBadge={{ authService }}>
        <Routes>
          <Route path="/login/unified" element={<UnifiedLoginPage />} />
          <Route path="/login/tenant-selection" element={<TenantSelectionPage />} />
          <Route path="/dashboard" element={<div>Dashboard</div>} />
          <Route path="/reports" element={<div>Reports destination</div>} />
          <Route path="/" element={<div>Home destination</div>} />
        </Routes>
      </NebulaProvider>
    </MemoryRouter>,
  );
}

function mockLocationAssign(locationOverrides: Partial<Location> = {}) {
  const assign = vi.fn();
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { ...window.location, ...locationOverrides, assign },
  });
  return assign;
}

const originalLocation = Object.getOwnPropertyDescriptor(window, 'location')!;

afterEach(() => {
  Object.defineProperty(window, 'location', originalLocation);
  window.history.replaceState(null, '', '/');
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe('UnifiedLoginPage', () => {
  it('shows an explicit unavailable message when the embedded service lacks unified login', async () => {
    renderUnifiedLogin(makeAuthService({}));

    expect(await screen.findByText('统一登录暂不可用')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /继\s*续/ })).not.toBeInTheDocument();
  });

  it('rejects an insecure remote control-plane URL before sending the handoff ticket', async () => {
    vi.stubEnv('VITE_CONTROL_PLANE_URL', 'http://control.example.com');
    const assign = mockLocationAssign();
    const user = userEvent.setup();
    const service = makeAuthService({
      unifiedLogin: vi.fn().mockResolvedValue({ flowStatus: 'PLATFORM_SESSION', platformHandoffTicket: 'bearer-ticket' }),
    });

    renderUnifiedLogin(service);
    await user.type(await screen.findByLabelText('平台账号'), 'alice');
    await user.type(screen.getByLabelText('密码'), 'secret');
    await user.click(screen.getByRole('button', { name: /继\s*续/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('平台控制台地址配置无效，暂时无法继续平台登录。');
    expect(assign).not.toHaveBeenCalled();
  });

  it('allows HTTPS control-plane URLs for ticket handoff', async () => {
    vi.stubEnv('VITE_CONTROL_PLANE_URL', 'https://control.example.com/console');
    const assign = mockLocationAssign();
    const user = userEvent.setup();
    const service = makeAuthService({
      unifiedLogin: vi.fn().mockResolvedValue({ flowStatus: 'PLATFORM_SESSION', platformHandoffTicket: 'bearer-ticket' }),
    });

    renderUnifiedLogin(service);
    await user.type(await screen.findByLabelText('平台账号'), 'alice');
    await user.type(screen.getByLabelText('密码'), 'secret');
    await user.click(screen.getByRole('button', { name: /继\s*续/ }));

    await waitFor(() => expect(assign).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/control\.example\.com\/console#platform-handoff=/)));
  });

  it('submits the platform username and routes to tenant selection without persisting a token', async () => {
    const user = userEvent.setup();
    const unifiedLogin = vi.fn().mockResolvedValue({
      flowStatus: 'TENANT_SELECTION',
      selectionTicket: 'one-time-ticket',
      expiresIn: 300,
      tenants: [
        { tenantId: 'tenant-1', code: 'acme', name: 'Acme', status: 'ACTIVE', logo: '/acme.svg', subdomain: 'acme' },
      ],
    });
    const service = makeAuthService({ unifiedLogin });

    renderUnifiedLogin(service);
    await user.type(await screen.findByLabelText('平台账号'), 'alice');
    await user.type(screen.getByLabelText('密码'), 'secret');
    await user.click(screen.getByRole('button', { name: /继\s*续/ }));

    await waitFor(() => expect(unifiedLogin).toHaveBeenCalledWith({ identifier: 'alice', password: 'secret' }));
    expect(await screen.findByText('选择企业')).toBeInTheDocument();
    expect(saveAuthTokens).not.toHaveBeenCalled();
  });

  it('continues the selection ticket before saving the tenant session', async () => {
    const user = userEvent.setup();
    const continueTenantSelection = vi.fn().mockResolvedValue({
      flowStatus: 'SESSION',
      accessToken: 'tenant-access',
      refreshToken: 'tenant-refresh',
      accessTokenExpiresIn: 3600,
      refreshTokenExpiresIn: 86400,
      tenantCode: 'acme',
    });
    const service = makeAuthService({
      unifiedLogin: vi.fn().mockResolvedValue({
        flowStatus: 'TENANT_SELECTION',
        selectionTicket: 'one-time-ticket',
        expiresIn: 300,
        tenants: [{ tenantId: 'tenant-1', code: 'acme', name: 'Acme', status: 'ACTIVE' }],
      }),
      continueTenantSelection,
      getCurrentUser: vi.fn().mockResolvedValue({ id: 'user-1', nickname: 'Alice', roleCodeList: [], permissionCodeList: [] }),
    });

    renderUnifiedLogin(service);
    await user.type(await screen.findByLabelText('平台账号'), 'alice');
    await user.type(screen.getByLabelText('密码'), 'secret');
    await user.click(screen.getByRole('button', { name: /继\s*续/ }));

    await user.click(await screen.findByRole('button', { name: /Acme/ }));
    await waitFor(() => expect(continueTenantSelection).toHaveBeenCalledWith({
      selectionTicket: 'one-time-ticket',
      tenantId: 'tenant-1',
    }));
    expect(saveAuthTokens).toHaveBeenCalledWith(expect.objectContaining({ accessToken: 'tenant-access' }), { persist: true });
    expect(await screen.findByText('Dashboard')).toBeInTheDocument();
  });

  it('hands off to the registered tenant domain rather than a hostname derived from its code', async () => {
    const assign = mockLocationAssign({
      hostname: 'alpha.app.example.com',
      origin: 'https://alpha.app.example.com',
      protocol: 'https:',
      port: '',
    });
    const user = userEvent.setup();
    const continueTenantSelection = vi.fn();
    renderUnifiedLogin(makeAuthService({
      unifiedLogin: vi.fn().mockResolvedValue({
        flowStatus: 'TENANT_SELECTION',
        selectionTicket: 'one-time-ticket',
        tenants: [{ tenantId: 'tenant-2', code: 'beta', name: 'Beta', primaryDomain: 'beta-renamed.app.example.com' }],
      }),
      continueTenantSelection,
    }));

    await user.type(await screen.findByLabelText('平台账号'), 'alice');
    await user.type(screen.getByLabelText('密码'), 'secret');
    await user.click(screen.getByRole('button', { name: /继\s*续/ }));
    await user.click(await screen.findByRole('button', { name: /Beta/ }));

    expect(assign).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/beta-renamed\.app\.example\.com\/login\/tenant-selection#selectionTicket=one-time-ticket&tenantId=tenant-2/));
    expect(continueTenantSelection).not.toHaveBeenCalled();
    expect(saveAuthTokens).not.toHaveBeenCalled();
  });

  it('shows only minimal tenant metadata in choices', async () => {
    const user = userEvent.setup();
    const service = makeAuthService({
      unifiedLogin: vi.fn().mockResolvedValue({
        flowStatus: 'TENANT_SELECTION',
        selectionTicket: 'one-time-ticket',
        expiresIn: 300,
        tenants: [{
          tenantId: 'tenant-1', code: 'acme', name: 'Acme', status: 'ACTIVE',
          phone: '+8613800000000', email: 'alice@example.com', roles: ['ADMIN'], organizations: ['IT'],
        }],
      }),
    });

    renderUnifiedLogin(service);
    await user.type(await screen.findByLabelText('平台账号'), 'alice');
    await user.type(screen.getByLabelText('密码'), 'secret');
    await user.click(screen.getByRole('button', { name: /继\s*续/ }));

    expect(await screen.findByText('Acme')).toBeInTheDocument();
    expect(screen.queryByText(/13800000000|alice@example\.com|ADMIN|IT/)).not.toBeInTheDocument();
  });

  it('shows a person phone OTP login mode when its methods exist', async () => {
    const service = makeAuthService({
      unifiedLogin: vi.fn(),
      personPhoneLogin: vi.fn(),
      sendPersonPhoneCode: vi.fn(),
    });

    renderUnifiedLogin(service);

    expect(await screen.findByRole('button', { name: '手机号验证码登录' })).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: '手机号验证码登录' }));
    expect(screen.getByLabelText('手机号')).toBeInTheDocument();
  });

  it('requests and submits a person phone login code with PERSON_LOGIN purpose', async () => {
    const user = userEvent.setup();
    const sendPersonPhoneCode = vi.fn().mockResolvedValue(undefined);
    const personPhoneLogin = vi.fn().mockResolvedValue({ flowStatus: 'SESSION', accessToken: 'person-phone-access' });
    const getCurrentUser = vi.fn().mockResolvedValue({ id: 'person-1', nickname: 'Alice', roleCodeList: [], permissionCodeList: [] });
    const service = makeAuthService({ unifiedLogin: vi.fn(), personPhoneLogin, sendPersonPhoneCode, getCurrentUser });

    renderUnifiedLogin(service);
    await user.click(await screen.findByRole('button', { name: '手机号验证码登录' }));
    await user.type(screen.getByLabelText('手机号'), '13800000000');
    await user.click(screen.getByRole('button', { name: '发送验证码' }));
    await waitFor(() => expect(sendPersonPhoneCode).toHaveBeenCalledWith({ phone: '13800000000', purpose: 'PERSON_LOGIN' }));
    await user.type(screen.getByLabelText('验证码'), '123456');
    await user.click(screen.getByRole('button', { name: '登录' }));

    await waitFor(() => expect(personPhoneLogin).toHaveBeenCalledWith({ phone: '13800000000', code: '123456' }));
    expect(saveAuthTokens).toHaveBeenCalledWith(expect.objectContaining({ accessToken: 'person-phone-access' }), { persist: true });
  });

  it('requests and submits a person email login code with PERSON_LOGIN purpose', async () => {
    const user = userEvent.setup();
    const sendPersonEmailCode = vi.fn().mockResolvedValue(undefined);
    const personEmailLogin = vi.fn().mockResolvedValue({ flowStatus: 'SESSION', accessToken: 'person-email-access' });
    const service = makeAuthService({ unifiedLogin: vi.fn(), personEmailLogin, sendPersonEmailCode });

    renderUnifiedLogin(service);
    await user.click(await screen.findByRole('button', { name: '邮箱验证码登录' }));
    await user.type(screen.getByLabelText('邮箱'), 'alice@example.com');
    await user.click(screen.getByRole('button', { name: '发送验证码' }));
    await waitFor(() => expect(sendPersonEmailCode).toHaveBeenCalledWith({ email: 'alice@example.com', purpose: 'PERSON_LOGIN' }));
    await user.type(screen.getByLabelText('验证码'), '654321');
    await user.click(screen.getByRole('button', { name: '登录' }));

    await waitFor(() => expect(personEmailLogin).toHaveBeenCalledWith({ email: 'alice@example.com', code: '654321' }));
    expect(saveAuthTokens).toHaveBeenCalledWith(expect.objectContaining({ flowStatus: 'SESSION', accessToken: 'person-email-access' }), { persist: true });
  });

});
