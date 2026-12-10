import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NebulaProvider } from '@/providers/nebula-provider';
import { clearAuthForTest, echoAuthAdapter, signInAsAdminForTest } from '@/test/auth-test-helpers';
import { useLocaleStore } from '@/stores/locale-store';
import type { I18nService } from '@/api/i18n';
import type { I18nBaselineKey, I18nMessage } from '@/types/i18n';
import { applyLocalI18nOverrideChange } from '@/i18n/overrides';
import { I18nMessagePage } from './index';

vi.mock('@/i18n/overrides', () => ({
  applyLocalI18nOverrideChange: vi.fn().mockReturnValue(true),
}));

const mockedApplyLocalChange = vi.mocked(applyLocalI18nOverrideChange);

function createService(overrides: Partial<I18nService> = {}): I18nService {
  return {
    pageMessages: overrides.pageMessages ?? vi.fn().mockResolvedValue({ data: [], total: 0 }),
    saveMessage: overrides.saveMessage ?? vi.fn().mockResolvedValue(undefined),
    deleteMessage: overrides.deleteMessage ?? vi.fn().mockResolvedValue(undefined),
    getBaselineKeys: overrides.getBaselineKeys ?? vi.fn().mockResolvedValue([]),
  };
}

function renderPage(service: I18nService) {
  signInAsAdminForTest();
  return render(
    <NebulaProvider authAdapter={echoAuthAdapter}>
      <I18nMessagePage service={service} />
    </NebulaProvider>,
  );
}

const frontendMessage: I18nMessage = {
  id: 'msg-1',
  scope: 'FRONTEND',
  messageKey: 'layout.headerUser.logout',
  locale: 'zh-CN',
  content: '退出系统',
  moduleCode: 'layout',
  remark: '更简洁的措辞',
  updateTime: '2026-12-09T13:05:00',
};

const commonMessage: I18nMessage = {
  id: 'msg-common',
  scope: 'FRONTEND',
  messageKey: 'common.actions.confirm',
  locale: 'zh-CN',
  content: '确定',
  moduleCode: 'common',
};

const backendMessage: I18nMessage = {
  id: 'msg-backend',
  scope: 'BACKEND',
  messageKey: 'auth.10004',
  locale: 'zh-CN',
  content: '登录失败，请联系管理员',
  moduleCode: 'auth',
  updateTime: '2026-12-09T13:06:00',
};

const backendBaselineKeys: I18nBaselineKey[] = [
  { messageKey: 'auth.10004', moduleCode: 'auth', content: '用户名或密码错误' },
  { messageKey: 'auth.10005', moduleCode: 'auth', content: '账号已被锁定' },
];

async function clickLastTextMatch(user: ReturnType<typeof userEvent.setup>, text: string | RegExp) {
  const matches = await screen.findAllByText(text);
  await user.click(matches[matches.length - 1]);
}

beforeEach(() => {
  useLocaleStore.getState().setLocale('zh-CN');
});

afterEach(() => {
  useLocaleStore.getState().setLocale('zh-CN');
  clearAuthForTest();
  vi.clearAllMocks();
});

