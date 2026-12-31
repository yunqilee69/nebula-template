import { flushSync } from 'react-dom';
import { Breadcrumb, Button, ConfigProvider, Drawer, Dropdown, Grid, Input, Layout, Menu, Tabs, Typography } from 'antd';
import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import type { BreadcrumbProps, MenuProps, TabsProps, InputRef } from 'antd';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { createStyles } from 'antd-style';
import { useNebulaBrand } from '@/providers/brand-context';
import { resolveNebulaIcon } from '@/utils/icons';
import type { NebulaMenuItem } from '@/route/types';
import { useAppStore } from '@/stores/app-store';
import { usePreferenceStore } from '@/stores/preference-store';
import { useNebulaI18n } from '@/hooks/use-nebula-i18n';
import { useSidebarTheme } from '@/hooks/use-sidebar-theme';
import { resolveI18nName } from '@/i18n/key-catalog';
import { nebulaTokens } from '@/providers/tokens';
import { HeaderTenantSwitcher } from './components/header-tenant-switcher';
import { HeaderUserMenu } from './components/header-user-menu';
import { NotificationBell } from './components/notification-bell';
import { PopupAnnouncement } from './components/popup-announcement';
import { RouteTabTitleProvider } from './route-tab-title';

const { Header, Sider, Content } = Layout;

const useStyles = createStyles(({ token }, props: { readonly sidebarColor?: string; readonly menuTheme: 'light' | 'dark' }) => ({
  shell: {
    height: '100dvh',
    flexDirection: 'column' as const,
    overflow: 'hidden',
    background: token.colorBgLayout,
  },
  body: {
    flex: 1,
    height: '100dvh',
    minHeight: 0,
    overflow: 'hidden',
  },
  topNavigation: {
    display: 'flex',
    alignItems: 'center',
    gap: token.marginLG,
    minHeight: nebulaTokens.headerHeight,
    paddingInline: token.paddingLG,
    background: token.colorBgContainer,
    borderBottom: `1px solid ${token.colorBorderSecondary}`,
    '& > .ant-menu': { flex: 1, minWidth: 0 },
  },
  groupRail: {
    flex: '0 0 112px',
    width: 112,
    minHeight: 0,
    overflow: 'hidden auto',
    background: token.colorBgContainer,
    borderRight: `1px solid ${token.colorBorderSecondary}`,
    '& .ant-menu': { borderInlineEnd: 0 },
  },
  mobileMenu: {
    padding: 0,
  },
  mobileHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: token.marginXS,
    minWidth: 0,
  },
  sider: {
    position: 'sticky' as const,
    top: 0,
    zIndex: 1,
    display: 'flex',
    flexDirection: 'column' as const,
    height: '100dvh',
    overflow: 'visible',
    scrollbarWidth: 'thin' as const,
    borderRight: `1px solid ${token.colorBorder}`,
    background: props.sidebarColor ?? token.colorBgContainer,
    '& .ant-layout-sider-children': {
      display: 'flex',
      flexDirection: 'column' as const,
      height: '100%',
      minHeight: 0,
    },
  },
  brandHeader: {
    position: 'relative' as const,
    height: nebulaTokens.headerHeight,
    display: 'flex',
    alignItems: 'center',
    gap: token.marginSM,
    borderBottom: `1px solid ${token.colorBorder}`,
    background: props.sidebarColor ?? token.colorBgContainer,
  },
  brandHeaderExpanded: {
    justifyContent: 'flex-start',
    paddingInline: token.paddingMD,
  },
  brandHeaderCollapsed: {
    justifyContent: 'center',
    paddingInline: 0,
  },
  brandLogo: {
    display: 'inline-flex',
    color: token.colorPrimary,
  },
  brandTitle: {
    color: token.colorTextLightSolid,
  },
  sidebarBrandTitle: {
    color: props.menuTheme === 'dark' ? token.colorTextLightSolid : token.colorText,
  },
  collapseButton: {
    border: `1px solid ${token.colorBorder}`,
    background: props.sidebarColor ?? token.colorBgContainer,
    boxShadow: token.boxShadowSecondary,
    '& .ant-btn-icon': {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      lineHeight: 0,
    },
  },
  collapseIcon: {
    color: token.colorTextTertiary,
    fontSize: 14,
    width: 14,
    height: 14,
    lineHeight: '14px',
    '& svg': {
      width: 14,
      height: 14,
    },
  },
  menu: {
    borderInlineEnd: 0,
    paddingBlock: token.paddingSM,
  },
  menuWrapper: {
    flex: 1,
    minHeight: 0,
    overflow: 'hidden auto',
  },
  workspace: {
    minWidth: 0,
    height: '100%',
    overflow: 'hidden',
    background: token.colorBgLayout,
  },
  header: {
    height: nebulaTokens.headerHeight,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingInline: token.paddingLG,
    background: token.colorBgContainer,
    borderBottom: `1px solid ${token.colorBorderSecondary}`,
  },
  headerActions: {
    display: 'flex',
    alignItems: 'center',
    flexShrink: 0,
    gap: token.marginXS,
  },
  compactHeader: {
    paddingInline: token.paddingXS,
  },
  compactHeaderActions: {
    gap: token.marginXXS,
  },
  routeTabs: {
    '& .ant-tabs-nav-list': {
      gap: 4,
    },
  },
  tabs: {
    height: nebulaTokens.tabsHeight,
    paddingInline: token.paddingXS,
    paddingTop: token.paddingXS,
    background: token.colorBgContainer,
    borderBottom: `1px solid ${token.colorBorderSecondary}`,
  },
  content: {
    display: 'flex',
    flexDirection: 'column' as const,
    minHeight: 0,
    overflow: 'auto',
    padding: token.padding,
    background: token.colorBgLayout,
  },
  contentInner: {
    display: 'flex',
    flexDirection: 'column' as const,
    flex: '1 1 auto',
    minHeight: 0,
    height: '100%',
  },
}));

