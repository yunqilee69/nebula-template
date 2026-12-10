import { afterEach, describe, expect, it, vi } from 'vitest';
import { cloneI18nResource, i18n, NEBULA_I18N_NAMESPACES, nebulaI18nResources, translate } from './index';
import type { NebulaLocale } from './types';
import {
  applyCachedI18nOverrides,
  applyI18nOverrides,
  applyI18nOverridesFromInit,
  applyLocalI18nOverrideChange,
  bootstrapI18nOverrides,
  I18N_OVERRIDES_CACHE_KEY,
  readCachedI18nOverrides,
  replaceI18nOverrides,
  resetNamespaceToBaseline,
  writeCachedI18nOverrides,
} from './overrides';
import type { I18nOverridesStorage } from './overrides';
import type { FrontendI18nOverrides } from '@/types/i18n';
import { useLocaleStore } from '@/stores/locale-store';
import { useAuthStore } from '@/stores/auth-store';

function createMemoryStorage(initial: Record<string, string> = {}): I18nOverridesStorage & {
  values: Map<string, string>;
} {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };
}

/** init 响应里的 `i18n` 节点：只有一个 version + 按 namespace 分组的覆写。 */
function makeInitOverrides(item: Partial<FrontendI18nOverrides> = {}): FrontendI18nOverrides {
  return {
    version: '2026-12-09T13:05:00Z',
    namespaces: { layout: { headerUser: { logout: '退出' } } },
    ...item,
  };
}

function resetI18nBundles(): void {
  for (const locale of Object.keys(nebulaI18nResources) as NebulaLocale[]) {
    for (const namespace of NEBULA_I18N_NAMESPACES) {
      i18n.removeResourceBundle(locale, namespace);
      i18n.addResourceBundle(locale, namespace, cloneI18nResource(nebulaI18nResources[locale][namespace]), true, false);
    }
  }
}

afterEach(() => {
  resetI18nBundles();
  useLocaleStore.getState().setLocale('zh-CN');
  useAuthStore.getState().clearUser();
  vi.restoreAllMocks();
});