describe('I18nMessagePage', () => {
  it('lists frontend overrides with the local baseline text', async () => {
    const pageMessages = vi.fn().mockResolvedValue({ data: [frontendMessage], total: 1 });
    const service = createService({ pageMessages });

    renderPage(service);

    expect(await screen.findByText('layout.headerUser.logout')).toBeInTheDocument();
    expect(screen.getByText('退出系统')).toBeInTheDocument();
    expect(screen.getByText('退出登录')).toBeInTheDocument();
    expect(screen.getByText('更简洁的措辞')).toBeInTheDocument();

    await waitFor(() => {
      expect(pageMessages).toHaveBeenCalledWith(expect.objectContaining({
        scope: 'FRONTEND',
        pageNum: 1,
      }));
    });
  });

  it('switches to the backend error-message scope and shows baseline from /baseline-keys', async () => {
    const user = userEvent.setup();
    const pageMessages = vi.fn().mockImplementation(async (query: { scope: string }) => ({
      data: query.scope === 'BACKEND' ? [backendMessage] : [],
      total: query.scope === 'BACKEND' ? 1 : 0,
    }));
    const getBaselineKeys = vi.fn().mockResolvedValue(backendBaselineKeys);
    const service = createService({ pageMessages, getBaselineKeys });

    renderPage(service);

    await user.click(screen.getByRole('tab', { name: '错误消息' }));

    expect(await screen.findByText('auth.10004')).toBeInTheDocument();
    expect(screen.getByText('登录失败，请联系管理员')).toBeInTheDocument();
    expect(screen.getByText('用户名或密码错误')).toBeInTheDocument();

    await waitFor(() => {
      expect(getBaselineKeys).toHaveBeenCalled();
      expect(pageMessages).toHaveBeenCalledWith(expect.objectContaining({ scope: 'BACKEND' }));
    });
  });

  it('edits content and remark and saves the override through the API', async () => {
    const user = userEvent.setup();
    const saveMessage = vi.fn().mockResolvedValue(undefined);
    const pageMessages = vi.fn().mockResolvedValue({ data: [frontendMessage], total: 1 });
    const service = createService({ pageMessages, saveMessage });

    renderPage(service);

    await screen.findByText('layout.headerUser.logout');
    await user.click(screen.getByRole('button', { name: /编\s*辑/ }));

    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByText('编辑覆写文案')).toBeInTheDocument();
    const content = dialog.getByLabelText('覆写文案');
    expect(content).toHaveValue('退出系统');

    await user.clear(content);
    await user.type(content, '退出登录页');
    const remark = dialog.getByLabelText('备注');
    await user.clear(remark);
    await user.type(remark, '统一措辞');
    await user.click(dialog.getByRole('button', { name: /保\s*存/ }));

    await waitFor(() => {
      expect(saveMessage).toHaveBeenCalledWith({
        scope: 'FRONTEND',
        messageKey: 'layout.headerUser.logout',
        locale: 'zh-CN',
        content: '退出登录页',
        remark: '统一措辞',
      });
    });
    // 保存成功后本页签立即局部合并 + 回写缓存：不发任何请求，也不做跨页签广播
    await waitFor(() => {
      expect(mockedApplyLocalChange).toHaveBeenCalledWith({
        locale: 'zh-CN',
        messageKey: 'layout.headerUser.logout',
        content: '退出登录页',
      });
    });
  });

  it('warns that overriding common.* affects the whole site and lists affected modules', async () => {
    const user = userEvent.setup();
    const service = createService({
      pageMessages: vi.fn().mockResolvedValue({ data: [commonMessage], total: 1 }),
    });

    renderPage(service);

    await screen.findByText('common.actions.confirm');
    await user.click(screen.getByRole('button', { name: /编\s*辑/ }));

    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByText('编辑覆写文案')).toBeInTheDocument();
    expect(dialog.getByText('该项影响全站所有使用处')).toBeInTheDocument();
    expect(dialog.getByText(/受影响模块：/)).toBeInTheDocument();
    expect(dialog.getByText(/定时任务/)).toBeInTheDocument();
  });

  it('deletes an override to restore the baseline', async () => {
    const user = userEvent.setup();
    const deleteMessage = vi.fn().mockResolvedValue(undefined);
    const service = createService({
      pageMessages: vi.fn().mockResolvedValue({ data: [frontendMessage], total: 1 }),
      deleteMessage,
    });

    renderPage(service);

    await screen.findByText('layout.headerUser.logout');
    await user.click(screen.getByRole('button', { name: /删\s*除/ }));
    await clickLastTextMatch(user, /删\s*除/);

    await waitFor(() => {
      expect(deleteMessage).toHaveBeenCalledWith({
        scope: 'FRONTEND',
        messageKey: 'layout.headerUser.logout',
        locale: 'zh-CN',
      });
    });
    // 删除即回退基线：同样只在本页签局部生效（不带 content 表示删除该覆写）
    await waitFor(() => {
      expect(mockedApplyLocalChange).toHaveBeenCalledWith({
        locale: 'zh-CN',
        messageKey: 'layout.headerUser.logout',
      });
    });
  });

  it('passes locale, module and keyword filters to the message query', async () => {
    const user = userEvent.setup();
    const pageMessages = vi.fn().mockResolvedValue({ data: [frontendMessage], total: 1 });
    const service = createService({ pageMessages });

    renderPage(service);

    await screen.findByText('layout.headerUser.logout');
    await user.type(screen.getByPlaceholderText('搜索 key 或文案'), 'logout');
    fireEvent.click(screen.getByRole('button', { name: /查\s*询/ }));

    await waitFor(() => {
      expect(pageMessages).toHaveBeenCalledWith(expect.objectContaining({
        scope: 'FRONTEND',
        keyword: 'logout',
      }));
    });
  });
});