import { Alert, Button, Drawer, Dropdown, Radio, Select, Space, Spin, Switch, Typography, message, theme as antdTheme } from 'antd';
import type { MenuProps } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createStyles } from 'antd-style';
import type { NebulaLocale } from '@/i18n/types';
import { useNebulaLoginBadge } from '@/providers/login-badge-provider';
import { useDefaultThemeMode } from '@/providers/theme-provider';
import { clearAuthTokens } from '@/utils/auth/token-session';
import { useNebulaI18n } from '@/hooks/use-nebula-i18n';
import { useNebulaTheme } from '@/hooks/use-nebula-theme';
import { useAuthStore } from '@/stores/auth-store';
import type { NebulaThemeMode } from '@/stores/theme-store';
import { NeImage } from '@/components/ne-image';
import { hasPermission } from '@/utils/permissions';
import { frontendPreferencesService } from '@/services/preferences';
import { applyFrontendPreferences, usePreferenceStore, type NavigationLayoutCode, type SidebarLayoutCode } from '@/stores/preference-store';
import { useAppStore } from '@/stores/app-store';

interface HeaderUserMenuProps {
  readonly compact?: boolean;
  onOpenProfile: () => void;
  onOpenEnterpriseSettings?: () => void;
}

interface PreferenceDraft {
  mode: NebulaThemeMode;
  locale: NebulaLocale;
  themeCode: string;
  navigation: NavigationLayoutCode;
  sidebar: SidebarLayoutCode;
  compact: boolean;
}

const useStyles = createStyles(({ token }) => ({
  trigger: {
    height: 40,
    paddingInline: token.paddingXS,
    borderRadius: token.borderRadiusLG,
  },
  avatarFallback: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    height: '100%',
    background: token.colorPrimary,
    color: token.colorTextLightSolid,
    fontSize: token.fontSize,
  },
  displayName: {
    maxWidth: 128,
    verticalAlign: 'middle',
  },
}));

function getAvatarFallback(name: string): string {
  return Array.from(name.trim())[0]?.toUpperCase() ?? '?';
}

