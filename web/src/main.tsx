import { useEffect, useMemo } from 'react';
import { RouterProvider } from 'react-router-dom';
import '@/styles/index.css';
import { I18nextProvider } from 'react-i18next';
import { changeNebulaLanguage, i18n } from '@/i18n';
import { bootstrapI18nOverrides } from '@/i18n/overrides';
import { useLocaleStore } from '@/stores/locale-store';
import { NebulaProvider } from '@/providers/nebula-provider';
import { RealtimeProvider } from '@/providers/realtime-provider';
import type { NebulaBrandConfig } from '@/providers/brand-context';
import { defaultDarkTheme, defaultLightTheme } from '@/providers/themes';
import { TenantBrandLogo } from '@/components/tenant-brand-logo';
import { toCurrentUser } from '@/utils/auth/current-user';
import { getStoredAccessToken, getStoredRefreshToken } from '@/utils/auth/token-session';
import { authService } from '@/api/auth';
import { builtInMenuComponentRegistry } from '@/route/menu-component-registry';
import { createNebulaRouter } from '@/route/create-nebula-router';
import type { NebulaRouteObject } from '@/route/types';
import type { LoginBadgeOptions } from '@/types/auth';
import type { TenantBranding } from '@/types/tenant-profile';
import type { ThemeConfig } from 'antd';
import { useAuthStore } from '@/stores/auth-store';
import { useTenantBrandStore } from '@/stores/tenant-brand-store';

// i18next 必须早于首次渲染对齐用户语言：入口 index.tsx 先 import 本模块再 createRoot，
// i18n 实例已在 `@/i18n` 模块加载时同步初始化（initAsync:false），这里把实例语言
// 同步到持久化的 locale，首屏文案无需等待异步 init，也不会出现 key 闪烁。
void changeNebulaLanguage(useLocaleStore.getState().locale);

// 首屏先按本地基线渲染：这里只同步套用 localStorage 缓存（首屏不出现「基线 → 覆写」跳变），
// 覆写的网络来源是既有 init 调用链——语言切换与登录/登出/切租户时各触发一次 init，不额外加请求。
bootstrapI18nOverrides({
  refreshInit: () => {
    void useTenantBrandStore.getState().load({ force: true });
  },
});

// Permission-controlled business routes are generated from backend menu records via the component registry below.
// If the backend does not provide any usable page, the shell renders its empty-module fallback at the root.
const routes: NebulaRouteObject[] = [];

const authAdapter = {
  getCurrentUser: async () => {
    if (!getStoredAccessToken() && !getStoredRefreshToken()) {
      return null;
    }

    try {
      const currentUser = await authService.getCurrentUser();
      return currentUser ? toCurrentUser(currentUser) : null;
    } catch {
      return null;
    }
  },
};

const loginBadgeOptions: LoginBadgeOptions = { authService };

export function buildTenantBrand(tenant: TenantBranding | null): NebulaBrandConfig | undefined {
  if (!tenant) return undefined;
  const name = tenant.name?.trim() || tenant.shortName?.trim() || tenant.code?.trim();
  if (!name) return undefined;
  const logoUrl = tenant.logo?.trim();
  return {
    name,
    title: name,
    logo: logoUrl ? <TenantBrandLogo src={logoUrl} alt={name} height={26} /> : undefined,
    logoUrl,
    loginTitle: tenant.branding?.loginTitle?.trim() || name,
    loginSubtitle: tenant.branding?.loginSubtitle?.trim(),
    loginBackground: tenant.branding?.loginBackground?.trim(),
    themeColor: tenant.branding?.themeColor?.trim(),
    faviconHref: tenant.branding?.favicon?.trim(),
    footer: {
      copyright: tenant.branding?.footerCopyright?.trim(),
      icp: tenant.branding?.footerIcp?.trim(),
      contactEmail: tenant.branding?.footerContactEmail?.trim(),
      contactPhone: tenant.branding?.footerContactPhone?.trim(),
      website: tenant.branding?.footerWebsite?.trim(),
    },
  };
}

function applyPrimaryColor(theme: ThemeConfig, themeColor?: string): ThemeConfig | undefined {
  if (!themeColor) return undefined;
  return { ...theme, token: { ...(theme.token ?? {}), colorPrimary: themeColor } };
}

export function App() {
  const backendMenus = useAuthStore((state) => state.user?.menuList);
  const tenant = useTenantBrandStore((state) => state.tenant);
  const loadTenantBrand = useTenantBrandStore((state) => state.load);

  useEffect(() => {
    void loadTenantBrand();
  }, [loadTenantBrand]);

  const tenantBrand = useMemo(() => buildTenantBrand(tenant), [tenant]);
  const lightTheme = useMemo(
    () => applyPrimaryColor(defaultLightTheme, tenantBrand?.themeColor),
    [tenantBrand?.themeColor],
  );
  const darkTheme = useMemo(
    () => applyPrimaryColor(defaultDarkTheme, tenantBrand?.themeColor),
    [tenantBrand?.themeColor],
  );
  const routerKey = useMemo(
    () => (backendMenus ? `backend-menu-router:${JSON.stringify(backendMenus)}` : 'static-router'),
    [backendMenus],
  );
  const router = useMemo(
    // Recreate the router when backend menus arrive so dynamic menu routes are registered with the latest permissions.
    () => createNebulaRouter({ routes, backendMenus, componentRegistry: builtInMenuComponentRegistry }),
    [backendMenus],
  );

  return (
    <I18nextProvider i18n={i18n}>
      <NebulaProvider
        authAdapter={authAdapter}
        loginBadge={loginBadgeOptions}
        brand={tenantBrand}
        lightTheme={lightTheme}
        darkTheme={darkTheme}
      >
        {/* 站内信实时通道：以登录用户为生命周期，登录建连、登出/切换用户断连 */}
        <RealtimeProvider>
          <RouterProvider key={routerKey} router={router} />
        </RealtimeProvider>
      </NebulaProvider>
    </I18nextProvider>
  );
}

export default App;