interface NebulaLayoutProps {
  title?: string;
  logo?: ReactNode;
  menuItems?: NebulaMenuItem[];
  rightContent?: ReactNode;
  children?: ReactNode;
}

interface RouteTab {
  /** pathname + search，标签唯一标识，同时作为切回标签时的导航目标 */
  path: string;
  label: string;
  closable: boolean;
  renamed?: boolean;
}

function toTabPath(pathname: string, search: string): string {
  return `${pathname}${search}`;
}

function toPathname(path: string): string {
  return path.split(/[?#]/, 1)[0];
}

function toTabKey(path: string): string {
  return `tab-${Array.from(path, (ch) => ch.codePointAt(0)).join('-')}`;
}

function flattenMenuItems(items: NebulaMenuItem[]): NebulaMenuItem[] {
  return items.flatMap((item) => [item, ...flattenMenuItems(item.children ?? [])]);
}

function findMenuItem(items: NebulaMenuItem[], path: string): NebulaMenuItem | undefined {
  return flattenMenuItems(items).find((item) => item.path === path);
}

function findMenuPath(items: NebulaMenuItem[], path: string, parents: NebulaMenuItem[] = []): NebulaMenuItem[] {
  for (const item of items) {
    const nextParents = [...parents, item];
    if (item.path === path) {
      return nextParents;
    }
    const childMatch = findMenuPath(item.children ?? [], path, nextParents);
    if (childMatch.length > 0) {
      return childMatch;
    }
  }
  return [];
}

/** 只有目录才是分组；其余类型（含未知类型）一律视为菜单 */
const CATALOG_MENU_TYPE = 'CATALOG';

/**
 * 判断菜单项是否可导航。分组与否只由菜单类型决定：目录固定不可点击，其余类型都是可跳转页面。
 * type 缺失按菜单处理。
 */
function isNavigableMenuItem(item: NebulaMenuItem): boolean {
  return item.type?.toUpperCase() !== CATALOG_MENU_TYPE;
}

function isVisibleInRouteTabs(item: NebulaMenuItem): boolean {
  return item.visibleInTab !== false;
}

type TranslateMenuName = (key: string) => string;

function toMenuItems(items: NebulaMenuItem[], t: TranslateMenuName): MenuProps['items'] {
  return items
    .filter((item) => !item.hidden)
    .map((item) => {
      const navigable = isNavigableMenuItem(item);
      const name = resolveI18nName(item, t);
      return {
        key: toTabKey(item.path),
        icon: item.iconNode ?? resolveNebulaIcon(item.icon),
        label: navigable ? <Link to={item.path}>{name}</Link> : name,
        title: name,
        // 菜单不是分组：即使挂了子菜单也不展开成子节点，那是数据错误，数据修好后自然消失
        children: !navigable && item.children?.length ? toMenuItems(item.children, t) : undefined,
      };
    });
}

function createSidebarCollapseIcon(collapsed: boolean, className?: string): ReactNode {
  return collapsed ? (
    <RightOutlined className={className} aria-hidden="true" data-testid="nebula-sidebar-expand-icon" />
  ) : (
    <LeftOutlined className={className} aria-hidden="true" data-testid="nebula-sidebar-collapse-icon" />
  );
}

function createInitialTabs(
  items: NebulaMenuItem[],
  currentPath: string,
  currentTitle: string,
  t: TranslateMenuName,
): RouteTab[] {
  const currentPathname = toPathname(currentPath);
  const currentItem = findMenuItem(items, currentPathname);
  const firstItem = flattenMenuItems(items).find((item) => isNavigableMenuItem(item) && isVisibleInRouteTabs(item));

  if (!firstItem) {
    return [{ path: currentPath, label: currentTitle, closable: true, renamed: false }];
  }

  if (!currentItem || !isVisibleInRouteTabs(currentItem)) {
    return [{ path: firstItem.path, label: resolveI18nName(firstItem, t), closable: true, renamed: false }];
  }

  if (firstItem.path === currentPathname) {
    return [{ path: currentPath, label: currentTitle, closable: true, renamed: false }];
  }

  return [
    { path: firstItem.path, label: resolveI18nName(firstItem, t), closable: true, renamed: false },
    { path: currentPath, label: currentTitle, closable: true, renamed: false },
  ];
}

function upsertRouteTab(currentTabs: RouteTab[], path: string, label: string): RouteTab[] {
  const existingTab = currentTabs.find((tab) => tab.path === path);
  if (existingTab) {
    if (existingTab.renamed || existingTab.label === label) {
      return currentTabs;
    }
    return currentTabs.map((tab) => (tab.path === path ? { ...tab, label } : tab));
  }
  return [...currentTabs, { path, label, closable: true, renamed: false }];
}

function resolveVisibleRouteTabLabel(
  items: NebulaMenuItem[],
  path: string,
  builtInLabels: Readonly<Record<string, string>>,
  t: TranslateMenuName,
): string | undefined {
  const item = findMenuItem(items, path);
  if (!item) return builtInLabels[path];
  return isNavigableMenuItem(item) && isVisibleInRouteTabs(item) ? resolveI18nName(item, t) : undefined;
}

function getTabKeyFromElement(element: HTMLElement): string | null {
  const tabEl = element.closest('[role="tab"]');
  if (!tabEl) return null;
  const dataTabKey = tabEl.getAttribute('data-nebula-tab-key');
  if (dataTabKey) return dataTabKey;
  const id = tabEl.id;
  if (!id) return null;
  const match = id.match(/^rc-tabs-[^-]+-tab-(.+)$/);
  return match ? match[1] : null;
}

function findTabElement(tabKey: string): HTMLElement | null {
  const tabElements = document.querySelectorAll<HTMLElement>('[role="tab"]');
  for (const element of tabElements) {
    if (element.getAttribute('data-nebula-tab-key') === tabKey || element.id.endsWith(`-${tabKey}`)) {
      return element;
    }
  }
  return null;
}

interface TabLabelProps {
  tabKey: string;
  label: string;
  renameAriaLabel: string;
  editingTabKey: string | null;
  editValue: string;
  onEditValueChange: (value: string) => void;
  onEditSave: (value: string) => void;
  onEditCancel: () => void;
}

function TabLabel({
  tabKey,
  label,
  renameAriaLabel,
  editingTabKey,
  editValue,
  onEditValueChange,
  onEditSave,
  onEditCancel,
}: TabLabelProps) {
  const inputRef = useRef<InputRef>(null);
  const editingStartTimeRef = useRef<number | null>(null);

  const isEditing = editingTabKey === tabKey;

  useEffect(() => {
    if (isEditing && inputRef.current) {
      editingStartTimeRef.current = Date.now();
      inputRef.current.focus();
    }
  }, [isEditing]);

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      const trimmed = editValue.trim();
      if (trimmed) {
        onEditSave(trimmed);
      } else {
        onEditCancel();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onEditCancel();
    }
  };

  const handleInputBlur = () => {
    if (editingStartTimeRef.current && Date.now() - editingStartTimeRef.current < 100) {
      editingStartTimeRef.current = null;
      return;
    }
    const trimmed = editValue.trim();
    if (trimmed) {
      onEditSave(trimmed);
    } else {
      onEditCancel();
    }
  };

  if (isEditing) {
    return (
      <Input
        ref={inputRef}
        value={editValue}
        onChange={(e) => onEditValueChange(e.target.value)}
        onKeyDown={handleInputKeyDown}
        onBlur={handleInputBlur}
        aria-label={renameAriaLabel}
        size="small"
        style={{ width: 100 }}
        onClick={(e) => e.stopPropagation()}
      />
    );
  }

  return <span>{label}</span>;
}

export function NebulaLayout({
  title,
  logo,
  menuItems = [],
  rightContent,
  children,
}: NebulaLayoutProps) {
  const brand = useNebulaBrand();
  const brandTitle = title ?? brand.name;
  const brandLogo = logo ?? brand.logo;
  const location = useLocation();
  const navigate = useNavigate();
  const siderCollapsed = useAppStore((state) => state.siderCollapsed);
  const setSiderCollapsed = useAppStore((state) => state.setSiderCollapsed);
  const { t } = useNebulaI18n();
  const sidebarTheme = useSidebarTheme();
  const sidebarThemeConfig = useMemo(() => ({
    components: {
      Layout: { siderBg: sidebarTheme.sidebarColor },
      Menu: sidebarTheme.menuTheme === 'dark'
        ? { darkItemBg: sidebarTheme.sidebarColor, darkSubMenuItemBg: sidebarTheme.sidebarColor }
        : { itemBg: sidebarTheme.sidebarColor, subMenuItemBg: sidebarTheme.sidebarColor },
    },
  }), [sidebarTheme.menuTheme, sidebarTheme.sidebarColor]);
  const { styles, cx } = useStyles({ sidebarColor: sidebarTheme.sidebarColor, menuTheme: sidebarTheme.menuTheme });
  const screens = Grid.useBreakpoint();
  const compactHeader = screens.xs === true;
  const mobileNavigation = screens.xs === true && screens.lg === false;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const navigationLayoutCode = usePreferenceStore((state) => state.navigationLayoutCode);
  const sidebarLayoutCode = usePreferenceStore((state) => state.sidebarLayoutCode);
  const topNavigation = !mobileNavigation && navigationLayoutCode !== 'side-nav';
  const splitNavigation = !mobileNavigation && (navigationLayoutCode === 'mix-nav'
    || (navigationLayoutCode === 'side-nav' && sidebarLayoutCode === 'double-sidebar'));

  const currentMenuPath = useMemo(
    () => findMenuPath(menuItems, location.pathname),
    [location.pathname, menuItems],
  );
  const currentMenuItem = currentMenuPath.at(-1) ?? findMenuItem(menuItems, location.pathname);
  const currentTitle = currentMenuItem ? resolveI18nName(currentMenuItem, t) : brandTitle;
  const currentTabPath = toTabPath(location.pathname, location.search);
  const requestedSelectedPath = currentMenuItem?.activeMenuPath ?? location.pathname;
  const selectedMenuItem = findMenuItem(menuItems, requestedSelectedPath);
  const selectedMenuPath = selectedMenuItem && isNavigableMenuItem(selectedMenuItem)
    ? selectedMenuItem.path
    : selectedMenuItem && currentMenuItem && isNavigableMenuItem(currentMenuItem)
      ? currentMenuItem.path
      : undefined;
  const selectedMenuHierarchy = useMemo(
    () => findMenuPath(menuItems, selectedMenuPath ?? location.pathname),
    [location.pathname, menuItems, selectedMenuPath],
  );
  const openMenuKeys = selectedMenuHierarchy.slice(0, -1).map((item) => toTabKey(item.path));
  const visibleRootItems = menuItems.filter((item) => !item.hidden);
  const activeGroup = selectedMenuHierarchy[0];
  const sidebarItems = splitNavigation
    ? activeGroup && !isNavigableMenuItem(activeGroup) ? activeGroup.children ?? [] : []
    : menuItems;
  const showSidebar = !mobileNavigation && navigationLayoutCode !== 'top-nav'
    && (!splitNavigation || sidebarItems.some((item) => !item.hidden));
  const groupMenuItems: MenuProps['items'] = visibleRootItems.map((item) => ({
    key: toTabKey(item.path),
    label: resolveI18nName(item, t),
    icon: item.iconNode ?? resolveNebulaIcon(item.icon),
  }));

  const builtInRouteTabLabels = useMemo<Readonly<Record<string, string>>>(
    () => ({
      '/profile/info': t('layout.headerUser.profile'),
      '/notify/inbox': t('layout.notificationInbox'),
    }),
    [t],
  );

  const currentRouteTabLabel = useMemo(
    () => resolveVisibleRouteTabLabel(menuItems, location.pathname, builtInRouteTabLabels, t),
    [builtInRouteTabLabels, location.pathname, menuItems, t],
  );

  const [tabs, setTabs] = useState<RouteTab[]>(() => createInitialTabs(menuItems, currentTabPath, currentTitle, t));
  const [customTabTitles, setCustomTabTitles] = useState<Record<string, string>>({});

  const [editingTabKey, setEditingTabKey] = useState<string | null>(null);
  const [editValue, setEditValue] = useState<string>('');
  const [routeRefreshKeys, setRouteRefreshKeys] = useState<Record<string, number>>({});
  const [pendingRefreshPath, setPendingRefreshPath] = useState<string | null>(null);

  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;

  const customTabTitlesRef = useRef(customTabTitles);
  customTabTitlesRef.current = customTabTitles;

  const resolveTabLabel = useCallback(
    (tab: RouteTab) => (tab.renamed ? tab.label : customTabTitles[tab.path] ?? tab.label),
    [customTabTitles],
  );

  const setTabTitle = useCallback((path: string, title: string) => {
    setCustomTabTitles((current) => (current[path] === title ? current : { ...current, [path]: title }));
  }, []);

  const tabTitleContextValue = useMemo(
    () => ({ path: currentTabPath, setTitle: setTabTitle }),
    [currentTabPath, setTabTitle],
  );

  useEffect(() => {
    const handleDblClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const tabKey = getTabKeyFromElement(target);
      if (tabKey) {
        const currentTabs = tabsRef.current;
        const tab = currentTabs.find((t) => toTabKey(t.path) === tabKey);
        if (tab) {
          const label = tab.renamed ? tab.label : customTabTitlesRef.current[tab.path] ?? tab.label;
          flushSync(() => {
            setEditingTabKey(tabKey);
            setEditValue(label);
          });
        }
      }
    };

    document.addEventListener('dblclick', handleDblClick, true);

    return () => {
      document.removeEventListener('dblclick', handleDblClick, true);
    };
  }, []);

  useEffect(() => {
    for (const tab of tabs) {
      const tabKey = toTabKey(tab.path);
      const element = findTabElement(tabKey);
      element?.setAttribute('aria-label', resolveTabLabel(tab));
      element?.setAttribute('data-nebula-tab-key', tabKey);
    }
  }, [resolveTabLabel, tabs]);

  useEffect(() => {
    setTabs((prev) =>
      prev.map((tab) => {
        if (tab.renamed) {
          return tab;
        }
        const item = findMenuItem(menuItems, toPathname(tab.path));
        const updatedLabel = item ? resolveI18nName(item, t) : tab.label;
        return updatedLabel !== tab.label ? { ...tab, label: updatedLabel } : tab;
      }),
    );
  }, [menuItems, t]);

  useEffect(() => {
    setCustomTabTitles((current) => {
      const tabPaths = new Set(tabs.map((tab) => tab.path));
      const nextEntries = Object.entries(current).filter(([path]) => tabPaths.has(path));
      return nextEntries.length === Object.keys(current).length ? current : Object.fromEntries(nextEntries);
    });
  }, [tabs]);

  useEffect(() => {
    if (!currentRouteTabLabel) return;
    setTabs((currentTabs) => upsertRouteTab(currentTabs, currentTabPath, currentRouteTabLabel));
  }, [currentRouteTabLabel, currentTabPath]);

  useEffect(() => {
    if (pendingRefreshPath !== currentTabPath) return;

    setRouteRefreshKeys((current) => ({
      ...current,
      [pendingRefreshPath]: (current[pendingRefreshPath] ?? 0) + 1,
    }));
    setPendingRefreshPath(null);
  }, [currentTabPath, pendingRefreshPath]);

  const breadcrumbItems: BreadcrumbProps['items'] = currentMenuPath.length
    ? currentMenuPath.map((item, index) => {
        const name = resolveI18nName(item, t);
        return {
          title:
            index === currentMenuPath.length - 1 || !isNavigableMenuItem(item) ? (
              name
            ) : (
              <Link to={item.path}>{name}</Link>
            ),
        };
      })
    : [{ title: currentTitle }];

  const activeTabKey = toTabKey(currentTabPath);

  function openRoute(path: string) {
    const targetMenuItem = findMenuItem(menuItems, path);
    const label = targetMenuItem ? resolveI18nName(targetMenuItem, t) : path;
    openRouteWithLabel(path, label);
  }

  function addRouteTabWithLabel(path: string, label: string) {
    setTabs((currentTabs) => upsertRouteTab(currentTabs, path, label));
  }

  function openRouteWithLabel(path: string, label: string) {
    addRouteTabWithLabel(path, label);
    navigate(path);
  }

  function openMenuKey(key: string) {
    const item = flattenMenuItems(menuItems).find((menuItem) => toTabKey(menuItem.path) === key);
    if (item && isNavigableMenuItem(item)) {
      if (isVisibleInRouteTabs(item)) {
        openRoute(item.path);
      } else {
        navigate(item.path);
      }
      setMobileMenuOpen(false);
    }
  }

  function openGroup(key: string) {
    const group = visibleRootItems.find((item) => toTabKey(item.path) === key);
    if (!group) return;
    const target = isNavigableMenuItem(group) ? group
      : flattenMenuItems(group.children ?? []).find((item) => !item.hidden && isNavigableMenuItem(item));
    if (target) openMenuKey(toTabKey(target.path));
  }

  function getWorkspaceFallbackTab(): RouteTab {
    const flatItems = flattenMenuItems(menuItems);
    const fallbackItems = flatItems.filter((item) => isNavigableMenuItem(item) && isVisibleInRouteTabs(item));
    const workspaceItem = fallbackItems.find((item) => item.path === '/') ?? fallbackItems[0];

    return {
      path: workspaceItem?.path ?? '/',
      label: workspaceItem ? resolveI18nName(workspaceItem, t) : currentTitle,
      closable: true,
      renamed: false,
    };
  }

  function ensureTabsWithFallback(nextTabs: RouteTab[]): RouteTab[] {
    return nextTabs.length > 0 ? nextTabs : [getWorkspaceFallbackTab()];
  }

  function navigateToFallbackForClosedActiveTab(
    removedActiveKey: string,
    nextTabs: RouteTab[],
    targetIndex: number,
  ) {
    if (removedActiveKey !== activeTabKey) return;

    const fallback = nextTabs[targetIndex - 1] ?? nextTabs[targetIndex] ?? nextTabs[0] ?? getWorkspaceFallbackTab();
    navigate(fallback.path);
  }

  function closeRouteTab(sanitizedKey: string) {
    setTabs((currentTabs) => {
      const targetIndex = currentTabs.findIndex((tab) => toTabKey(tab.path) === sanitizedKey);
      if (targetIndex < 0) {
        return currentTabs;
      }

      const nextTabsWithoutFallback = currentTabs.filter((tab) => toTabKey(tab.path) !== sanitizedKey);
      const nextTabs = ensureTabsWithFallback(nextTabsWithoutFallback);
      navigateToFallbackForClosedActiveTab(sanitizedKey, nextTabs, targetIndex);

      return nextTabs;
    });
  }

  function closeOtherTabs(keepKey: string) {
    setTabs((currentTabs) => {
      const keepTab = currentTabs.find((tab) => toTabKey(tab.path) === keepKey);
      if (!keepTab) return currentTabs;

      navigate(keepTab.path);
      return [keepTab];
    });
  }

  function closeLeftTabs(tabKey: string) {
    setTabs((currentTabs) => {
      const targetIndex = currentTabs.findIndex((tab) => toTabKey(tab.path) === tabKey);
      if (targetIndex <= 0) return currentTabs;

      const nextTabs = currentTabs.slice(targetIndex);
      if (!nextTabs.some((tab) => toTabKey(tab.path) === activeTabKey)) {
        navigate(nextTabs[0]?.path ?? getWorkspaceFallbackTab().path);
      }
      return ensureTabsWithFallback(nextTabs);
    });
  }

  function closeRightTabs(tabKey: string) {
    setTabs((currentTabs) => {
      const targetIndex = currentTabs.findIndex((tab) => toTabKey(tab.path) === tabKey);
      if (targetIndex < 0 || targetIndex >= currentTabs.length - 1) return currentTabs;

      const nextTabs = currentTabs.slice(0, targetIndex + 1);
      if (!nextTabs.some((tab) => toTabKey(tab.path) === activeTabKey)) {
        navigate(nextTabs.at(-1)?.path ?? getWorkspaceFallbackTab().path);
      }
      return ensureTabsWithFallback(nextTabs);
    });
  }

  function openInNewWindow(path: string) {
    const nextUrl = new URL(path, window.location.origin);
    window.open(`/redirect${nextUrl.pathname}${nextUrl.search}`, '_blank', 'noopener,noreferrer');
  }

  function refreshRouteTab(tabKey: string) {
    const tab = tabs.find((item) => toTabKey(item.path) === tabKey);
    if (!tab) return;

    if (tabKey !== activeTabKey) {
      setPendingRefreshPath(tab.path);
      navigate(tab.path);
      return;
    }

    setRouteRefreshKeys((current) => ({
      ...current,
      [tab.path]: (current[tab.path] ?? 0) + 1,
    }));
  }

  function handleRenameSave(tabKey: string, newLabel: string) {
    flushSync(() => {
      setTabs((prev) =>
        prev.map((tab) =>
          toTabKey(tab.path) === tabKey ? { ...tab, label: newLabel, renamed: true } : tab,
        ),
      );
      setEditingTabKey(null);
      setEditValue('');
    });
  }

  function handleRenameCancel() {
    setEditingTabKey(null);
    setEditValue('');
  }

  const tabItems: TabsProps['items'] = tabs.map((tab) => {
    const tabKey = toTabKey(tab.path);

    return {
      key: tabKey,
      label: (
        <TabLabel
          tabKey={tabKey}
          label={resolveTabLabel(tab)}
          renameAriaLabel={t('layout.tabRenameAriaLabel')}
          editingTabKey={editingTabKey}
          editValue={editValue}
          onEditValueChange={setEditValue}
          onEditSave={(value) => handleRenameSave(tabKey, value)}
          onEditCancel={handleRenameCancel}
        />
      ),
      closable: tab.closable,
    };
  });

  function createTabContextMenuItems(tabKey: string): MenuProps['items'] {
    const targetIndex = tabs.findIndex((item) => toTabKey(item.path) === tabKey);
    const tabExists = targetIndex >= 0;

    return [
      { key: 'refresh', label: t('layout.tabContextMenu.refresh'), disabled: !tabExists },
      { key: 'close-current', label: t('layout.tabContextMenu.closeCurrent'), disabled: !tabExists },
      { key: 'close-left', label: t('layout.tabContextMenu.closeLeft'), disabled: !tabExists || targetIndex === 0 },
      {
        key: 'close-right',
        label: t('layout.tabContextMenu.closeRight'),
        disabled: !tabExists || targetIndex === tabs.length - 1,
      },
      { key: 'close-others', label: t('layout.tabContextMenu.closeOthers'), disabled: !tabExists || tabs.length <= 1 },
      { key: 'open-new-window', label: t('layout.tabContextMenu.openInNewWindow'), disabled: !tabExists },
    ];
  }

  function handleTabContextMenuClick(actionKey: string, tabKey: string) {
    const tab = tabs.find((item) => toTabKey(item.path) === tabKey);
    if (!tab) return;

    if (actionKey === 'refresh') {
      refreshRouteTab(tabKey);
    } else if (actionKey === 'close-current') {
      closeRouteTab(tabKey);
    } else if (actionKey === 'close-left') {
      closeLeftTabs(tabKey);
    } else if (actionKey === 'close-right') {
      closeRightTabs(tabKey);
    } else if (actionKey === 'close-others') {
      closeOtherTabs(tabKey);
    } else if (actionKey === 'open-new-window') {
      openInNewWindow(tab.path);
    }
  }

  return (
    <Layout className={styles.shell}>
      <PopupAnnouncement />
      {topNavigation && (
        <nav className={styles.topNavigation} aria-label={t(navigationLayoutCode === 'mix-nav'
          ? 'layout.groupNavigationAriaLabel' : 'layout.topNavigationAriaLabel')}>
          <span className={styles.brandLogo} aria-hidden="true">{brandLogo}</span>
          <Typography.Text strong className={styles.brandTitle}>{brandTitle}</Typography.Text>
          <Menu
            mode="horizontal"
            selectedKeys={navigationLayoutCode === 'mix-nav'
              ? activeGroup ? [toTabKey(activeGroup.path)] : []
              : selectedMenuPath ? [toTabKey(selectedMenuPath)] : []}
            items={navigationLayoutCode === 'mix-nav' ? groupMenuItems : toMenuItems(menuItems, t)}
            onClick={({ key }) => navigationLayoutCode === 'mix-nav'
              ? openGroup(String(key)) : openMenuKey(String(key))}
          />
        </nav>
      )}
      <Drawer
        title={brandTitle}
        placement="left"
        open={mobileNavigation && mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        destroyOnHidden
        classNames={{ body: styles.mobileMenu }}
      >
        <nav aria-label={t('layout.sidebarAriaLabel')}>
          <Menu
            mode="inline"
            selectedKeys={selectedMenuPath ? [toTabKey(selectedMenuPath)] : []}
            defaultOpenKeys={openMenuKeys}
            items={toMenuItems(menuItems, t)}
            onClick={({ key }) => openMenuKey(String(key))}
          />
        </nav>
      </Drawer>
      <Layout hasSider={showSidebar || (splitNavigation && !topNavigation)} className={styles.body}>
      {splitNavigation && !topNavigation && (
        <nav className={styles.groupRail} aria-label={t('layout.groupNavigationAriaLabel')}>
          <Menu
            mode="inline"
            selectedKeys={activeGroup ? [toTabKey(activeGroup.path)] : []}
            items={groupMenuItems}
            onClick={({ key }) => openGroup(String(key))}
          />
        </nav>
      )}
      {showSidebar && (
      <ConfigProvider theme={sidebarThemeConfig}>
      <Sider
        width={nebulaTokens.siderWidth}
        collapsedWidth={nebulaTokens.siderCollapsedWidth}
        collapsible
        collapsed={siderCollapsed}
        theme={sidebarTheme.menuTheme}
        trigger={null}
        role="navigation"
        aria-label={t('layout.sidebarAriaLabel')}
        className={styles.sider}
      >
        <div
          data-testid="nebula-sidebar-brand"
          className={cx(styles.brandHeader, siderCollapsed ? styles.brandHeaderCollapsed : styles.brandHeaderExpanded)}
        >
          <span aria-hidden="true" className={styles.brandLogo}>
            {brandLogo ?? createSidebarCollapseIcon(false, cx('nebula-sidebar-collapse-control-icon', styles.collapseIcon))}
          </span>
          {!siderCollapsed && (
            <Typography.Text strong ellipsis className={styles.sidebarBrandTitle}>
              {brandTitle}
            </Typography.Text>
          )}
          <Button
            type="text"
            icon={createSidebarCollapseIcon(siderCollapsed, cx('nebula-sidebar-collapse-control-icon', styles.collapseIcon))}
            aria-label={siderCollapsed ? t('layout.sidebarExpand') : t('layout.sidebarCollapse')}
            aria-expanded={!siderCollapsed}
            onClick={() => setSiderCollapsed(!siderCollapsed)}
            className={styles.collapseButton}
            style={{
              position: 'absolute',
              insetInlineEnd: -16,
              top: '50%',
              transform: 'translateY(-50%)',
              zIndex: 2,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 32,
              height: 32,
              minWidth: 32,
              padding: 0,
              borderRadius: '50%',
            }}
          />
        </div>
        <div className={styles.menuWrapper}>
          <Menu
            theme={sidebarTheme.menuTheme}
            mode="inline"
            selectedKeys={selectedMenuPath ? [toTabKey(selectedMenuPath)] : []}
            defaultOpenKeys={openMenuKeys}
            items={toMenuItems(sidebarItems, t)}
            onClick={({ key }) => openMenuKey(String(key))}
            className={styles.menu}
          />
        </div>
      </Sider>
      </ConfigProvider>
      )}
      <Layout className={styles.workspace}>
        <Header
          className={cx(styles.header, compactHeader && styles.compactHeader)}
        >
          <div className={styles.mobileHeader}>
            {mobileNavigation && (
              <Button
                type="text"
                icon={createSidebarCollapseIcon(!mobileMenuOpen, styles.collapseIcon)}
                aria-label={t(mobileMenuOpen ? 'layout.sidebarCollapse' : 'layout.sidebarExpand')}
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen((open) => !open)}
              />
            )}
            <Breadcrumb aria-label={t('layout.breadcrumbAriaLabel')} items={breadcrumbItems} />
          </div>
          {rightContent ?? (
            <div className={cx(styles.headerActions, compactHeader && styles.compactHeaderActions)}>
              <NotificationBell onOpenInboxTab={(path) => addRouteTabWithLabel(path, t('layout.notificationInbox'))} />
              <HeaderTenantSwitcher />
              <HeaderUserMenu
                compact={compactHeader}
                onOpenProfile={() => openRouteWithLabel('/profile/info', t('layout.headerUser.profile'))}
              />
            </div>
          )}
        </Header>
        <div className={cx('nebula-route-tabs', styles.routeTabs)}>
          <Tabs
            type="editable-card"
            hideAdd
            activeKey={activeTabKey}
            items={tabItems}
            locale={{ removeAriaLabel: t('layout.tabContextMenu.closeCurrent') }}
            onChange={(sanitizedKey) => {
              const tab = tabs.find((t) => toTabKey(t.path) === sanitizedKey);
              if (tab) openRouteWithLabel(tab.path, tab.label);
            }}
            onEdit={(targetKey, action) => {
              if (action === 'remove') {
                closeRouteTab(String(targetKey));
              }
            }}
            renderTabBar={(tabBarProps, DefaultTabBar) => (
              <DefaultTabBar {...tabBarProps}>
                {(node) => {
                  const tabKey = String(node.key);
                  return (
                    <Dropdown
                      trigger={['contextMenu']}
                      menu={{
                        items: createTabContextMenuItems(tabKey),
                        selectable: false,
                        onClick: ({ key }) => handleTabContextMenuClick(String(key), tabKey),
                        'aria-label': t('layout.tabContextMenu.ariaLabel'),
                      }}
                    >
                      <div>{node}</div>
                    </Dropdown>
                  );
                }}
              </DefaultTabBar>
            )}
            className={styles.tabs}
          />
        </div>
        <Content
          role="main"
          className={styles.content}
          style={{ flex: '1 1 0%' }}
        >
          <RouteTabTitleProvider value={tabTitleContextValue}>
            <div
              key={`${currentTabPath}:${routeRefreshKeys[currentTabPath] ?? 0}`}
              className={styles.contentInner}
            >
              {children ?? <Outlet />}
            </div>
          </RouteTabTitleProvider>
        </Content>
      </Layout>
      </Layout>
    </Layout>
  );
}
