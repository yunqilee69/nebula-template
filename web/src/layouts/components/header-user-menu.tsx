import { Button, Drawer, Dropdown, Radio, Space, Typography, theme as antdTheme } from 'antd';
import type { MenuProps } from 'antd';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createStyles } from 'antd-style';
import type { NebulaLocale } from '@/i18n/types';
import { useNebulaLoginBadge } from '@/providers/login-badge-provider';
import { clearAuthTokens } from '@/utils/auth/token-session';
import { useNebulaI18n } from '@/hooks/use-nebula-i18n';
import { useNebulaTheme } from '@/hooks/use-nebula-theme';
import { useAuthStore } from '@/stores/auth-store';
import type { NebulaThemeMode } from '@/stores/theme-store';
import { NeImage } from '@/components/ne-image';
import { hasPermission } from '@/utils/permissions';

interface HeaderUserMenuProps {
  readonly compact?: boolean;
  onOpenProfile: () => void;
  onOpenEnterpriseSettings?: () => void;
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
  const user = useAuthStore((state) => state.user);
  const permissions = useAuthStore((state) => state.permissions);
  const roles = useAuthStore((state) => state.roles);
  const clearUser = useAuthStore((state) => state.clearUser);
  const canOpenEnterpriseSettings = Boolean(onOpenEnterpriseSettings)
    // 企业设置并入高级配置页：入口权限跟高级配置菜单走
    && hasPermission(permissions, 'MENU:GENERAL_CONFIG:Allow', { roles });
  const displayName = user?.name || user?.username || t('layout.headerUser.anonymous');
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [draftMode, setDraftMode] = useState<NebulaThemeMode>(mode);
  const [draftLocale, setDraftLocale] = useState<NebulaLocale>(locale);

  function openPreferences() {
    setDraftMode(mode);
    setDraftLocale(locale);
    setPreferencesOpen(true);
  }

  function closePreferences() {
    setPreferencesOpen(false);
  }

  function savePreferences() {
    setMode(draftMode);
    setLocale(draftLocale);
    setPreferencesOpen(false);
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
        extra={
          <Space>
            <Button onClick={closePreferences}>{t('layout.headerUser.cancel')}</Button>
            <Button type="primary" onClick={savePreferences}>
              {t('layout.headerUser.save')}
            </Button>
          </Space>
        }
      >
        <Space orientation="vertical" size={token.marginLG} className="w-full">
          <Space orientation="vertical" size={token.marginXS} className="w-full">
            <Typography.Text strong>{t('layout.headerUser.themeLabel')}</Typography.Text>
            <Radio.Group
              optionType="button"
              buttonStyle="solid"
              value={draftMode}
              onChange={(event) => setDraftMode(event.target.value as NebulaThemeMode)}
              options={[
                { label: t('layout.headerUser.light'), value: 'light' },
                { label: t('layout.headerUser.dark'), value: 'dark' },
              ]}
            />
          </Space>
          <Space orientation="vertical" size={token.marginXS} className="w-full">
            <Typography.Text strong>{t('layout.headerUser.languageLabel')}</Typography.Text>
            <Radio.Group
              optionType="button"
              buttonStyle="solid"
              value={draftLocale}
              onChange={(event) => setDraftLocale(event.target.value as NebulaLocale)}
              options={[
                { label: t('layout.headerUser.zhCN'), value: 'zh-CN' },
                { label: t('layout.headerUser.enUS'), value: 'en-US' },
              ]}
            />
          </Space>
        </Space>
      </Drawer>
    </>
  );
}
