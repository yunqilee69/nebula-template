import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/request/request', () => ({ request: vi.fn() }));

import { request } from '@/request/request';
import { frontendPreferencesService } from './preferences';

const mockedRequest = vi.mocked(request);
const dto = { localeTag: 'zh-CN' as const, themeCode: 'nebula', navigationLayoutCode: 'side-nav' as const, sidebarLayoutCode: 'classic-sidebar' as const };

beforeEach(() => vi.clearAllMocks());

describe('frontendPreferencesService', () => {
  it('reads preferences and the theme catalog from their endpoints', async () => {
    const catalog = { themes: [{ themeCode: 'nebula-light', themeName: 'Nebula Light', builtin: true, themeConfig: { primaryColor: '#1f6feb' } }] };
    mockedRequest.mockResolvedValueOnce(dto).mockResolvedValueOnce(catalog);
    expect(await frontendPreferencesService.getPreferences()).toBe(dto);
    expect(await frontendPreferencesService.getThemes()).toEqual(catalog);
    expect(mockedRequest).toHaveBeenNthCalledWith(1, { method: 'GET', url: '/api/frontend/preferences' });
    expect(mockedRequest).toHaveBeenNthCalledWith(2, { method: 'GET', url: '/api/frontend/themes' });
  });

  it('saves the complete preference DTO in one PUT', async () => {
    mockedRequest.mockResolvedValueOnce(dto);
    expect(await frontendPreferencesService.updatePreferences(dto)).toBe(dto);
    expect(mockedRequest).toHaveBeenCalledWith({ method: 'PUT', url: '/api/frontend/preferences', data: dto });
  });
});
