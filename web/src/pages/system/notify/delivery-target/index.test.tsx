import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NebulaProvider } from '@/providers/nebula-provider';
import type { NotifyDeliveryTargetService } from '@/services/notify-delivery-target';
import { useAuthStore } from '@/stores/auth-store';
import { DeliveryTargetManagementPage } from './index';

const target = {
  id: 'target-1', targetName: 'Ops', name: 'Ops', remark: 'Release duty',
  userChannels: [], additionalEmails: ['ops@example.com'], webhookTargetIds: [],
};

function renderPage(permissions: string[] = [
  'NOTIFY_DELIVERY_TARGET_QUERY', 'NOTIFY_DELIVERY_TARGET_CREATE', 'NOTIFY_DELIVERY_TARGET_EDIT', 'NOTIFY_DELIVERY_TARGET_DELETE',
]) {
  const service = {
    pageNotifyDeliveryTargets: vi.fn().mockResolvedValue({ data: [target], total: 1 }),
    getNotifyDeliveryTarget: vi.fn().mockResolvedValue(target),
    createNotifyDeliveryTarget: vi.fn().mockResolvedValue('target-2'),
    updateNotifyDeliveryTarget: vi.fn().mockResolvedValue('target-1'),
    deleteNotifyDeliveryTarget: vi.fn().mockResolvedValue(undefined),
    listNotifyDeliveryTargets: vi.fn().mockResolvedValue([target]),
  } satisfies NotifyDeliveryTargetService;
  const loadOptions = vi.fn().mockResolvedValue({ schemes: [], webhooks: [] });
  render(<NebulaProvider><DeliveryTargetManagementPage service={service} loadOptions={loadOptions} /></NebulaProvider>);
  act(() => {
    useAuthStore.getState().setUser({ id: 'operator', name: 'Operator', roles: [], permissions });
  });
  return { service, loadOptions };
}

afterEach(() => {
  cleanup();
  act(() => useAuthStore.getState().clearUser());
});

describe('DeliveryTargetManagementPage', () => {
  it('lists targets without looking up editor options', async () => {
    const { loadOptions } = renderPage(['NOTIFY_DELIVERY_TARGET_QUERY']);
    expect(await screen.findByText('Ops')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '新增投递目标' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '编辑 Ops' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '删除 Ops' })).not.toBeInTheDocument();
    expect(loadOptions).not.toHaveBeenCalled();
  });

  it('requires at least one destination before creating a target', async () => {
    const user = userEvent.setup();
    const { service } = renderPage();
    await user.click(await screen.findByRole('button', { name: '新增投递目标' }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.type(await dialog.findByRole('textbox', { name: '目标名称' }), '  QA  ');
    await user.click(dialog.getByRole('button', { name: /保\s*存/ }));
    expect(await dialog.findByText('请至少配置一种投递方式')).toBeInTheDocument();
    expect(service.createNotifyDeliveryTarget).not.toHaveBeenCalled();
  });

  it('creates an email-only target when selector data is unavailable', async () => {
    const user = userEvent.setup();
    const { service, loadOptions } = renderPage(['NOTIFY_DELIVERY_TARGET_QUERY', 'NOTIFY_DELIVERY_TARGET_CREATE']);
    loadOptions.mockRejectedValueOnce(new Error('Selector unavailable'));
    await user.click(await screen.findByRole('button', { name: '新增投递目标' }));
    const dialog = within(await screen.findByRole('dialog'));
    expect(await dialog.findByText('无法加载收件人方案')).toBeInTheDocument();
    await user.type(dialog.getByRole('textbox', { name: '目标名称' }), '  QA  ');
    const emails = dialog.getByRole('textbox', { name: '附加邮箱' });
    await user.type(emails, 'invalid');
    await user.click(dialog.getByRole('button', { name: /保\s*存/ }));
    expect(await dialog.findByText('请输入有效的邮箱地址')).toBeInTheDocument();
    expect(service.createNotifyDeliveryTarget).not.toHaveBeenCalled();
    await user.clear(emails);
    await user.type(emails, 'qa@example.com');
    await user.click(dialog.getByRole('button', { name: /保\s*存/ }));
    await waitFor(() => expect(service.createNotifyDeliveryTarget).toHaveBeenCalledWith({
      targetName: 'QA', userChannels: [], additionalEmails: ['qa@example.com'], webhookTargetIds: [],
    }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('edits a target with a normalized list of emails', async () => {
    const user = userEvent.setup();
    const { service } = renderPage();
    await user.click(await screen.findByRole('button', { name: '编辑 Ops' }));
    const dialog = within(await screen.findByRole('dialog'));
    const emails = await dialog.findByRole('textbox', { name: '附加邮箱' });
    expect(service.getNotifyDeliveryTarget).toHaveBeenCalledWith('target-1');
    await waitFor(() => expect(emails).toHaveValue('ops@example.com'));
    await user.type(emails, ', qa@EXAMPLE.COM; qa@example.com');
    await user.click(dialog.getByRole('button', { name: /保\s*存/ }));
    await waitFor(() => expect(service.updateNotifyDeliveryTarget).toHaveBeenCalledWith('target-1', {
      targetName: 'Ops', remark: 'Release duty', userChannels: [],
      additionalEmails: ['ops@example.com', 'qa@example.com'], webhookTargetIds: [],
    }));
  });

  it('deletes a target only after confirmation', async () => {
    const user = userEvent.setup();
    const { service } = renderPage(['NOTIFY_DELIVERY_TARGET_QUERY', 'NOTIFY_DELIVERY_TARGET_DELETE']);
    await user.click(await screen.findByRole('button', { name: '删除 Ops' }));
    expect(service.deleteNotifyDeliveryTarget).not.toHaveBeenCalled();
    await user.click(await screen.findByRole('button', { name: /^删\s*除$/ }));
    await waitFor(() => expect(service.deleteNotifyDeliveryTarget).toHaveBeenCalledExactlyOnceWith('target-1'));
  });
});
