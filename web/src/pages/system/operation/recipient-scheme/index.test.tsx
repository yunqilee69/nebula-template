import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NebulaProvider } from '@/providers/nebula-provider';
import { useLocaleStore } from '@/stores/locale-store';
import { clearAuthForTest, echoAuthAdapter, signInAsAdminForTest } from '@/test/auth-test-helpers';
import type { AuthManagementService } from '@/api/auth-management';
import type { RecipientSchemeService } from '@/api/recipient-scheme';
import { RecipientSchemeManagementPage } from './index';

function createService(overrides: Partial<RecipientSchemeService> = {}): RecipientSchemeService {
  return {
    create: vi.fn().mockResolvedValue('scheme-new'),
    update: vi.fn().mockResolvedValue('scheme-1'),
    get: vi.fn().mockResolvedValue({ id: 'scheme-1', schemeName: '研发团队', enabled: true, rules: [{ ruleType: 'ORG', ruleId: 'org-1', includeDescendants: true }] }),
    remove: vi.fn().mockResolvedValue(undefined),
    page: vi.fn().mockResolvedValue({ data: [{ id: 'scheme-1', schemeName: '研发团队', enabled: true, rules: [{ ruleType: 'ORG', ruleId: 'org-1', includeDescendants: true }] }], total: 1 }),
    ...overrides,
  };
}

type TestAuthService = Pick<AuthManagementService, 'getOrgTree' | 'listRoles' | 'pageUsers' | 'pageOrgs' | 'getUserDetail'>;

function createAuthService(): TestAuthService {
  const org = { id: 'org-1', name: '研发中心', code: 'RND', type: 'DEPARTMENT', status: 1 } as const;
  const person = { id: 'user-1', username: 'yunqi', nickname: '云起', status: 1 } as const;
  return {
    getOrgTree: vi.fn().mockResolvedValue([org]),
    listRoles: vi.fn().mockResolvedValue([{ id: 'role-1', name: '管理员', code: 'ADMIN', status: 1 }]),
    pageOrgs: vi.fn().mockResolvedValue({ data: [org], total: 1 }),
    pageUsers: vi.fn().mockResolvedValue({ data: [person], total: 1 }),
    getUserDetail: vi.fn().mockResolvedValue(person),
  };
}

function renderPage(service = createService(), authService = createAuthService()) {
  signInAsAdminForTest();
  return render(
    <NebulaProvider authAdapter={echoAuthAdapter}>
      <RecipientSchemeManagementPage service={service} authService={authService} />
    </NebulaProvider>,
  );
}

async function findDialog(title: string) {
  // Ant Design uses the same title ID for both dialogs in the test environment.
  const heading = await screen.findByText(title, { selector: '.ant-modal-title' });
  return within(heading.closest<HTMLElement>('[role="dialog"]')!);
}

