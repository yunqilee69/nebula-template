import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { getMessages } from './messages';
import {
  i18n,
  NEBULA_I18N_NAMESPACES,
  nebulaI18nResources,
  toI18nKey,
  translate,
} from './index';
import { useNebulaI18n } from '@/hooks/use-nebula-i18n';
import { useLocaleStore } from '@/stores/locale-store';

describe('i18n', () => {
  describe('getMessages', () => {
    it('returns Chinese messages for zh-CN locale', () => {
      const messages = getMessages('zh-CN');
      expect(messages.layout.sidebarCollapse).toBe('收起侧边栏');
      expect(messages.layout.sidebarExpand).toBe('展开侧边栏');
      expect(messages.layout.breadcrumbAriaLabel).toBe('面包屑');
      expect(messages.layout.sidebarAriaLabel).toBe('主导航');
      expect(messages.layout.tabContextMenu.ariaLabel).toBe('标签页菜单');
      expect(messages.layout.tabContextMenu.refresh).toBe('刷新');
      expect(messages.layout.tabContextMenu.closeCurrent).toBe('关闭');
      expect(messages.layout.tabContextMenu.closeLeft).toBe('关闭左侧');
      expect(messages.layout.tabContextMenu.closeRight).toBe('关闭右侧');
      expect(messages.layout.tabContextMenu.closeOthers).toBe('关闭其他');
      expect(messages.layout.tabContextMenu.openInNewWindow).toBe('新窗口打开');
      expect(messages.layout.headerUser.anonymous).toBe('未登录用户');
      expect(messages.layout.headerUser.menuAriaLabel).toBe('用户菜单');
      expect(messages.layout.headerUser.profile).toBe('个人信息');
      expect(messages.layout.headerUser.preferences).toBe('偏好设置');
      expect(messages.layout.headerUser.logout).toBe('退出登录');
      expect(messages.layout.headerUser.preferencesTitle).toBe('偏好设置');
      expect(messages.layout.headerUser.themeLabel).toBe('显示模式');
      expect(messages.layout.headerUser.themeCatalogLabel).toBe('配色方案');
      expect(messages.layout.headerUser.languageLabel).toBe('语言');
      expect(messages.layout.headerUser.light).toBe('浅色');
      expect(messages.layout.headerUser.dark).toBe('深色');
      expect(messages.layout.headerUser.zhCN).toBe('中文');
      expect(messages.layout.headerUser.enUS).toBe('English');
      expect(messages.layout.headerUser.save).toBe('保存');
      expect(messages.layout.headerUser.cancel).toBe('取消');
      expect(messages.layout.headerUser.profilePlaceholder).toBe('个人信息内容暂未开放，后续将在这里展示账号资料。');
      expect(messages.layout.tabRenameAriaLabel).toBe('重命名标签页');
      expect(messages.layout.tabReorderHandleAriaLabel).toBe('拖拽标签页');
      expect(messages.common.languageZh).toBe('中文');
      expect(messages.common.languageEn).toBe('English');
      expect(messages.auth.roleManagement.title).toBe('角色管理');
      expect(messages.common.actions.create).toBe('新增');
      expect(messages.auth.roleManagement.actions.moreActions).toBe('更多操作');
      expect(messages.auth.roleManagement.fields.name).toBe('角色名称');
      expect(messages.auth.roleManagement.status.enabled).toBe('启用');
      expect(messages.auth.assignment.validation.rolesRequired).toBe('请选择要追加的角色');
      expect(messages.auth.userManagement.title).toBe('用户管理');
      expect(messages.auth.orgManagement.title).toBe('组织管理');
      expect(messages.auth.permissionConfig.title).toBe('权限配置');
      expect(messages.system.config.dict.actions.createType).toBe('新增字典类型');
      expect(messages.system.config.dict.modal.createTypeTitle).toBe('新增字典类型');
      expect(messages.system.config.dict.columns.code).toBe('字典编码');
      expect(messages.system.config.dict.status.enabled).toBe('启用');
      expect(messages.common.actions.delete).toBe('删除');
      expect(messages.common.status.enabled).toBe('启用');
      expect(messages.system.config.param.modal.createTitle).toBe('新增参数');
      expect(messages.system.config.param.dataTypes.string).toBe('字符串');
      expect(messages.system.config.param.inputs.value).toBe('参数值');
      expect(messages.system.config.param.placeholders.value).toBe('请输入参数值');
      expect(messages.system.config.param.empty.options).toBe('暂无选项');
    });

    it('returns English messages for en-US locale', () => {
      const messages = getMessages('en-US');
      expect(messages.layout.sidebarCollapse).toBe('Collapse sidebar');
      expect(messages.layout.sidebarExpand).toBe('Expand sidebar');
      expect(messages.layout.breadcrumbAriaLabel).toBe('Breadcrumb');
      expect(messages.layout.sidebarAriaLabel).toBe('Main navigation');
      expect(messages.layout.tabContextMenu.ariaLabel).toBe('Tab menu');
      expect(messages.layout.tabContextMenu.refresh).toBe('Refresh');
      expect(messages.layout.tabContextMenu.closeCurrent).toBe('Close');
      expect(messages.layout.tabContextMenu.closeLeft).toBe('Close left');
      expect(messages.layout.tabContextMenu.closeRight).toBe('Close right');
      expect(messages.layout.tabContextMenu.closeOthers).toBe('Close others');
      expect(messages.layout.tabContextMenu.openInNewWindow).toBe('Open in new window');
      expect(messages.layout.headerUser.anonymous).toBe('Anonymous user');
      expect(messages.layout.headerUser.menuAriaLabel).toBe('User menu');
      expect(messages.layout.headerUser.profile).toBe('Profile');
      expect(messages.layout.headerUser.preferences).toBe('Preferences');
      expect(messages.layout.headerUser.logout).toBe('Sign out');
      expect(messages.layout.headerUser.preferencesTitle).toBe('Preferences');
      expect(messages.layout.headerUser.themeLabel).toBe('Appearance');
      expect(messages.layout.headerUser.themeCatalogLabel).toBe('Color scheme');
      expect(messages.layout.headerUser.languageLabel).toBe('Language');
      expect(messages.layout.headerUser.light).toBe('Light');
      expect(messages.layout.headerUser.dark).toBe('Dark');
      expect(messages.layout.headerUser.zhCN).toBe('中文');
      expect(messages.layout.headerUser.enUS).toBe('English');
      expect(messages.layout.headerUser.save).toBe('Save');
      expect(messages.layout.headerUser.cancel).toBe('Cancel');
      expect(messages.layout.headerUser.profilePlaceholder).toBe('Profile content is reserved and will show account details here later.');
      expect(messages.layout.tabRenameAriaLabel).toBe('Rename tab');
      expect(messages.layout.tabReorderHandleAriaLabel).toBe('Move tab');
      expect(messages.common.languageZh).toBe('中文');
      expect(messages.common.languageEn).toBe('English');
      expect(messages.auth.roleManagement.title).toBe('Role Management');
      expect(messages.common.actions.create).toBe('New');
      expect(messages.auth.roleManagement.actions.moreActions).toBe('More actions');
      expect(messages.auth.roleManagement.fields.name).toBe('Role Name');
      expect(messages.auth.roleManagement.status.enabled).toBe('Enabled');
      expect(messages.auth.assignment.validation.rolesRequired).toBe('Select roles to add');
      expect(messages.auth.userManagement.title).toBe('User Management');
      expect(messages.auth.orgManagement.title).toBe('Organization Management');
      expect(messages.auth.permissionConfig.title).toBe('Permission Configuration');
      expect(messages.system.config.param.inputs.value).toBe('Parameter Value');
      expect(messages.system.config.param.placeholders.value).toBe('Enter parameter value');
      expect(messages.system.config.param.empty.options).toBe('No options available');
    });
  });

  describe('i18next engine', () => {
    it('registers the 11 frontend namespaces with the dot key separator', () => {
      expect(NEBULA_I18N_NAMESPACES).toHaveLength(11);
      expect([...i18n.options.ns as string[]].sort()).toEqual([...NEBULA_I18N_NAMESPACES].sort());
      expect(i18n.options.defaultNS).toBe('common');
      expect(i18n.options.keySeparator).toBe('.');
      expect(i18n.options.interpolation?.escapeValue).toBe(false);
      for (const ns of NEBULA_I18N_NAMESPACES) {
        expect(nebulaI18nResources['zh-CN']).toHaveProperty(ns);
        expect(nebulaI18nResources['en-US']).toHaveProperty(ns);
      }
    });

    it('routes the first key segment to its namespace and applies the remainder as a path', () => {
      expect(toI18nKey('auth.roleManagement.title')).toBe('auth:roleManagement.title');
      expect(toI18nKey('common.pagination.total')).toBe('common:pagination.total');
      expect(toI18nKey('layout.tabContextMenu.refresh')).toBe('layout:tabContextMenu.refresh');
      // 未知首段归到 defaultNS，仍作为裸 key 暴露（漏配信号）
      expect(toI18nKey('unknownNamespace.some.key')).toBe('common:unknownNamespace.some.key');
      expect(toI18nKey('singleSegment')).toBe('singleSegment');
    });

    it('returns the key itself for a missing key through parseMissingKeyHandler', () => {
      const handler = i18n.options.parseMissingKeyHandler;
      expect(typeof handler).toBe('function');
      expect(handler?.('auth:roleManagement.missingKey')).toBe('auth:roleManagement.missingKey');
      expect(translate('auth.roleManagement.missingKey', { lng: 'zh-CN' })).toBe('auth.roleManagement.missingKey');
    });

    it('interpolates {{var}} placeholders instead of leaving them in the rendered text', () => {
      expect(translate('common.pagination.total', { total: 128, lng: 'zh-CN' })).toBe('共 128 条');
      expect(translate('common.pagination.total', { total: 128, lng: 'en-US' })).toBe('128 total');
      expect(translate('audit.pagination.total', { total: 7, lng: 'zh-CN' })).toBe('共 7 条记录');
      expect(translate('auth.select.selectedMultiple', { selectedCount: 3, lng: 'zh-CN' })).toBe('已选择 3 项');
      expect(translate('auth.assignment.selectedUsers', { selectedCount: 2, lng: 'en-US' })).toBe('2 users selected');
      expect(translate('storageManage.confirm.deleteContent', { fileName: 'a.png', lng: 'zh-CN' }))
        .toBe('确认删除「a.png」？只解除本条记录，若其它记录仍引用同一内容则内容保留。');
    });

    it('keeps every locale placeholder in {{...}} form', () => {
      const singleBracePlaceholder = /(^|[^{])\{[A-Za-z][A-Za-z0-9_]*}(?![}])/;

      for (const locale of Object.keys(nebulaI18nResources) as Array<keyof typeof nebulaI18nResources>) {
        for (const namespace of NEBULA_I18N_NAMESPACES) {
          const texts = collectStrings(nebulaI18nResources[locale][namespace]);
          for (const text of texts) {
            // `[(${variableName})]` 是后端通知模板语法提示，不是 i18n 占位符，检查前先剔除
            const normalized = text.replace(/\$\{[^}]*\}/g, '');
            expect(normalized, `${locale}/${namespace}: ${text}`).not.toMatch(singleBracePlaceholder);
          }
        }
      }
    });

    it('resolves plain entries from every namespace', () => {
      expect(translate('siteMessage.filter.markAllRead', { lng: 'zh-CN' })).toBe('全部已读');
      expect(translate('layout.headerUser.profile', { lng: 'en-US' })).toBe('Profile');
      expect(translate('storageManage.actions.share', { lng: 'zh-CN' })).toBe('分享');
    });
  });

  describe('common namespace', () => {
    const SHARED_ACTIONS = [
      'create',
      'edit',
      'delete',
      'save',
      'cancel',
      'search',
      'reset',
      'refresh',
      'export',
    ] as const;

    it('ships the shared verbs, status, yes/no and empty entries in both locales', () => {
      for (const locale of ['zh-CN', 'en-US'] as const) {
        const { common } = getMessages(locale);
        for (const verb of SHARED_ACTIONS) {
          expect(common.actions[verb], `${locale} common.actions.${verb}`).toBeTruthy();
        }
        expect(common.status.enabled).toBeTruthy();
        expect(common.status.disabled).toBeTruthy();
        expect(common.yes).toBeTruthy();
        expect(common.no).toBeTruthy();
        expect(common.empty.noData).toBeTruthy();
        expect(common.pagination.total).toContain('{{total}}');
      }
      expect(translate('common.actions.delete', { lng: 'zh-CN' })).toBe('删除');
      expect(translate('common.actions.create', { lng: 'en-US' })).toBe('New');
      expect(translate('common.status.disabled', { lng: 'zh-CN' })).toBe('禁用');
      expect(translate('common.yes', { lng: 'en-US' })).toBe('Yes');
    });

    it('keeps the shared verbs only in the common namespace', () => {
      for (const locale of ['zh-CN', 'en-US'] as const) {
        for (const namespace of NEBULA_I18N_NAMESPACES) {
          if (namespace === 'common') continue;
          const duplicates = collectActionKeys(nebulaI18nResources[locale][namespace])
            .filter((key) => (SHARED_ACTIONS as readonly string[]).includes(key.split('.').pop() ?? ''));
          expect(duplicates, `${locale}/${namespace}`).toEqual([]);
        }
      }
    });

    it('keeps semantically distinct actions inside their modules', () => {
      // 语义不同的动作仍留在模块内，未被并入 common
      expect(translate('auth.userManagement.actions.resetPassword', { lng: 'zh-CN' })).toBe('重置密码');
      expect(translate('auth.assignment.actions.batchAssign', { lng: 'zh-CN' })).toBe('批量追加');
      expect(translate('auth.permissionConfig.actions.bulkAllow', { lng: 'zh-CN' })).toBe('全部允许');
      expect(translate('auth.buttonPermission.actions.clearAll', { lng: 'zh-CN' })).toBe('全部取消');
      expect(translate('siteMessage.preference.actions.resetDefaults', { lng: 'zh-CN' })).toBe('恢复默认');
      expect(translate('storageManage.actions.deleteTask', { lng: 'zh-CN' })).toBe('删除临时任务');
    });
  });

  describe('useNebulaI18n', () => {
    beforeEach(() => {
      act(() => {
        useLocaleStore.getState().setLocale('zh-CN');
      });
    });

    afterEach(() => {
      act(() => {
        useLocaleStore.getState().setLocale('zh-CN');
      });
    });

    it('returns current locale', () => {
      const { result } = renderHook(() => useNebulaI18n());
      expect(result.current.locale).toBe('zh-CN');
    });

    it('setLocale changes the locale', async () => {
      const { result } = renderHook(() => useNebulaI18n());

      await act(async () => {
        result.current.setLocale('en-US');
      });

      await waitFor(() => {
        expect(result.current.locale).toBe('en-US');
      });
    });

    it('toggleLocale switches between zh-CN and en-US', () => {
      const { result } = renderHook(() => useNebulaI18n());

      expect(result.current.locale).toBe('zh-CN');

      act(() => {
        result.current.toggleLocale();
      });

      expect(result.current.locale).toBe('en-US');

      act(() => {
        result.current.toggleLocale();
      });

      expect(result.current.locale).toBe('zh-CN');
    });

    it('t returns localized message for current locale', async () => {
      const { result } = renderHook(() => useNebulaI18n());

      expect(result.current.t('layout.sidebarCollapse')).toBe('收起侧边栏');
      expect(result.current.t('layout.breadcrumbAriaLabel')).toBe('面包屑');
        expect(result.current.t('layout.tabContextMenu.refresh')).toBe('刷新');
        expect(result.current.t('layout.tabContextMenu.closeCurrent')).toBe('关闭');
        expect(result.current.t('layout.tabContextMenu.closeLeft')).toBe('关闭左侧');
        expect(result.current.t('layout.headerUser.profile')).toBe('个人信息');

      await act(async () => {
        result.current.setLocale('en-US');
      });

      await waitFor(() => {
        expect(result.current.t('layout.sidebarCollapse')).toBe('Collapse sidebar');
        expect(result.current.t('layout.breadcrumbAriaLabel')).toBe('Breadcrumb');
        expect(result.current.t('layout.tabContextMenu.refresh')).toBe('Refresh');
        expect(result.current.t('layout.tabContextMenu.closeCurrent')).toBe('Close');
        expect(result.current.t('layout.tabContextMenu.closeLeft')).toBe('Close left');
        expect(result.current.t('layout.headerUser.profile')).toBe('Profile');
        expect(result.current.t('auth.roleManagement.title')).toBe('Role Management');
        expect(result.current.t('common.actions.create')).toBe('New');
        expect(result.current.t('auth.userManagement.title')).toBe('User Management');
        expect(result.current.t('auth.orgManagement.title')).toBe('Organization Management');
        expect(result.current.t('auth.permissionConfig.title')).toBe('Permission Configuration');
      });
    });
  });

  describe('useLocaleStore', () => {
    beforeEach(() => {
      act(() => {
        useLocaleStore.getState().setLocale('zh-CN');
      });
    });

    afterEach(() => {
      act(() => {
        useLocaleStore.getState().setLocale('zh-CN');
      });
    });

    it('has default locale zh-CN', () => {
      expect(useLocaleStore.getState().locale).toBe('zh-CN');
    });

    it('setLocale accepts valid NebulaLocale values', () => {
      useLocaleStore.getState().setLocale('en-US');
      expect(useLocaleStore.getState().locale).toBe('en-US');

      useLocaleStore.getState().setLocale('zh-CN');
      expect(useLocaleStore.getState().locale).toBe('zh-CN');
    });

    it('toggleLocale alternates locale', () => {
      useLocaleStore.getState().toggleLocale();
      expect(useLocaleStore.getState().locale).toBe('en-US');

      useLocaleStore.getState().toggleLocale();
      expect(useLocaleStore.getState().locale).toBe('zh-CN');
    });

    it('keeps i18next.changeLanguage in sync with the store', async () => {
      useLocaleStore.getState().setLocale('en-US');
      await waitFor(() => {
        expect(i18n.language).toBe('en-US');
      });
      expect(translate('layout.headerUser.profile', { lng: i18n.language as 'en-US' })).toBe('Profile');

      useLocaleStore.getState().setLocale('zh-CN');
      await waitFor(() => {
        expect(i18n.language).toBe('zh-CN');
      });
    });
  });
});

function collectStrings(value: unknown, seen = new Set<unknown>()): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value !== 'object' || value === null || seen.has(value)) return [];
  seen.add(value);
  return Object.values(value as Record<string, unknown>).flatMap((item) => collectStrings(item, seen));
}

/** 收集任意词条树里 `*.actions.*` 的叶子 key（用于校验通用动词没有在模块内重复定义）。 */
function collectActionKeys(value: unknown): string[] {
  if (typeof value !== 'object' || value === null) return [];
  const keys: string[] = [];
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (key === 'actions' && typeof child === 'object' && child !== null) {
      keys.push(...Object.keys(child as Record<string, unknown>));
      continue;
    }
    keys.push(...collectActionKeys(child));
  }
  return keys;
}
