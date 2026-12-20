import { fireEvent, render, screen } from '@testing-library/react';
import { App as AntdApp, ConfigProvider } from 'antd';
import { StrictMode } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authApi } from '@/api/auth';
import { AuthProvider } from '@/auth/auth-context';
import { LoginPage } from './index';

vi.mock('@/api/auth', () => ({
  authApi: {
    login: vi.fn(),
    platformHandoffExchange: vi.fn(),
    currentUser: vi.fn(),
    logout: vi.fn(),
  },
}));

const mockedAuthApi = vi.mocked(authApi);
const handoffTicket = '0123456789abcdef'.repeat(4);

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
  fireEvent.change(await screen.findByPlaceholderText('superadmin'), { target: { value: username } });
  fireEvent.change(screen.getByPlaceholderText('请输入密码'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: '进入控制台' }));
}

describe('LoginPage', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    window.history.replaceState({}, '', '/login');
    mockedAuthApi.logout.mockResolvedValue(undefined);
  });

  it('logs in a super admin with username and password', async () => {
    mockedAuthApi.login.mockResolvedValue({ accessToken: 'access', refreshToken: 'refresh' });
    mockedAuthApi.currentUser.mockResolvedValue({
      personId: 'person-1',
      sessionType: 'PLATFORM',
      username: 'superadmin',
      platformAdmin: true,
    });

    renderLogin();
    await submitCredentials('superadmin', '123456');

    expect(await screen.findByText('control home')).toBeInTheDocument();
    expect(mockedAuthApi.login).toHaveBeenCalledWith({ username: 'superadmin', password: '123456' });
    expect(localStorage.getItem('nebula-control.access-token')).toBe('access');
  });

  it('rejects a non super admin and clears the local session', async () => {
    mockedAuthApi.login.mockResolvedValue({ accessToken: 'access', refreshToken: 'refresh' });
    mockedAuthApi.currentUser.mockResolvedValue({
      personId: 'person-1',
      sessionType: 'PLATFORM',
      username: 'tenant-user',
      platformAdmin: false,
    });

    renderLogin();
    await submitCredentials('tenant-user', '123456');

    expect(await screen.findByText('该账号不是超级管理员，无权登录控制台。')).toBeInTheDocument();
    expect(mockedAuthApi.logout).toHaveBeenCalled();
    expect(localStorage.getItem('nebula-control.access-token')).toBeNull();
  });

  it('requires explicit confirmation before exchanging the one-time platform ticket', async () => {
    window.history.replaceState({}, '', `/login#platform-handoff=${handoffTicket}`);
    mockedAuthApi.platformHandoffExchange.mockImplementation(async (ticket) => {
      expect(ticket).toBe(handoffTicket);
      expect(window.location.hash).toBe('');
      return { accessToken: 'platform-access', refreshToken: 'platform-refresh' };
    });
    mockedAuthApi.currentUser.mockResolvedValue({
      personId: 'person-1',
      sessionType: 'PLATFORM',
      username: 'superadmin',
      platformAdmin: true,
    });

    renderLogin();

    expect(await screen.findByRole('button', { name: '继续进入控制台' })).toBeInTheDocument();
    expect(mockedAuthApi.platformHandoffExchange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '继续进入控制台' }));

    expect(await screen.findByText('control home')).toBeInTheDocument();
    expect(mockedAuthApi.platformHandoffExchange).toHaveBeenCalledWith(handoffTicket);
    expect(mockedAuthApi.platformHandoffExchange).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('nebula-control.access-token')).toBe('platform-access');
    expect(window.location.hash).toBe('');
  });

  it('clears the handoff fragment and does not persist ticket or tokens when exchange fails', async () => {
    window.history.replaceState({}, '', `/login#platform-handoff=${handoffTicket}`);
    mockedAuthApi.platformHandoffExchange.mockRejectedValue(new Error('交换失败'));

    renderLogin();

    fireEvent.click(await screen.findByRole('button', { name: '继续进入控制台' }));
    expect(await screen.findByText('交换失败')).toBeInTheDocument();
    expect(mockedAuthApi.platformHandoffExchange).toHaveBeenCalledWith(handoffTicket);
    expect(window.location.hash).toBe('');
    expect(localStorage.getItem('nebula-control.access-token')).toBeNull();
    expect(localStorage.getItem('nebula-control.refresh-token')).toBeNull();
  });

  it('clears exchanged tokens when the current user is not a platform administrator', async () => {
    window.history.replaceState({}, '', `/login#platform-handoff=${handoffTicket}`);
    mockedAuthApi.platformHandoffExchange.mockResolvedValue({
      accessToken: 'platform-access',
      refreshToken: 'platform-refresh',
    });
    mockedAuthApi.currentUser.mockResolvedValue({
      personId: 'person-1',
      sessionType: 'PLATFORM',
      username: 'tenant-user',
      platformAdmin: false,
    });

    renderLogin();

    fireEvent.click(await screen.findByRole('button', { name: '继续进入控制台' }));
    expect(await screen.findByText('该账号不是超级管理员，无权登录控制台。')).toBeInTheDocument();
    expect(mockedAuthApi.logout).toHaveBeenCalled();
    expect(localStorage.getItem('nebula-control.access-token')).toBeNull();
    expect(localStorage.getItem('nebula-control.refresh-token')).toBeNull();
    expect(window.location.hash).toBe('');
  });
});
