import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/stores/auth-store';
import { saveAuthTokens, clearAuthTokens } from '@/utils/auth/token-session';
import type { CurrentUser } from '@/types/auth';
import { personService } from '@/api/person';
import { AssociationPanel } from './association-panel';
import { NebulaBusinessError } from '@/request/create-request-client';

const ASSOCIATION_NOTICE = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('@/hooks/use-notice', () => ({ useNotice: () => ASSOCIATION_NOTICE }));

const user: CurrentUser = {
  id: 'member-1', name: 'Alice', tenantId: 'tenant-1', sessionType: 'TENANT',
  authenticationScope: 'ENTERPRISE', loginType: 'OAUTH2', roles: [], permissions: [],
};

function renderPanel() {
  useAuthStore.getState().setUser(user);
  saveAuthTokens({ accessToken: 'enterprise-access', refreshToken: 'enterprise-refresh', tenantCode: 'acme' });
  return render(<AssociationPanel />);
}

describe('AssociationPanel', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.clearAllMocks();
    clearAuthTokens();
    useAuthStore.getState().clearUser();
  });

  it('requires credential verification before showing the destructive confirmation', async () => {
    const userEventApi = userEvent.setup();
    vi.spyOn(personService, 'associateTicket').mockResolvedValue({ ticket: 'ticket-1' });
    vi.spyOn(personService, 'associateComplete').mockResolvedValue(undefined);
    renderPanel();

    await userEventApi.type(screen.getByLabelText('全局用户名'), 'global-user');
    await userEventApi.type(screen.getByLabelText('全局密码'), 'global-secret');
    await userEventApi.click(screen.getByRole('button', { name: /验证并继续/ }));

    await waitFor(() => expect(screen.getByRole('dialog', { name: '确认关联已有全局账号' })).toBeInTheDocument());
    expect(screen.getByText(/当前企业成员将关联到刚刚验证的全局账号/)).toBeInTheDocument();
    expect(screen.getByLabelText('全局密码')).toHaveValue('');
    expect(personService.associateComplete).not.toHaveBeenCalled();
  });

  it('clears credentials and the current session after a confirmed association', async () => {
    const userEventApi = userEvent.setup();
    vi.spyOn(personService, 'associateTicket').mockResolvedValue({ ticket: 'ticket-2' });
    vi.spyOn(personService, 'associateComplete').mockResolvedValue(undefined);
    renderPanel();

    await userEventApi.type(screen.getByLabelText('全局用户名'), 'global-user');
    await userEventApi.type(screen.getByLabelText('全局密码'), 'global-secret');
    await userEventApi.click(screen.getByRole('button', { name: /验证并继续/ }));
    await userEventApi.click(await screen.findByRole('button', { name: '确认关联' }));

    await waitFor(() => expect(personService.associateComplete).toHaveBeenCalledWith('ticket-2', expect.anything()));
    expect(screen.queryByLabelText('全局密码')).not.toBeInTheDocument();
    expect(useAuthStore.getState().user).toBeNull();
  });

  it('clears the password and requires another verification after ticket failure', async () => {
    const userEventApi = userEvent.setup();
    const associateTicket = vi.spyOn(personService, 'associateTicket')
      .mockRejectedValueOnce(new Error('invalid credentials'))
      .mockResolvedValueOnce({ ticket: 'ticket-retry' });
    renderPanel();

    await userEventApi.type(screen.getByLabelText('全局用户名'), 'global-user');
    await userEventApi.type(screen.getByLabelText('全局密码'), 'wrong-secret');
    await userEventApi.click(screen.getByRole('button', { name: /验证并继续/ }));

    await waitFor(() => expect(screen.getByLabelText('全局密码')).toHaveValue(''));
    expect(screen.queryByRole('dialog', { name: '确认关联已有全局账号' })).not.toBeInTheDocument();
    await userEventApi.type(screen.getByLabelText('全局用户名'), 'global-user');
    await userEventApi.type(screen.getByLabelText('全局密码'), 'correct-secret');
    await userEventApi.click(screen.getByRole('button', { name: /验证并继续/ }));

    await screen.findByRole('dialog', { name: '确认关联已有全局账号' });
    expect(associateTicket).toHaveBeenCalledTimes(2);
  });

  it('does not request a ticket after the enterprise bearer has disappeared', async () => {
    const userEventApi = userEvent.setup();
    const associateTicket = vi.spyOn(personService, 'associateTicket').mockResolvedValue({ ticket: 'ticket-unused' });
    renderPanel();
    await userEventApi.type(screen.getByLabelText('全局用户名'), 'global-user');
    await userEventApi.type(screen.getByLabelText('全局密码'), 'global-secret');

    clearAuthTokens();
    await userEventApi.click(screen.getByRole('button', { name: /验证并继续/ }));

    expect(associateTicket).not.toHaveBeenCalled();
    expect(screen.getByLabelText('全局密码')).toHaveValue('');
  });

  it('discards an issued ticket instead of completing with a replacement session', async () => {
    const userEventApi = userEvent.setup();
    const associateComplete = vi.spyOn(personService, 'associateComplete').mockResolvedValue(undefined);
    vi.spyOn(personService, 'associateTicket').mockResolvedValue({ ticket: 'ticket-stale' });
    renderPanel();

    await userEventApi.type(screen.getByLabelText('全局用户名'), 'global-user');
    await userEventApi.type(screen.getByLabelText('全局密码'), 'global-secret');
    await userEventApi.click(screen.getByRole('button', { name: /验证并继续/ }));
    await screen.findByRole('dialog', { name: '确认关联已有全局账号' });

    saveAuthTokens({ accessToken: 'replacement-access', refreshToken: 'replacement-refresh', tenantCode: 'acme' });
    await userEventApi.click(screen.getByRole('button', { name: '确认关联' }));

    await waitFor(() => expect(screen.queryByRole('dialog', { name: '确认关联已有全局账号' })).not.toBeInTheDocument());
    expect(associateComplete).not.toHaveBeenCalled();
    expect(useAuthStore.getState().user).toEqual(user);
    expect(screen.getByLabelText('全局密码')).toHaveValue('');
  });

  it('shows conflict guidance when the target account already belongs to this tenant', async () => {
    const userEventApi = userEvent.setup();
    vi.spyOn(personService, 'associateTicket').mockResolvedValue({ ticket: 'ticket-conflict' });
    vi.spyOn(personService, 'associateComplete').mockRejectedValue(
      new NebulaBusinessError('auth.19018', 'auth.19018'),
    );
    renderPanel();

    await userEventApi.type(screen.getByLabelText('全局用户名'), 'global-user');
    await userEventApi.type(screen.getByLabelText('全局密码'), 'global-secret');
    await userEventApi.click(screen.getByRole('button', { name: /验证并继续/ }));
    await userEventApi.click(await screen.findByRole('button', { name: '确认关联' }));

    await waitFor(() => expect(ASSOCIATION_NOTICE.error).toHaveBeenCalledWith(
      expect.stringContaining('该全局账号已关联本企业其他成员'),
    ));
    expect(ASSOCIATION_NOTICE.error).toHaveBeenCalledWith(
      expect.stringContaining('请改用未关联本企业成员的账号，或联系企业管理员处理'),
    );
  });

  it.each([
    ['TENANT', 'GLOBAL', 'OAUTH2'],
    ['TENANT', 'ENTERPRISE', 'PASSWORD'],
    ['PLATFORM', 'ENTERPRISE', 'OAUTH2'],
  ])('does not render for %s/%s/%s sessions', (sessionType, authenticationScope, loginType) => {
    useAuthStore.getState().setUser({ ...user, sessionType, authenticationScope, loginType });

    render(<AssociationPanel />);

    expect(screen.queryByRole('heading', { name: '关联已有全局账号' })).not.toBeInTheDocument();
  });
});
