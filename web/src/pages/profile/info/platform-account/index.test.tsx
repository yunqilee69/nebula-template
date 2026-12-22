import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NebulaLocale } from '@/i18n/types';
import { NebulaProvider } from '@/providers/nebula-provider';
import { requestClient } from '@/request/request';
import { RouteGuard } from '@/route/route-guard';
import { useAuthStore } from '@/stores/auth-store';
import { useLocaleStore } from '@/stores/locale-store';
import { echoAuthAdapter } from '@/test/auth-test-helpers';
import type { ApiResult, CurrentUser } from '@/types/auth';
import { resolveSessionExpired } from '@/utils/auth/session-expired';
import { captureAuthTokenSnapshot, clearAuthTokens, saveAuthTokens } from '@/utils/auth/token-session';
import { PlatformAccountPanel } from './index';

const tenantUser: CurrentUser = {
  id: 'tenant-member',
  name: 'Example Person',
  personId: 'person-1',
  tenantId: 'tenant-1',
  roles: [],
  permissions: [],
};
const newPassword = 'Example-new-password-42!';
const originalAdapter = requestClient.defaults.adapter;

function success(data: unknown): ApiResult<unknown> {
  return { code: '0', message: 'success', data };
}

function renderPanel(passwordSet: unknown, locale: NebulaLocale = 'en-US', phoneVerified = false) {
  act(() => {
    useLocaleStore.getState().setLocale(locale);
    saveAuthTokens({ accessToken: 'tenant-access', refreshToken: 'tenant-refresh' });
    useAuthStore.getState().setUser(tenantUser);
  });
  const person = {
    id: 'person-1',
    username: 'example-person',
    displayName: 'Example Person',
    status: 'ACTIVE',
    platformAdmin: false,
    emailVerified: false,
    phoneVerified,
    ...(passwordSet === undefined ? {} : { passwordSet }),
  };
  const passwordRequest = vi.fn(async (_config: InternalAxiosRequestConfig) => success(null));
  const renameRequest = vi.fn(async (_config: InternalAxiosRequestConfig) => success({
    ...person,
    username: 'renamed-person',
  }));
  const contactCodeRequest = vi.fn(async (_config: InternalAxiosRequestConfig) => success(null));
  const contactUpdateRequest = vi.fn(async (_config: InternalAxiosRequestConfig) => success(person));
  const contactRemoveRequest = vi.fn(async (_config: InternalAxiosRequestConfig) => success({ ...person, phoneVerified: false }));
  const refreshRequest = vi.fn(async (_config: InternalAxiosRequestConfig) => success({
    accessToken: 'replacement-access-refreshed', refreshToken: 'replacement-refresh-rotated',
  }));
  requestClient.defaults.adapter = async (config) => {
    let data: ApiResult<unknown>;
    switch (`${config.method} ${config.url}`) {
      case 'get /api/auth/account/person': data = success(person); break;
      case 'get /api/auth/account/person/tenants':
      case 'get /api/auth/account/person/links': data = success([]); break;
      case 'put /api/auth/account/person/password': data = await passwordRequest(config); break;
      case 'put /api/auth/account/person/username': data = await renameRequest(config); break;
      case 'post /api/auth/account/person/contacts/email/code':
      case 'post /api/auth/account/person/contacts/phone/code': data = await contactCodeRequest(config); break;
      case 'put /api/auth/account/person/contacts/email':
      case 'put /api/auth/account/person/contacts/phone': data = await contactUpdateRequest(config); break;
      case 'delete /api/auth/account/person/contacts/email':
      case 'delete /api/auth/account/person/contacts/phone': data = await contactRemoveRequest(config); break;
      case 'post /api/auth/refresh': data = await refreshRequest(config); break;
      default: throw new Error(`Unexpected request: ${config.method} ${config.url}`);
    }
    return { data, status: 200, statusText: 'OK', headers: {}, config };
  };

  render(
    <MemoryRouter initialEntries={['/profile/info?tab=platform']}>
      <NebulaProvider authAdapter={echoAuthAdapter}>
        <Routes>
          <Route path="/profile/info" element={<RouteGuard requiresAuth><PlatformAccountPanel /></RouteGuard>} />
          <Route path="/login" element={<h1>Sign in</h1>} />
        </Routes>
      </NebulaProvider>
    </MemoryRouter>,
  );
  return { passwordRequest, renameRequest, contactCodeRequest, contactUpdateRequest, contactRemoveRequest, refreshRequest, user: userEvent.setup() };
}

