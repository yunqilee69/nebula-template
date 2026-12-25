import { render, screen, waitFor } from '@testing-library/react';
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

function createAuthService(): Pick<AuthManagementService, 'getOrgTree' | 'listRoles' | 'pageUsers'> {
  return {
    getOrgTree: vi.fn().mockResolvedValue([{ id: 'org-1', name: '研发中心', code: 'RND', type: 'DEPARTMENT', status: 1 }]),
    listRoles: vi.fn().mockResolvedValue([{ id: 'role-1', name: '管理员', code: 'ADMIN', status: 1 }]),
    pageUsers: vi.fn().mockResolvedValue({ data: [{ id: 'user-1', username: 'yunqi', nickname: '云起', status: 1 }], total: 1 }),
  };
}

function renderPage(service = createService()) {
  signInAsAdminForTest();
  return { service, ...render(<NebulaProvider authAdapter={echoAuthAdapter}><RecipientSchemeManagementPage service={service} authService={createAuthService()} /></NebulaProvider>) };
}

describe('RecipientSchemeManagementPage', () => {
  beforeEach(() => useLocaleStore.getState().setLocale('zh-CN'));
  afterEach(() => { useLocaleStore.getState().setLocale('zh-CN'); clearAuthForTest(); });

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
    await waitFor(() => expect(service.create).not.toHaveBeenCalled());
    expect(service.create).not.toHaveBeenCalled();
  });

  it('creates an enabled org recipient scheme including descendants', async () => {
    const user = userEvent.setup();
    const service = createService({ page: vi.fn().mockResolvedValue({ data: [], total: 0 }) });
    renderPage(service);
    await user.click(await screen.findByRole('button', { name: /新建接收人方案/ }));
    await user.type(screen.getByPlaceholderText('例如：研发中心全员'), '全研发');
    await user.click(screen.getByRole('button', { name: /添加规则/ }));
    await user.click(screen.getByLabelText('规则对象'));
    await user.click(await screen.findByText(/研发中心/));
    expect(screen.getByLabelText('包含下级组织')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /保\s*存/ }));
    await waitFor(() => expect(service.create).toHaveBeenCalledWith({
      schemeName: '全研发',
      enabled: true,
      rules: [{ ruleType: 'ORG', ruleId: 'org-1', includeDescendants: true }],
    }));
  });
});