describe('RecipientSchemeManagementPage', () => {
  beforeEach(() => useLocaleStore.getState().setLocale('zh-CN'));
  afterEach(() => { cleanup(); clearAuthForTest(); });

  it('lists recipient schemes and opens create form with rule controls', async () => {
    renderPage();
    expect(await screen.findByText('研发团队')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: /新建接收人方案/ }));
    expect(await screen.findByPlaceholderText('例如：研发中心全员')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /添加规则/ })).toBeInTheDocument();
  });

  it('requires at least one recipient rule before creating a scheme', async () => {
    const user = userEvent.setup();
    const service = createService({ page: vi.fn().mockResolvedValue({ data: [], total: 0 }) });
    renderPage(service);
    await user.click(await screen.findByRole('button', { name: /新建接收人方案/ }));
    await user.type(screen.getByPlaceholderText('例如：研发中心全员'), '无规则');
    await user.click(screen.getByRole('button', { name: /保\s*存/ }));
    expect(await screen.findByText('至少添加一条接收规则')).toBeInTheDocument();
    expect(service.create).not.toHaveBeenCalled();
  });

  it('creates an enabled org recipient scheme including descendants', async () => {
    const user = userEvent.setup();
    const service = createService({ page: vi.fn().mockResolvedValue({ data: [], total: 0 }) });
    const authService = createAuthService();
    renderPage(service, authService);
    await user.click(await screen.findByRole('button', { name: /新建接收人方案/ }));
    await user.type(screen.getByPlaceholderText('例如：研发中心全员'), '全研发');
    await user.click(screen.getByRole('button', { name: /添加规则/ }));
    await user.click(screen.getByRole('button', { name: '选择组织' }));
    const picker = await findDialog('选择组织');
    await user.click(await picker.findByRole('radio'));
    expect(authService.pageOrgs).toHaveBeenCalledWith(expect.objectContaining({ pageNum: 1, status: 1 }));
    await user.click(picker.getByRole('button', { name: /确认/ }));
    expect(screen.getByRole('switch', { name: '包含下级组织' })).toBeChecked();
    await user.click(screen.getByRole('button', { name: /保\s*存/ }));
    await waitFor(() => expect(service.create).toHaveBeenCalledWith({
      schemeName: '全研发',
      enabled: true,
      rules: [{ ruleType: 'ORG', ruleId: 'org-1', includeDescendants: true }],
    }));
  });

  it('clears the prior target and shows only the selected type controls', async () => {
    const user = userEvent.setup();
    const service = createService();
    renderPage(service);
    await user.click(await screen.findByRole('button', { name: '编辑 研发团队' }));
    const dialog = await findDialog('编辑接收人方案');
    await user.click(dialog.getByRole('combobox', { name: '规则类型' }));
    await user.click(await screen.findByText('角色', { selector: '.ant-select-item-option-content' }));
    expect(dialog.queryByRole('switch', { name: '包含下级组织' })).not.toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: /研发中心/ })).not.toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: /保\s*存/ }));
    expect(await dialog.findByText('请选择角色')).toBeInTheDocument();
    expect(service.update).not.toHaveBeenCalled();
    await user.click(dialog.getByRole('combobox', { name: '选择角色' }));
    await user.click(await screen.findByText('管理员 (ADMIN)', { selector: '.ant-select-item-option-content' }));
    await user.click(dialog.getByRole('button', { name: /保\s*存/ }));
    await waitFor(() => expect(service.update).toHaveBeenCalledOnce());
    expect(vi.mocked(service.update).mock.calls[0]).toStrictEqual(['scheme-1', {
      schemeName: '研发团队',
      enabled: true,
      rules: [{ ruleType: 'ROLE', ruleId: 'role-1' }],
    }]);
  });

  it('selects a user from a later page and submits a mixed scheme', async () => {
    const user = userEvent.setup();
    const service = createService();
    const authService = createAuthService();
    vi.mocked(authService.pageUsers).mockResolvedValueOnce({ data: [], total: 11 });
    renderPage(service, authService);
    await user.click(await screen.findByRole('button', { name: '编辑 研发团队' }));
    const dialog = await findDialog('编辑接收人方案');
    await user.click(dialog.getByRole('button', { name: '添加规则' }));
    await user.click(dialog.getAllByRole('combobox', { name: '规则类型' })[1]);
    await user.click(await screen.findByText('用户', { selector: '.ant-select-item-option-content' }));
    expect(dialog.getAllByRole('switch', { name: '包含下级组织' })).toHaveLength(1);
    expect(authService.pageUsers).not.toHaveBeenCalled();
    await user.click(dialog.getByRole('button', { name: '选择用户' }));
    const picker = await findDialog('选择用户');
    await user.click(await picker.findByTitle('2'));
    expect(authService.pageUsers).toHaveBeenLastCalledWith(expect.objectContaining({ pageNum: 2, status: 1 }));
    await user.click(await picker.findByRole('radio'));
    await user.click(picker.getByRole('button', { name: /确认/ }));
    expect(dialog.getByRole('button', { name: '云起 (yunqi)' })).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: /保\s*存/ }));
    await waitFor(() => expect(service.update).toHaveBeenCalledOnce());
    expect(vi.mocked(service.update).mock.calls[0]).toStrictEqual(['scheme-1', {
      schemeName: '研发团队',
      enabled: true,
      rules: [{ ruleType: 'ORG', ruleId: 'org-1', includeDescendants: true }, { ruleType: 'USER', ruleId: 'user-1' }],
    }]);
  });

  it('shows stored target names in the list and when opening an existing scheme', async () => {
    const user = userEvent.setup();
    const scheme = {
      id: 'scheme-1',
      schemeName: '值班组',
      enabled: true,
      rules: [
        { ruleType: 'USER', ruleId: 'user-1' },
        { ruleType: 'ROLE', ruleId: 'role-1' },
        { ruleType: 'ORG', ruleId: 'org-1', includeDescendants: false },
      ],
    } as const;
    renderPage(createService({
      page: vi.fn().mockResolvedValue({ data: [scheme], total: 1 }),
      get: vi.fn().mockResolvedValue(scheme),
    }));
    expect(await screen.findByText('用户 · 云起')).toBeInTheDocument();
    expect(screen.getByText('角色 · 管理员')).toBeInTheDocument();
    expect(screen.getByText('组织 · 研发中心')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '编辑 值班组' }));
    const dialog = await findDialog('编辑接收人方案');
    expect(await dialog.findByRole('button', { name: '云起 (yunqi)' })).toBeInTheDocument();
    expect(dialog.getByText('管理员 (ADMIN)')).toBeInTheDocument();
    expect(dialog.getByRole('switch', { name: '包含下级组织' })).not.toBeChecked();
  });
});