describe('i18n overrides from init', () => {
  it('deep merges each namespace so untouched baseline entries survive', () => {
    applyI18nOverrides('zh-CN', { layout: { headerUser: { logout: '退出系统' } } });

    expect(translate('layout.headerUser.logout', { lng: 'zh-CN' })).toBe('退出系统');
    expect(translate('layout.headerUser.profile', { lng: 'zh-CN' })).toBe('个人信息');
    expect(translate('layout.headerUser.logout', { lng: 'en-US' })).toBe('Sign out');
  });

  it('skips merging when the init version equals the cached version', () => {
    const storage = createMemoryStorage({
      [I18N_OVERRIDES_CACHE_KEY]: JSON.stringify({
        version: '2026-12-09T13:05:00Z',
        locale: 'zh-CN',
        namespaces: { layout: { headerUser: { logout: '缓存退出' } } },
      }),
    });
    const addResourceBundle = vi.spyOn(i18n, 'addResourceBundle');

    const applied = applyI18nOverridesFromInit(makeInitOverrides({ version: '2026-12-09T13:05:00Z' }), {
      storage,
    });

    // 版本未变化：不动资源包（因此也不会触发任何依赖资源的重渲染）
    expect(applied).toBe(false);
    expect(addResourceBundle).not.toHaveBeenCalled();
    expect(readCachedI18nOverrides('zh-CN', { storage })?.namespaces).toEqual({
      layout: { headerUser: { logout: '缓存退出' } },
    });
  });

  it('merges by namespace and rewrites the cache when the init version changes', () => {
    const storage = createMemoryStorage({
      [I18N_OVERRIDES_CACHE_KEY]: JSON.stringify({
        version: 'v1',
        locale: 'zh-CN',
        namespaces: { layout: { headerUser: { logout: '旧覆写' } } },
      }),
    });

    expect(translate('layout.headerUser.logout', { lng: 'zh-CN' })).toBe('退出登录');
    const applied = applyI18nOverridesFromInit(makeInitOverrides({ version: 'v2' }), { storage });

    expect(applied).toBe(true);
    expect(translate('layout.headerUser.logout', { lng: 'zh-CN' })).toBe('退出');
    expect(readCachedI18nOverrides('zh-CN', { storage })).toEqual({
      version: 'v2',
      locale: 'zh-CN',
      namespaces: { layout: { headerUser: { logout: '退出' } } },
    });
  });

  it('accepts an empty init payload (no overrides) and restores the baseline', () => {
    const storage = createMemoryStorage({
      [I18N_OVERRIDES_CACHE_KEY]: JSON.stringify({
        version: 'v1',
        locale: 'zh-CN',
        namespaces: { layout: { headerUser: { logout: '旧覆写' } } },
      }),
    });
    applyCachedI18nOverrides('zh-CN', { storage });
    expect(translate('layout.headerUser.logout', { lng: 'zh-CN' })).toBe('旧覆写');

    // 服务端删掉最后一条覆写后 version 变回 null
    expect(applyI18nOverridesFromInit({ version: null, namespaces: {} }, { storage })).toBe(true);

    expect(translate('layout.headerUser.logout', { lng: 'zh-CN' })).toBe('退出登录');
    expect(readCachedI18nOverrides('zh-CN', { storage })?.version).toBe('');
  });

  it('keeps the current bundles when init carries no i18n node or a malformed one', () => {
    const warn = vi.fn();
    const storage = createMemoryStorage();
    const addResourceBundle = vi.spyOn(i18n, 'addResourceBundle');

    expect(applyI18nOverridesFromInit(undefined, { storage, warn })).toBe(false);
    expect(applyI18nOverridesFromInit({ version: 'v1' } as unknown as FrontendI18nOverrides, {
      storage,
      warn,
    })).toBe(false);

    expect(addResourceBundle).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith('[i18n] init 覆写格式非法，继续使用本地基线');
    expect(translate('layout.headerUser.logout', { lng: 'zh-CN' })).toBe('退出登录');
  });

  it('drops overrides that disappeared from the newest init snapshot', () => {
    const storage = createMemoryStorage();
    applyI18nOverridesFromInit(makeInitOverrides({ version: 'v1' }), { storage });
    expect(translate('layout.headerUser.logout', { lng: 'zh-CN' })).toBe('退出');

    applyI18nOverridesFromInit(makeInitOverrides({ version: 'v2', namespaces: {} }), { storage });

    // 服务端已删除该覆写：合并后必须回退基线，而不是把旧覆写留在资源包里
    expect(translate('layout.headerUser.logout', { lng: 'zh-CN' })).toBe('退出登录');
  });

  it('applies the cached bundle synchronously during bootstrap (no request)', () => {
    const storage = createMemoryStorage({
      [I18N_OVERRIDES_CACHE_KEY]: JSON.stringify({
        version: 'v1',
        locale: 'zh-CN',
        namespaces: { layout: { headerUser: { logout: '缓存退出' } } },
      }),
    });
    const refreshInit = vi.fn();

    const dispose = bootstrapI18nOverrides({ storage, refreshInit });
    try {
      // 首屏就是最终文案：不出现「基线 → 覆写」跳变，也不需要任何请求
      expect(translate('layout.headerUser.logout', { lng: 'zh-CN' })).toBe('缓存退出');
      expect(refreshInit).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });

  it('reuses the existing init chain once when the locale changes', () => {
    const refreshInit = vi.fn();
    const dispose = bootstrapI18nOverrides({ storage: null, refreshInit });

    try {
      useLocaleStore.getState().setLocale('en-US');

      // 切语言只触发一次既有 init 调用链，不新增任何 i18n 探测请求
      expect(refreshInit).toHaveBeenCalledTimes(1);
    } finally {
      dispose();
    }
  });

  it('reuses the existing init chain once on login, logout and tenant switch', () => {
    const refreshInit = vi.fn();
    const dispose = bootstrapI18nOverrides({ storage: null, refreshInit });

    try {
      useAuthStore.getState().setUser({ id: 'u1', tenantId: 't1', name: 'A', roles: [], permissions: [] });
      expect(refreshInit).toHaveBeenCalledTimes(1);

      // 同一用户的无关状态变化（如切换组织）不触发 init
      useAuthStore.getState().setCurrentOrganizationId('org-1');
      expect(refreshInit).toHaveBeenCalledTimes(1);

      useAuthStore.getState().clearUser();
      expect(refreshInit).toHaveBeenCalledTimes(2);
    } finally {
      dispose();
    }
  });

  it('restores the local baseline for one namespace', () => {
    applyI18nOverrides('zh-CN', { layout: { headerUser: { logout: '退出' } } });
    expect(translate('layout.headerUser.logout', { lng: 'zh-CN' })).toBe('退出');

    resetNamespaceToBaseline('zh-CN', 'layout');

    expect(translate('layout.headerUser.logout', { lng: 'zh-CN' })).toBe('退出登录');
  });

  it('applies a provided cache only when the locale matches', () => {
    const storage = createMemoryStorage({
      [I18N_OVERRIDES_CACHE_KEY]: JSON.stringify({
        version: 'v1',
        locale: 'en-US',
        namespaces: { layout: { headerUser: { logout: 'Log out' } } },
      }),
    });

    expect(applyCachedI18nOverrides('zh-CN', { storage })).toBe(false);
    expect(translate('layout.headerUser.logout', { lng: 'zh-CN' })).toBe('退出登录');
    expect(applyCachedI18nOverrides('en-US', { storage })).toBe(true);
    expect(translate('layout.headerUser.logout', { lng: 'en-US' })).toBe('Log out');
  });

  it('ignores malformed cache payloads', () => {
    const storage = createMemoryStorage({ [I18N_OVERRIDES_CACHE_KEY]: '{not-json' });
    expect(readCachedI18nOverrides('zh-CN', { storage })).toBeNull();
    storage.setItem(I18N_OVERRIDES_CACHE_KEY, JSON.stringify({ version: 1, locale: 'zh-CN' }));
    expect(readCachedI18nOverrides('zh-CN', { storage })).toBeNull();
  });

  it('writes a snapshot for later boots', () => {
    const storage = createMemoryStorage();
    writeCachedI18nOverrides({
      version: 'v9',
      locale: 'zh-CN',
      namespaces: { layout: { headerUser: { logout: '退出' } } },
    }, { storage });

    expect(readCachedI18nOverrides('zh-CN', { storage })?.version).toBe('v9');
  });

  it('replaces the runtime bundle instead of only merging (stale keys disappear)', () => {
    replaceI18nOverrides('zh-CN', { layout: { headerUser: { logout: '退出' } } });
    expect(translate('layout.headerUser.logout', { lng: 'zh-CN' })).toBe('退出');

    replaceI18nOverrides('zh-CN', {});

    expect(translate('layout.headerUser.logout', { lng: 'zh-CN' })).toBe('退出登录');
  });
});

describe('local override changes from the i18n admin page', () => {
  it('merges a saved value into the current bundle and rewrites the cache', () => {
    const storage = createMemoryStorage();

    expect(applyLocalI18nOverrideChange({
      locale: 'zh-CN',
      messageKey: 'layout.headerUser.logout',
      content: '退出系统',
    }, { storage })).toBe(true);

    expect(translate('layout.headerUser.logout', { lng: 'zh-CN' })).toBe('退出系统');
    expect(readCachedI18nOverrides('zh-CN', { storage })?.namespaces).toEqual({
      layout: { headerUser: { logout: '退出系统' } },
    });
  });

  it('falls back to the baseline when an override is deleted', () => {
    const storage = createMemoryStorage();
    applyLocalI18nOverrideChange({
      locale: 'zh-CN',
      messageKey: 'layout.headerUser.logout',
      content: '退出系统',
    }, { storage });
    expect(translate('layout.headerUser.logout', { lng: 'zh-CN' })).toBe('退出系统');

    expect(applyLocalI18nOverrideChange({
      locale: 'zh-CN',
      messageKey: 'layout.headerUser.logout',
    }, { storage })).toBe(true);

    expect(translate('layout.headerUser.logout', { lng: 'zh-CN' })).toBe('退出登录');
    expect(readCachedI18nOverrides('zh-CN', { storage })?.namespaces).toEqual({});
  });

  it('keeps other namespaces of the same locale intact', () => {
    const storage = createMemoryStorage();
    applyI18nOverridesFromInit(makeInitOverrides({ version: 'v1' }), { storage });

    applyLocalI18nOverrideChange({
      locale: 'zh-CN',
      messageKey: 'common.actions.delete',
      content: '移除',
    }, { storage });

    expect(translate('layout.headerUser.logout', { lng: 'zh-CN' })).toBe('退出');
    expect(translate('common.actions.delete', { lng: 'zh-CN' })).toBe('移除');
    expect(readCachedI18nOverrides('zh-CN', { storage })?.namespaces).toHaveProperty('layout');
  });

  it('ignores keys without a routable namespace', () => {
    const storage = createMemoryStorage();

    expect(applyLocalI18nOverrideChange({ locale: 'zh-CN', messageKey: 'logout', content: 'X' }, { storage }))
      .toBe(false);
    expect(applyLocalI18nOverrideChange({ locale: 'zh-CN', messageKey: 'nope.group.key', content: 'X' }, { storage }))
      .toBe(false);
    expect(readCachedI18nOverrides('zh-CN', { storage })).toBeNull();
  });
});
