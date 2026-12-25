import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/request/request', () => ({ request: vi.fn() }));

import { request } from '@/request/request';
import { recipientSchemeService } from './recipient-scheme';
import type { RecipientSchemeReq, RecipientSchemeResp } from '@/types/recipient-scheme';

const mockedRequest = vi.mocked(request);

beforeEach(() => vi.clearAllMocks());

describe('recipientSchemeService', () => {
  const scheme: RecipientSchemeResp = {
    id: 'scheme-1',
    schemeName: '研发团队',
    enabled: true,
    rules: [{ ruleType: 'ORG', ruleId: 'org-1', includeDescendants: true }],
  };

  it('creates a scheme using the auth recipient-schemes contract', async () => {
    const data: RecipientSchemeReq = { schemeName: scheme.schemeName, enabled: true, rules: scheme.rules };
    mockedRequest.mockResolvedValueOnce('scheme-1');
    await expect(recipientSchemeService.create(data)).resolves.toBe('scheme-1');
    expect(mockedRequest).toHaveBeenCalledWith({ method: 'POST', url: '/api/auth/recipient-schemes', data });
  });

  it('updates, reads, deletes, and pages schemes through the matching endpoints', async () => {
    mockedRequest.mockResolvedValueOnce('scheme-1');
    await recipientSchemeService.update('scheme-1', { schemeName: '研发团队', enabled: false, rules: scheme.rules });
    expect(mockedRequest).toHaveBeenLastCalledWith({ method: 'PUT', url: '/api/auth/recipient-schemes/scheme-1', data: { schemeName: '研发团队', enabled: false, rules: scheme.rules } });

    mockedRequest.mockResolvedValueOnce(scheme);
    await expect(recipientSchemeService.get('scheme-1')).resolves.toBe(scheme);
    expect(mockedRequest).toHaveBeenLastCalledWith({ method: 'GET', url: '/api/auth/recipient-schemes/scheme-1' });

    mockedRequest.mockResolvedValueOnce(undefined);
    await recipientSchemeService.remove('scheme-1');
    expect(mockedRequest).toHaveBeenLastCalledWith({ method: 'DELETE', url: '/api/auth/recipient-schemes/scheme-1' });

    const page = { data: [scheme], total: 1 };
    mockedRequest.mockResolvedValueOnce(page);
    await expect(recipientSchemeService.page({ pageNum: 1, pageSize: 10 })).resolves.toBe(page);
    expect(mockedRequest).toHaveBeenLastCalledWith({ method: 'POST', url: '/api/auth/recipient-schemes/page', data: { pageNum: 1, pageSize: 10 } });
  });
});