describe('platform account self-service (ACC-03 / WEB-06)', () => {
  afterEach(() => {
    cleanup();
    requestClient.defaults.adapter = originalAdapter;
    resolveSessionExpired();
    clearAuthTokens();
    useAuthStore.getState().clearUser();
    useLocaleStore.getState().setLocale('zh-CN');
  });

  it('lets a user without a password set one after confirming it', async () => {
    const { passwordRequest, user } = renderPanel(false);

    await screen.findByRole('heading', { name: 'Example Person' });
    expect(screen.queryByLabelText(/Current Password|当前密码|原密码/)).not.toBeInTheDocument();
    expect(screen.getByText(/A recent global sign-in is required.*sign in again/)).toBeInTheDocument();

    const submit = screen.getByRole('button', { name: 'Set Password' });
    const confirm = screen.getByLabelText('Confirm New Password');
    await user.type(screen.getByLabelText('New Password'), newPassword);
    await user.click(submit);
    expect(await screen.findByText('Confirm new password')).toBeInTheDocument();
    expect(confirm).toHaveAttribute('aria-invalid', 'true');
    expect(passwordRequest).not.toHaveBeenCalled();

    await user.type(confirm, 'not the same');
    await user.click(submit);
    expect(await screen.findByText('New passwords do not match')).toBeInTheDocument();
    expect(passwordRequest).not.toHaveBeenCalled();

    await user.clear(confirm);
    await user.type(confirm, newPassword);
    await user.click(submit);

    await waitFor(() => expect(passwordRequest).toHaveBeenCalledOnce());
    const [request] = passwordRequest.mock.calls[0];
    expect(JSON.parse(request.data)).toEqual({ newPassword });
    expect(request.headers.get('Authorization')).toBe('Bearer tenant-access');
  });

  it.each([true, undefined, null, 'false'])(
    'requires and sends the current password when passwordSet is %j',
    async (passwordSet) => {
      const { passwordRequest, user } = renderPanel(passwordSet);

      const current = await screen.findByLabelText('Current Password');
      const submit = screen.getByRole('button', { name: 'Change Password' });
      await user.type(screen.getByLabelText('New Password'), newPassword);
      await user.type(screen.getByLabelText('Confirm New Password'), newPassword);
      await user.click(submit);
      expect(await screen.findByText('Enter current password')).toBeInTheDocument();
      expect(passwordRequest).not.toHaveBeenCalled();

      await user.type(current, 'Example-current-password-3!');
      await user.click(submit);
      await waitFor(() => expect(passwordRequest).toHaveBeenCalledOnce());
      expect(JSON.parse(passwordRequest.mock.calls[0][0].data)).toEqual({
        oldPassword: 'Example-current-password-3!', newPassword,
      });
    },
  );

  it('shows server rejection through the standard notice while preserving the session', async () => {
    const { passwordRequest, user } = renderPanel(false, 'zh-CN');
    passwordRequest.mockResolvedValue({ code: 'auth.18005', message: '缺少接口权限', data: null });
    const session = captureAuthTokenSnapshot();

    const newField = await screen.findByLabelText('新密码');
    expect(screen.getByText(/近期登录过全局账号.*现有会话将失效.*重新登录/)).toBeInTheDocument();
    await user.type(newField, newPassword);
    await user.type(screen.getByLabelText('确认新密码'), newPassword);
    const submit = screen.getByRole('button', { name: '设置密码' });
    await user.click(submit);

    expect(await screen.findByText('缺少接口权限')).toBeInTheDocument();
    expect(submit).toBeEnabled();
    expect(captureAuthTokenSnapshot()).toEqual(session);
    expect(useAuthStore.getState().user).toEqual(tenantUser);
    expect(screen.queryByRole('heading', { name: 'Sign in' })).not.toBeInTheDocument();
  });

  it.each([false, true])('requires a new sign-in after password success when passwordSet is %j', async (passwordSet) => {
    const { user } = renderPanel(passwordSet);

    await user.type(await screen.findByLabelText('New Password'), newPassword);
    await user.type(screen.getByLabelText('Confirm New Password'), newPassword);
    if (passwordSet) await user.type(screen.getByLabelText('Current Password'), 'Example-current-password-3!');
    await user.click(screen.getByRole('button', { name: passwordSet ? 'Change Password' : 'Set Password' }));

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(captureAuthTokenSnapshot()).toMatchObject({ accessToken: null, refreshToken: null });
    expect(useAuthStore.getState().user).toBeNull();
  });

  it('does not clear a replacement login when the previous session’s password response arrives late', async () => {
    const { passwordRequest, user } = renderPanel(false);
    let resolveResponse!: (response: ApiResult<unknown>) => void;
    passwordRequest.mockReturnValue(new Promise((resolve) => { resolveResponse = resolve; }));

    await user.type(await screen.findByLabelText('New Password'), newPassword);
    await user.type(screen.getByLabelText('Confirm New Password'), newPassword);
    await user.click(screen.getByRole('button', { name: 'Set Password' }));
    await waitFor(() => expect(passwordRequest).toHaveBeenCalledOnce());

    const replacementUser = { ...tenantUser, id: 'replacement-member', personId: 'person-2' };
    act(() => {
      saveAuthTokens({ accessToken: 'replacement-access', refreshToken: 'replacement-refresh' });
      useAuthStore.getState().setUser(replacementUser);
    });
    const replacementSession = captureAuthTokenSnapshot();
    await user.clear(screen.getByLabelText('New Password'));
    await user.type(screen.getByLabelText('New Password'), 'Replacement-draft-86!');

    await act(async () => { resolveResponse(success(null)); });

    expect(screen.getByLabelText('New Password')).toHaveValue('Replacement-draft-86!');
    expect(captureAuthTokenSnapshot()).toEqual(replacementSession);
    expect(useAuthStore.getState().user).toEqual(replacementUser);
    expect(screen.queryByRole('heading', { name: 'Sign in' })).not.toBeInTheDocument();
  });

  it('renames the global username and requires a new sign-in after success', async () => {
    const { renameRequest, user } = renderPanel(false);

    await screen.findByRole('heading', { name: 'Example Person' });
    const usernameField = screen.getByLabelText(/Username|用户名/);
    await user.clear(usernameField);
    await user.type(usernameField, 'Renamed-Person');
    await user.click(screen.getByRole('button', { name: /Change username|修改用户名/ }));

    await waitFor(() => expect(renameRequest).toHaveBeenCalledOnce());
    expect(JSON.parse(renameRequest.mock.calls[0][0].data)).toEqual({ username: 'Renamed-Person' });
    expect(renameRequest.mock.calls[0][0].headers.get('Authorization')).toBe('Bearer tenant-access');
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(captureAuthTokenSnapshot()).toMatchObject({ accessToken: null, refreshToken: null });
    expect(useAuthStore.getState().user).toBeNull();
  });

  it('keeps the current session when the username update is rejected', async () => {
    const { renameRequest, user } = renderPanel(false);
    renameRequest.mockResolvedValue({ code: 'auth.18005', message: 'Username is already taken', data: null });
    const session = captureAuthTokenSnapshot();

    const usernameField = await screen.findByLabelText('Username');
    await user.clear(usernameField);
    await user.type(usernameField, 'another-person');
    const submit = screen.getByRole('button', { name: 'Change username' });
    await user.click(submit);

    expect(await screen.findByText('Username is already taken')).toBeInTheDocument();
    expect(submit).toBeEnabled();
    expect(captureAuthTokenSnapshot()).toEqual(session);
    expect(useAuthStore.getState().user).toEqual(tenantUser);
    expect(screen.queryByRole('heading', { name: 'Sign in' })).not.toBeInTheDocument();
  });

  it('does not clear a replacement login when the previous username response arrives late', async () => {
    const { renameRequest, user } = renderPanel(false);
    let resolveResponse!: (response: ApiResult<unknown>) => void;
    renameRequest.mockReturnValue(new Promise((resolve) => { resolveResponse = resolve; }));

    const usernameField = await screen.findByLabelText('Username');
    await user.clear(usernameField);
    await user.type(usernameField, 'renamed-person');
    await user.click(screen.getByRole('button', { name: 'Change username' }));
    await waitFor(() => expect(renameRequest).toHaveBeenCalledOnce());

    const replacementUser = { ...tenantUser, id: 'replacement-member', personId: 'person-2' };
    act(() => {
      saveAuthTokens({ accessToken: 'replacement-access', refreshToken: 'replacement-refresh' });
      useAuthStore.getState().setUser(replacementUser);
    });
    const replacementSession = captureAuthTokenSnapshot();
    await user.clear(usernameField);
    await user.type(usernameField, 'Replacement-Draft');

    await act(async () => { resolveResponse(success({ ...tenantUser, username: 'renamed-person' })); });

    expect(usernameField).toHaveValue('Replacement-Draft');
    expect(captureAuthTokenSnapshot()).toEqual(replacementSession);
    expect(useAuthStore.getState().user).toEqual(replacementUser);
    expect(screen.queryByRole('heading', { name: 'Sign in' })).not.toBeInTheDocument();
  });

  it('verifies a new personal email before updating it and then requires a new sign-in', async () => {
    const { contactCodeRequest, contactUpdateRequest, user } = renderPanel(false);

    const emailField = await screen.findByLabelText('Personal email');
    await user.type(emailField, 'person@example.com');
    await user.click(screen.getByRole('button', { name: 'Send email code' }));
    await waitFor(() => expect(contactCodeRequest).toHaveBeenCalledOnce());
    expect(JSON.parse(contactCodeRequest.mock.calls[0][0].data)).toEqual({ contact: 'person@example.com' });

    await user.type(screen.getByLabelText('Email verification code'), '821654');
    await user.click(screen.getByRole('button', { name: 'Verify and update email' }));

    await waitFor(() => expect(contactUpdateRequest).toHaveBeenCalledOnce());
    expect(contactUpdateRequest.mock.calls[0][0].url).toBe('/api/auth/account/person/contacts/email');
    expect(JSON.parse(contactUpdateRequest.mock.calls[0][0].data)).toEqual({ contact: 'person@example.com', code: '821654' });
    expect(contactUpdateRequest.mock.calls[0][0].headers.get('Authorization')).toBe('Bearer tenant-access');
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(useAuthStore.getState().user).toBeNull();
  });

  it('requires a new verification code when the contact changes after requesting one', async () => {
    const { contactCodeRequest, contactUpdateRequest, user } = renderPanel(false);

    const emailField = await screen.findByLabelText('Personal email');
    await user.type(emailField, 'person@example.com');
    await user.click(screen.getByRole('button', { name: 'Send email code' }));
    await waitFor(() => expect(contactCodeRequest).toHaveBeenCalledOnce());

    await user.clear(emailField);
    await user.type(emailField, 'other@example.com');
    await user.type(screen.getByLabelText('Email verification code'), '821654');
    await user.click(screen.getByRole('button', { name: 'Verify and update email' }));

    expect(await screen.findByText('Request a verification code for this email first.')).toBeInTheDocument();
    expect(contactCodeRequest).toHaveBeenCalledOnce();
    expect(contactUpdateRequest).not.toHaveBeenCalled();
    expect(useAuthStore.getState().user).toEqual(tenantUser);
  });

  it('uses the phone endpoints and preserves the current session when verification fails', async () => {
    const { contactCodeRequest, contactUpdateRequest, user } = renderPanel(false);
    contactUpdateRequest.mockResolvedValue({ code: 'TEST_INVALID_CODE', message: 'The verification code is invalid', data: null });

    await user.type(await screen.findByLabelText('Personal phone'), '+8613800138000');
    await user.click(screen.getByRole('button', { name: 'Send phone code' }));
    expect(await screen.findByText('Verification code sent.')).toBeInTheDocument();
    expect(contactCodeRequest.mock.calls[0][0].url).toBe('/api/auth/account/person/contacts/phone/code');

    await user.type(screen.getByLabelText('Phone verification code'), '012345');
    await user.click(screen.getByRole('button', { name: 'Verify and update phone' }));

    expect(await screen.findByText('The verification code is invalid')).toBeInTheDocument();
    expect(contactUpdateRequest.mock.calls[0][0].url).toBe('/api/auth/account/person/contacts/phone');
    expect(JSON.parse(contactUpdateRequest.mock.calls[0][0].data)).toEqual({ contact: '+8613800138000', code: '012345' });
    expect(useAuthStore.getState().user).toEqual(tenantUser);
    expect(captureAuthTokenSnapshot().accessToken).toBe('tenant-access');
  });

  it('does not change a replacement login when a contact update succeeds late', async () => {
    const { contactUpdateRequest, user } = renderPanel(false);
    let resolveResponse!: (response: ApiResult<unknown>) => void;
    contactUpdateRequest.mockReturnValue(new Promise((resolve) => { resolveResponse = resolve; }));

    await user.type(await screen.findByLabelText('Personal email'), 'person@example.com');
    await user.click(screen.getByRole('button', { name: 'Send email code' }));
    await screen.findByText('Verification code sent.');
    await user.type(screen.getByLabelText('Email verification code'), '821654');
    await user.click(screen.getByRole('button', { name: 'Verify and update email' }));
    await waitFor(() => expect(contactUpdateRequest).toHaveBeenCalledOnce());

    const replacementUser = { ...tenantUser, id: 'replacement-member', personId: 'person-2' };
    act(() => {
      saveAuthTokens({ accessToken: 'replacement-access', refreshToken: 'replacement-refresh' });
      useAuthStore.getState().setUser(replacementUser);
    });
    const replacementSession = captureAuthTokenSnapshot();
    await act(async () => { resolveResponse(success({ emailVerified: true })); });

    expect(captureAuthTokenSnapshot()).toEqual(replacementSession);
    expect(useAuthStore.getState().user).toEqual(replacementUser);
    expect(screen.queryByText('Contact updated. Please sign in again.')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Sign in' })).not.toBeInTheDocument();
  });

  it.each([true, false])('does not retry an unauthorized contact update (replacement login: %s)', async (replaceLogin) => {
    const { contactUpdateRequest, refreshRequest, user } = renderPanel(false);
    let rejectResponse!: () => void;
    contactUpdateRequest.mockImplementationOnce((config) => new Promise((_, reject) => {
      rejectResponse = () => reject(new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, undefined, {
        data: {}, status: 401, statusText: 'Unauthorized', headers: {}, config,
      }));
    }));

    await user.type(await screen.findByLabelText('Personal email'), 'person@example.com');
    await user.click(screen.getByRole('button', { name: 'Send email code' }));
    await screen.findByText('Verification code sent.');
    await user.type(screen.getByLabelText('Email verification code'), '821654');
    await user.click(screen.getByRole('button', { name: 'Verify and update email' }));
    await waitFor(() => expect(contactUpdateRequest).toHaveBeenCalledOnce());

    const replacementUser = { ...tenantUser, id: 'replacement-member', personId: 'person-2' };
    if (replaceLogin) {
      act(() => {
        saveAuthTokens({ accessToken: 'replacement-access', refreshToken: 'replacement-refresh' });
        useAuthStore.getState().setUser(replacementUser);
      });
    }
    const session = captureAuthTokenSnapshot();
    await act(async () => { rejectResponse(); });

    expect(refreshRequest).not.toHaveBeenCalled();
    expect(contactUpdateRequest).toHaveBeenCalledOnce();
    if (replaceLogin) {
      expect(captureAuthTokenSnapshot()).toEqual(session);
      expect(useAuthStore.getState().user).toEqual(replacementUser);
    } else {
      expect(await screen.findByRole('dialog', { name: '登录状态已失效' })).toBeInTheDocument();
      expect(captureAuthTokenSnapshot()).toMatchObject({ accessToken: null, refreshToken: null });
      expect(useAuthStore.getState().user).toBeNull();
    }
  });

  it('removes only a verified contact after confirmation and then requires a new sign-in', async () => {
    const { contactRemoveRequest, user } = renderPanel(true, 'en-US', true);
    expect(await screen.findByText('A verified personal phone is on file.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove email' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Remove phone' }));
    expect(await screen.findByRole('dialog', { name: 'Remove this verified contact?' })).toBeInTheDocument();
    expect(contactRemoveRequest).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Confirm removal' }));

    await waitFor(() => expect(contactRemoveRequest).toHaveBeenCalledOnce());
    expect(contactRemoveRequest.mock.calls[0][0].url).toBe('/api/auth/account/person/contacts/phone');
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });
});
