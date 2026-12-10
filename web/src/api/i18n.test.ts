import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/request/request', () => ({
  request: vi.fn(),
}));

import { request } from '@/request/request';
import { i18nService } from './i18n';

const mockedRequest = vi.mocked(request);

beforeEach(() => {
  vi.clearAllMocks();
});

describe('i18nService', () => {
  it('no longer exposes a standalone overrides read channel', () => {
    // 覆写只随 GET /api/frontend/init 的 i18n 节点下发：管理端服务不再有读取方法
    expect('getOverrides' in i18nService).toBe(false);
    expect(mockedRequest).not.toHaveBeenCalled();
  });

  it('pages messages with scope and filters', async () => {
    const page = { data: [], total: 0 };
    mockedRequest.mockResolvedValueOnce(page);

    await expect(i18nService.pageMessages({
      scope: 'FRONTEND',
      locale: 'zh-CN',
      moduleCode: 'layout',
      keyword: 'logout',
      pageNum: 2,
      pageSize: 20,
    })).resolves.toBe(page);

    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'GET',
      url: '/api/i18n/messages',
      params: {
        scope: 'FRONTEND',
        locale: 'zh-CN',
        moduleCode: 'layout',
        keyword: 'logout',
        pageNum: 2,
        pageSize: 20,
        orderName: undefined,
        orderType: undefined,
      },
    });
  });

  it('saves a message override', async () => {
    mockedRequest.mockResolvedValueOnce(undefined);
    const data = { scope: 'FRONTEND' as const, messageKey: 'layout.headerUser.logout', locale: 'zh-CN', content: '退出' };

    await i18nService.saveMessage(data);

    expect(mockedRequest).toHaveBeenCalledWith({ method: 'PUT', url: '/api/i18n/messages', data });
  });

  it('deletes an override by scope, key and locale', async () => {
    mockedRequest.mockResolvedValueOnce(undefined);

    await i18nService.deleteMessage({ scope: 'BACKEND', messageKey: 'auth.10004', locale: 'zh-CN' });

    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'DELETE',
      url: '/api/i18n/messages',
      params: { scope: 'BACKEND', messageKey: 'auth.10004', locale: 'zh-CN' },
    });
  });

  it('normalizes baseline key aliases returned by different DTO shapes', async () => {
    mockedRequest.mockResolvedValueOnce([
      { messageKey: 'auth.10004', moduleCode: 'auth', content: '登录失败' },
      { key: 'common.system.error', defaultContent: '系统错误' },
      { messageKey: 'auth.missingContent' },
    ]);

    await expect(i18nService.getBaselineKeys('auth')).resolves.toEqual([
      { messageKey: 'auth.10004', moduleCode: 'auth', content: '登录失败' },
      { messageKey: 'common.system.error', content: '系统错误', moduleCode: undefined },
    ]);

    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'GET',
      url: '/api/i18n/baseline-keys',
      params: { moduleCode: 'auth' },
    });
  });
});