export function HeaderUserMenu({ compact = false, onOpenProfile, onOpenEnterpriseSettings }: HeaderUserMenuProps) {
  const navigate = useNavigate();
  const { token } = antdTheme.useToken();
  const { styles } = useStyles();
  const loginBadge = useNebulaLoginBadge();
  const { locale, setLocale, t } = useNebulaI18n();
  const mode = useNebulaTheme((state) => state.mode);
  const setMode = useNebulaTheme((state) => state.setMode);
  const compactMode = useNebulaTheme((state) => state.compactMode);
  const setCompactMode = useNebulaTheme((state) => state.setCompactMode);
  const defaultThemeMode = useDefaultThemeMode();
  const themeCode = usePreferenceStore((state) => state.themeCode);
  const setThemeCode = usePreferenceStore((state) => state.setThemeCode);
  const navigationLayoutCode = usePreferenceStore((state) => state.navigationLayoutCode);
  const sidebarLayoutCode = usePreferenceStore((state) => state.sidebarLayoutCode);
  const setLayout = usePreferenceStore((state) => state.setLayout);
  const activateSiderScope = useAppStore((state) => state.activateSiderScope);
  const user = useAuthStore((state) => state.user);
  const permissions = useAuthStore((state) => state.permissions);
  const roles = useAuthStore((state) => state.roles);
  const clearUser = useAuthStore((state) => state.clearUser);
  const canOpenEnterpriseSettings = Boolean(onOpenEnterpriseSettings)
    // 企业设置并入高级配置页：入口权限跟高级配置菜单走
    && hasPermission(permissions, 'MENU:GENERAL_CONFIG:Allow', { roles });
  const displayName = user?.name || user?.username || t('layout.headerUser.anonymous');
  const [openScope, setOpenScope] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<PreferenceDraft>>({});
  const catalog = usePreferenceStore((state) => state.catalog);
  const remoteLoad = usePreferenceStore((state) => state.remoteLoad);
  const [saving, setSaving] = useState(false);
  const preferenceScope = `${user?.id ?? 'anonymous'}:${user?.tenantCode ?? 'default'}`;
  const setSiderPreference = useAppStore((state) => state.setSiderPreference);
  const preferencesOpen = openScope === preferenceScope;
  const loadStatus = !loginBadge.authService ? 'ready'
    : remoteLoad?.scope === preferenceScope ? remoteLoad.status : 'loading';
  const values: PreferenceDraft = {
    mode, locale, themeCode, navigation: navigationLayoutCode, sidebar: sidebarLayoutCode, compact: compactMode,
    ...draft,
  };

  useEffect(() => {
    const key = `nebula-local-preferences:${preferenceScope}`;
    let savedMode = defaultThemeMode;
    let savedCompactMode = false;
    try {
      const stored = localStorage.getItem(key);
      if (stored) {
        const parsed = JSON.parse(stored) as { mode?: NebulaThemeMode; compactMode?: boolean };
        if (parsed.mode === 'system' || parsed.mode === 'light' || parsed.mode === 'dark') savedMode = parsed.mode;
        if (typeof parsed.compactMode === 'boolean') savedCompactMode = parsed.compactMode;
      }
    } catch { /* browser storage is optional */ }
    setMode(savedMode);
    setCompactMode(savedCompactMode);
    const unsubscribe = useNebulaTheme.subscribe((state) => {
      try { localStorage.setItem(key, JSON.stringify({ mode: state.mode, compactMode: state.compactMode })); } catch { /* browser storage is optional */ }
    });
    return unsubscribe;
  }, [preferenceScope, defaultThemeMode, setMode, setCompactMode]);

  useEffect(() => {
    if (remoteLoad?.scope === preferenceScope && remoteLoad.status === 'ready') {
      setSiderPreference(preferenceScope, sidebarLayoutCode === 'collapsed-sidebar');
      return;
    }
    activateSiderScope(preferenceScope, sidebarLayoutCode === 'collapsed-sidebar');
  }, [preferenceScope, sidebarLayoutCode, remoteLoad, activateSiderScope, setSiderPreference]);

  function openPreferences() {
    setDraft({});
    setOpenScope(preferenceScope);
  }

  function closePreferences() {
    if (saving) return;
    setOpenScope(null);
  }

  function changeDraft<K extends keyof PreferenceDraft>(key: K, value: PreferenceDraft[K]) {
    setDraft((previous) => ({ ...previous, [key]: value }));
  }

  async function savePreferences() {
    if (loadStatus !== 'ready' || saving) return;
    const savingUserId = user?.id;
    const savingTenantCode = user?.tenantCode;
    setSaving(true);
    try {
      if (loginBadge.authService) {
        const saved = await frontendPreferencesService.updatePreferences({
          localeTag: values.locale,
          themeCode: values.themeCode,
          navigationLayoutCode: values.navigation,
          sidebarLayoutCode: values.sidebar,
        });
        const currentUser = useAuthStore.getState().user;
        if (currentUser?.id !== savingUserId || currentUser?.tenantCode !== savingTenantCode) return;
        applyFrontendPreferences(saved, catalog);
      } else {
        setLocale(values.locale);
        setThemeCode(values.themeCode);
        setLayout(values.navigation, values.sidebar);
      }
      setMode(values.mode);
      setCompactMode(values.compact);
      setOpenScope(null);
    } catch {
      void message.error(t('layout.headerUser.preferenceSaveFailed'));
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    try {
      await loginBadge.authService?.logout();
    } catch (error) {
      console.error('Nebula logout request failed', error);
      return;
    }

    clearAuthTokens();
    try {
      await loginBadge.onLogoutSuccess?.();
    } catch (error) {
      console.error('Nebula logout cleanup failed', error);
    }
    clearUser();
    if (loginBadge.authService) {
      navigate(loginBadge.loginPath, { replace: true });
    }
  }

  const menuItems: MenuProps['items'] = [
    { key: 'profile', label: t('layout.headerUser.profile') },
    ...(canOpenEnterpriseSettings
      ? [{ key: 'enterprise-settings', label: t('layout.headerUser.enterpriseSettings') }]
      : []),
    { key: 'preferences', label: t('layout.headerUser.preferences') },
    { type: 'divider' },
    { key: 'logout', label: t('layout.headerUser.logout'), danger: true },
  ];

  return (
    <>
      <Dropdown
        trigger={['click']}
        menu={{
          items: menuItems,
          selectable: false,
          'aria-label': t('layout.headerUser.menuAriaLabel'),
          onClick: ({ key }) => {
            if (key === 'profile') {
              onOpenProfile();
            } else if (key === 'enterprise-settings') {
              onOpenEnterpriseSettings?.();
            } else if (key === 'preferences') {
              openPreferences();
            } else if (key === 'logout') {
              void handleLogout();
            }
          },
        }}
      >
        <Button
          type="text"
          aria-label={displayName}
          className={styles.trigger}
        >
          <Space size={token.marginXS} align="center">
            <NeImage
              src={user?.avatarPreview ?? user?.avatar}
              alt={displayName}
              width={32}
              height={32}
              shape="circle"
              preview={false}
              placeholder={<span className={styles.avatarFallback}>{getAvatarFallback(displayName)}</span>}
            />
            {!compact && (
              <Typography.Text strong ellipsis className={styles.displayName} style={{ verticalAlign: 'middle' }}>
                {displayName}
              </Typography.Text>
            )}
          </Space>
        </Button>
      </Dropdown>
      <Drawer
        title={t('layout.headerUser.preferencesTitle')}
        open={preferencesOpen}
        placement="right"
        onClose={closePreferences}
        closable={!saving}
        maskClosable={!saving}
        extra={
          <Space>
            <Button disabled={saving} onClick={closePreferences}>{t('layout.headerUser.cancel')}</Button>
            <Button type="primary" disabled={loadStatus !== 'ready'} loading={saving} onClick={() => void savePreferences()}>
              {t('layout.headerUser.save')}
            </Button>
          </Space>
        }
      >
        {loadStatus === 'loading' ? <Spin /> : loadStatus === 'failed' ? (
          <Alert type="error" title={t('layout.headerUser.preferenceLoadFailed')} />
        ) : <Space orientation="vertical" size={token.marginLG} className="w-full">
          <Space orientation="vertical" size={token.marginXS} className="w-full">
            <Typography.Text strong>{t('layout.headerUser.themeLabel')}</Typography.Text>
            <Radio.Group
              aria-label={t('layout.headerUser.themeModeLabel')}
              optionType="button"
              buttonStyle="solid"
              value={values.mode}
              onChange={(event) => changeDraft('mode', event.target.value)}
              options={[
                { label: t('layout.headerUser.system'), value: 'system' },
                { label: t('layout.headerUser.light'), value: 'light' },
                { label: t('layout.headerUser.dark'), value: 'dark' },
              ]}
            />
          </Space>
          <Space orientation="vertical" size={token.marginXS} className="w-full">
            <Typography.Text strong>{t('layout.headerUser.themeCatalogLabel')}</Typography.Text>
            <Select aria-label={t('layout.headerUser.themeCatalogLabel')} value={values.themeCode} onChange={(value) => changeDraft('themeCode', value)}
              options={(catalog.length ? catalog : [{ themeCode: 'nebula', themeName: 'Nebula' }]).map((entry) => ({ value: entry.themeCode, label: entry.themeName }))} />
          </Space>
          <Space orientation="vertical" size={token.marginXS} className="w-full">
            <Typography.Text strong>{t('layout.headerUser.navigationLayoutLabel')}</Typography.Text>
            <Radio.Group aria-label={t('layout.headerUser.navigationLayoutLabel')} optionType="button" buttonStyle="solid" value={values.navigation} onChange={(event) => changeDraft('navigation', event.target.value)}
              options={[
                { label: t('layout.headerUser.sideNavigation'), value: 'side-nav' },
                { label: t('layout.headerUser.topNavigation'), value: 'top-nav' },
                { label: t('layout.headerUser.mixedNavigation'), value: 'mix-nav' },
              ]} />
          </Space>
          <Space orientation="vertical" size={token.marginXS} className="w-full">
            <Typography.Text strong>{t('layout.headerUser.sidebarLayoutLabel')}</Typography.Text>
            <Radio.Group aria-label={t('layout.headerUser.sidebarLayoutLabel')} optionType="button" buttonStyle="solid" value={values.sidebar} onChange={(event) => changeDraft('sidebar', event.target.value)}
              options={[
                { label: t('layout.headerUser.classicSidebar'), value: 'classic-sidebar' },
                { label: t('layout.headerUser.doubleSidebar'), value: 'double-sidebar' },
                { label: t('layout.headerUser.collapsedSidebar'), value: 'collapsed-sidebar' },
              ]} />
          </Space>
          <Space className="w-full" align="center">
            <Typography.Text strong>{t('layout.headerUser.compactLabel')}</Typography.Text>
            <Switch aria-label={t('layout.headerUser.compactLabel')} checked={values.compact} onChange={(value) => changeDraft('compact', value)} />
          </Space>
          <Space orientation="vertical" size={token.marginXS} className="w-full">
            <Typography.Text strong>{t('layout.headerUser.languageLabel')}</Typography.Text>
            <Radio.Group
              optionType="button"
              buttonStyle="solid"
              value={values.locale}
              onChange={(event) => changeDraft('locale', event.target.value)}
              options={[
                { label: t('layout.headerUser.zhCN'), value: 'zh-CN' },
                { label: t('layout.headerUser.enUS'), value: 'en-US' },
              ]}
            />
          </Space>
        </Space>}
      </Drawer>
    </>
  );
}
