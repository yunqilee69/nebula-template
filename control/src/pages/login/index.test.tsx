import { fireEvent, render, screen } from '@testing-library/react';
import { App as AntdApp, ConfigProvider } from 'antd';
import { StrictMode } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/auth/auth-context';
import { discardLegacyPlatformHandoffFragment } from '@/lib/platform-handoff';
import { LoginPage } from './index';

const fetchMock = vi.fn<typeof fetch>();
const handoffTicket = '0123456789abcdef'.repeat(4);
const admin = {
  personId: 'person-1',
  sessionType: 'PLATFORM',
  username: 'platformadmin',
  platformAdmin: true,
};

function respond(data: unknown) {
  return Response.json({ code: '0', data });
}

function renderLogin() {
  return render(
    <ConfigProvider>
      <AntdApp>
        <StrictMode>
          <AuthProvider>
            <BrowserRouter>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/" element={<div>control home</div>} />
              </Routes>
            </BrowserRouter>
          </AuthProvider>
        </StrictMode>
      </AntdApp>
    </ConfigProvider>,
  );
}

async function submitCredentials(username: string, password: string) {
  fireEvent.change(await screen.findByPlaceholderText('platformadmin'), { target: { value: username } });
  fireEvent.change(screen.getByPlaceholderText('请输入密码'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: '进入控制台' }));
}

describe('LoginPage', () => {
  beforeEach(() => {
    localStorage.clear();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    window.history.replaceState({}, '', '/login');
  });

  afterEach(() => vi.unstubAllGlobals());

  it('logs in a platform admin with username and password', async () => {
    fetchMock
      .mockResolvedValueOnce(respond({ accessToken: 'access', refreshToken: 'refresh' }))
      .mockResolvedValueOnce(respond(admin));

    renderLogin();
    await submitCredentials('platformadmin', '123456');

    expect(await screen.findByText('control home')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/auth/platform-login', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ username: 'platformadmin', password: '123456' }),
    }));
    expect(localStorage.getItem('nebula-control.access-token')).toBe('access');
  });

  it('rejects a non platform admin and clears the local session', async () => {
    fetchMock
      .mockResolvedValueOnce(respond({ accessToken: 'access', refreshToken: 'refresh' }))
      .mockResolvedValueOnce(respond({ ...admin, username: 'tenant-user', platformAdmin: false }))
      .mockResolvedValueOnce(respond(null));

    renderLogin();
    await submitCredentials('tenant-user', '123456');

    expect(await screen.findByText('该账号不是平台管理员，无权登录控制台。')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/logout', expect.objectContaining({ method: 'POST' }));
    expect(localStorage.getItem('nebula-control.access-token')).toBeNull();
  });

  it.each([
    ['tenant', { ...admin, sessionType: 'TENANT' }],
    ['account-only', { ...admin, sessionType: 'ACCOUNT_ONLY' }],
  ])('rejects a business %s session and clears the control token', async (_kind, businessUser) => {
    fetchMock
      .mockResolvedValueOnce(respond({ accessToken: 'business-access', refreshToken: 'business-refresh' }))
      .mockResolvedValueOnce(respond(businessUser))
      .mockResolvedValueOnce(respond(null));

    renderLogin();
    await submitCredentials('business-user', '123456');

    expect(await screen.findByText('该账号不是平台管理员，无权登录控制台。')).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/auth/platform-login',
      '/api/auth/current-user',
      '/api/auth/logout',
    ]);
    expect(localStorage.getItem('nebula-control.access-token')).toBeNull();
    expect(localStorage.getItem('nebula-control.refresh-token')).toBeNull();
  });

  it('opens the password login instead of offering to exchange a legacy handoff link', async () => {
    window.history.replaceState({}, '', `/login?source=legacy#platform-handoff=${handoffTicket}`);
    discardLegacyPlatformHandoffFragment();
    fetchMock
      .mockResolvedValueOnce(respond({ accessToken: 'platform-access', refreshToken: 'platform-refresh' }))
      .mockResolvedValueOnce(respond(admin));

    renderLogin();

    expect(await screen.findByPlaceholderText('请输入密码')).toBeInTheDocument();
    expect(window.location.hash).toBe('');
    expect(window.location.search).toBe('?source=legacy');
    expect(screen.queryByRole('button', { name: '继续进入控制台' })).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(localStorage.getItem('nebula-control.access-token')).toBeNull();
    expect(localStorage.getItem('nebula-control.refresh-token')).toBeNull();

    await submitCredentials('platformadmin', '123456');

    expect(await screen.findByText('control home')).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/auth/platform-login', '/api/auth/current-user']);
    expect(localStorage.getItem('nebula-control.access-token')).toBe('platform-access');
  });
});
