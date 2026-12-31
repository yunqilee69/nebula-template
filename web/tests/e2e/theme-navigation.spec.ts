import { expect, test, type Page, type Route } from '@playwright/test';

/**
 * Real Chromium renders the Vite app through index.html -> src/index.tsx -> src/main.tsx.
 * The browser's HTTP traffic is intercepted with Playwright page.route; API responses are
 * simulated, while rendering, responsive breakpoints, events, routing and reload are real.
 */

type Preferences = {
  localeTag: string;
  themeCode: string;
  navigationLayoutCode: 'side-nav' | 'top-nav' | 'mix-nav';
  sidebarLayoutCode: 'classic-sidebar' | 'double-sidebar' | 'collapsed-sidebar';
};

const initialPreferences: Preferences = {
  localeTag: 'zh-CN',
  themeCode: 'nebula-light',
  navigationLayoutCode: 'side-nav',
  sidebarLayoutCode: 'classic-sidebar',
};

const menuList = [
  {
    id: 'catalog-workspace',
    code: 'WORKSPACE',
    name: '工作台分组',
    type: 'CATALOG',
    path: '/workspace-group',
    status: 1,
    sort: 0,
    children: [
      {
        id: 'dashboard',
        parentId: 'catalog-workspace',
        code: 'DASHBOARD',
        name: '仪表盘',
        type: 'MENU',
        path: '/dashboard',
        component: 'DashboardPage',
        status: 1,
        sort: 1,
      },
      {
        id: 'profile-route',
        parentId: 'catalog-workspace',
        code: 'PROFILE_ROUTE',
        name: '辅助页面',
        type: 'MENU',
        path: '/profile-route',
        component: 'DashboardPage',
        status: 1,
        sort: 2,
      },
    ],
  },
  {
    id: 'catalog-admin',
    code: 'ADMINISTRATION',
    name: '系统管理分组',
    type: 'CATALOG',
    path: '/administration',
    status: 1,
    sort: 1,
    children: [
      {
        id: 'settings-route',
        parentId: 'catalog-admin',
        code: 'SETTINGS_ROUTE',
        name: '设置示例',
        type: 'MENU',
        path: '/settings-route',
        component: 'DashboardPage',
        status: 1,
        sort: 1,
      },
    ],
  },
];

const themes = {
  themes: [
    {
      themeCode: 'nebula-light',
      themeName: 'Nebula Light',
      builtin: true,
      themeConfig: {
        primaryColor: '#1f6feb',
        sidebarColor: '#334455',
        headerColor: '#ffffff',
        backgroundColor: '#f8fafc',
        textColor: '#0f172a',
      },
    },
    {
      themeCode: 'nebula-graphite',
      themeName: 'Nebula Graphite',
      builtin: true,
      themeConfig: {
        primaryColor: '#0f766e',
        sidebarColor: '#1c1917',
        headerColor: '#292524',
        backgroundColor: '#f5f5f4',
        textColor: '#1c1917',
      },
    },
  ],
  configItems: [],
};

function apiResult(data: unknown) {
  return { code: '0', message: 'success', data };
}

async function installMockApi(page: Page, options: { failPreferenceSave?: boolean; beforePreferenceRead?: Promise<void> } = {}) {
  let preferences = { ...initialPreferences };
  const putBodies: Preferences[] = [];
  let preferenceReads = 0;

  await page.route('**/api/**', async (route: Route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();

    // The broad Playwright glob also matches Vite modules such as /src/api/auth.ts.
    // Only mock HTTP API paths; leave application modules and assets to Vite.
    if (!path.startsWith('/api/')) {
      await route.continue();
      return;
    }

    if (path === '/api/frontend/init' && method === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(apiResult({
          loginConfig: {
            usernameEnabled: true,
            phoneEnabled: false,
            emailEnabled: false,
            githubEnabled: false,
          },
          frontendConfig: {
            projectName: 'Nebula E2E',
            layoutMode: 'mix',
            defaultThemeCode: 'nebula-light',
            defaultLocale: 'zh-CN',
            localeOptions: ['zh-CN', 'en-US'],
          },
        })),
      });
      return;
    }

    if (path === '/api/auth/login' && method === 'POST') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(apiResult({
          flowStatus: 'SESSION',
          accessToken: 'e2e-access-token',
          refreshToken: 'e2e-refresh-token',
          accessTokenExpiresIn: 3600,
          refreshTokenExpiresIn: 86400,
        })),
      });
      return;
    }

    if (path === '/api/auth/current-user' && method === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(apiResult({
          id: 'e2e-user',
          username: 'admin',
          nickname: 'Nebula Tester',
          roleCodeList: ['ADMIN'],
          permissionCodeList: ['MENU:DASHBOARD:Allow', 'MENU:PROFILE_ROUTE:Allow', 'MENU:SETTINGS_ROUTE:Allow'],
          orgCodeList: ['ROOT'],
          menuList,
        })),
      });
      return;
    }

    if (path === '/api/frontend/preferences' && method === 'GET') {
      preferenceReads += 1;
      await options.beforePreferenceRead;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(apiResult(preferences)) });
      return;
    }

    if (path === '/api/frontend/themes' && method === 'GET') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(apiResult(themes)) });
      return;
    }

    if (path === '/api/frontend/preferences' && method === 'PUT') {
      const submitted = route.request().postDataJSON() as Preferences;
      putBodies.push(submitted);
      if (options.failPreferenceSave) {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ code: 'E2E_SAVE_FAILED', message: 'Preference save failed' }),
        });
        return;
      }
      preferences = { ...submitted };
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(apiResult(preferences)) });
      return;
    }

    if (path === '/api/notify/announcements/current/popup' && method === 'GET') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(apiResult([])) });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(apiResult({ data: [], total: 0 })),
    });
  });

  return {
    getPreferences: () => ({ ...preferences }),
    getPreferenceReads: () => preferenceReads,
    getPutBodies: () => [...putBodies],
  };
}

async function login(page: Page, viewport?: { width: number; height: number }) {
  if (viewport) await page.setViewportSize(viewport);
  await page.goto('/login');
  await page.getByRole('textbox', { name: '用户名' }).fill('admin');
  await page.getByLabel('密码').fill('password123');
  await page.getByRole('button', { name: /登\s*录/ }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByText('Operations Overview')).toBeVisible();
}

async function openPreferences(page: Page) {
  await page.getByRole('button', { name: 'Nebula Tester' }).click();
  await page.getByRole('menuitem', { name: '偏好设置' }).click();
  await expect(page.locator('.ant-drawer-title', { hasText: '偏好设置' })).toBeVisible();
}

async function chooseRadio(page: Page, groupName: RegExp, optionName: RegExp) {
  const group = page.getByRole('radiogroup', { name: groupName });
  // Ant Design visually hides its native radio input; click the visible button label.
  await group.locator('.ant-radio-button-wrapper').filter({ hasText: optionName }).click();
}

test('waits for one preference load before allowing edits or saving', async ({ page }) => {
  const load = Promise.withResolvers<void>();
  const api = await installMockApi(page, { beforePreferenceRead: load.promise });
  try {
    await login(page);
    await openPreferences(page);
    await expect(page.getByRole('button', { name: /保\s*存|Save/i })).toBeDisabled();
  } finally {
    load.resolve();
  }
  await expect(page.getByRole('button', { name: /保\s*存|Save/i })).toBeEnabled();
  await expect(page.locator('.ant-select').filter({ has: page.getByLabel('配色方案', { exact: true }) })).toContainText('Nebula Light');
  expect(api.getPreferenceReads()).toBe(1);
});

test('preference drawer loads built-in themes and saves every field atomically across reload', async ({ page }) => {
  const api = await installMockApi(page);
  await login(page);
  await openPreferences(page);

  await expect(page.getByText('显示模式', { exact: true })).toBeVisible();
  const themeSelect = page.getByLabel('配色方案', { exact: true });
  await themeSelect.focus();
  await themeSelect.press('ArrowDown');
  await themeSelect.press('ArrowDown');
  await themeSelect.press('Enter');

  await chooseRadio(page, /显示模式/, /深色|Dark/);
  await chooseRadio(page, /导航模式/, /顶部导航|Top navigation/i);
  await chooseRadio(page, /侧栏模式/, /双列侧栏|Double sidebar/i);
  await page.getByRole('button', { name: /保\s*存|Save/i }).click();

  await expect(page.getByRole('dialog', { name: '偏好设置' })).toBeHidden();
  await expect.poll(() => api.getPreferences()).toEqual({
    localeTag: 'zh-CN',
    themeCode: 'nebula-graphite',
    navigationLayoutCode: 'top-nav',
    sidebarLayoutCode: 'double-sidebar',
  });
  await expect.poll(() => api.getPutBodies()).toHaveLength(1);
  await expect(page.getByRole('navigation', { name: '主导航' })).not.toBeVisible();
  await expect(page.getByRole('navigation', { name: /顶部导航|主导航/ })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-nebula-theme', 'dark');
  await expect(page.locator('html')).not.toHaveCSS('--nebula-color-text', '#1c1917');

  await page.reload();
  await expect(page.getByText('Operations Overview')).toBeVisible();
  // Preferences load asynchronously during the authenticated app bootstrap.
  await expect(page.getByRole('navigation', { name: '顶部导航' })).toBeVisible();
  await openPreferences(page);
  const restoredTheme = page.locator('.ant-select').filter({ has: page.getByLabel('配色方案', { exact: true }) });
  await expect(restoredTheme).toContainText('Nebula Graphite');
  await expect(page.getByRole('radio', { name: /深色|Dark/ })).toBeChecked();
  await expect(page.getByRole('radio', { name: /顶部导航|Top navigation/i })).toBeChecked();
  await expect(page.getByRole('radio', { name: /双列侧栏|Double sidebar/i })).toBeChecked();
});

test('supports light, dark, system and each navigation layout in the settings drawer', async ({ page }) => {
  const api = await installMockApi(page);
  await login(page);
  await openPreferences(page);

  for (const [label, code] of [
    [/浅色|Light/i, 'light'],
    [/深色|Dark/i, 'dark'],
    [/跟随系统|System/i, 'system'],
  ] as const) {
    await chooseRadio(page, /显示模式|Appearance mode/i, label);
    await expect(page.getByRole('radio', { name: label })).toBeChecked();
    expect(['light', 'dark', 'system']).toContain(code);
  }

  await chooseRadio(page, /导航模式/, /侧边导航|Side navigation/i);
  await page.getByRole('button', { name: /保\s*存|Save/i }).click();
  await expect.poll(() => api.getPreferences().navigationLayoutCode).toBe('side-nav');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('nebula-local-preferences:e2e-user:default'))).toContain('"mode":"system"');
  await expect(page.getByRole('navigation', { name: '主导航' })).toBeVisible();

  await page.reload();
  await expect(page.getByText('Operations Overview')).toBeVisible();
  await openPreferences(page);
  await expect(page.getByRole('radio', { name: /跟随系统|System/i })).toBeChecked();

  await page.getByRole('button', { name: /取\s*消|Cancel/i }).click();
  await openPreferences(page);
  await chooseRadio(page, /导航模式/, /混合导航|Mixed navigation/i);
  await page.getByRole('button', { name: /保\s*存|Save/i }).click();
  await expect.poll(() => api.getPreferences().navigationLayoutCode).toBe('mix-nav');
  await expect(page.getByRole('navigation', { name: /分组导航|Group navigation/i })).toBeVisible();
});

test('double-sidebar layout renders a group rail alongside its child sidebar', async ({ page }) => {
  const api = await installMockApi(page);
  await login(page);
  await openPreferences(page);
  await chooseRadio(page, /导航模式/, /侧边导航|Side navigation/i);
  await chooseRadio(page, /侧栏模式/, /双列侧栏|Double sidebar/i);
  await page.getByRole('button', { name: /保\s*存|Save/i }).click();

  await expect.poll(() => api.getPreferences().sidebarLayoutCode).toBe('double-sidebar');
  await expect(page.getByRole('navigation', { name: /分组导航|Group navigation/i })).toBeVisible();
  await expect(page.getByRole('navigation', { name: '主导航' })).toBeVisible();
  await expect(page.getByRole('link', { name: '仪表盘' })).toBeVisible();
});

test('collapsed sidebar selection overrides a previously expanded local sidebar state', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('nebula-sidebar:e2e-user:default', 'false'));
  const api = await installMockApi(page);
  await login(page);
  await openPreferences(page);
  await chooseRadio(page, /侧栏模式/, /收起侧栏|Collapsed sidebar/i);
  await page.getByRole('button', { name: /保\s*存|Save/i }).click();

  await expect.poll(() => api.getPreferences().sidebarLayoutCode).toBe('collapsed-sidebar');
  await expect(page.locator('.ant-layout-sider')).toHaveAttribute('aria-label', /.+/);
  await expect.poll(() => page.locator('.ant-layout-sider').evaluate((element) => getComputedStyle(element).width)).toBe('64px');
  await page.reload();
  await expect(page.getByText('Operations Overview')).toBeVisible();
  await expect.poll(() => page.locator('.ant-layout-sider').evaluate((element) => getComputedStyle(element).width)).toBe('64px');
});

test('matches sidebar surfaces and menu variant to the appearance mode', async ({ page }) => {
  await installMockApi(page);
  await login(page);
  const sider = page.locator('.ant-layout-sider');
  const menu = sider.locator('.ant-menu-root');
  await expect.poll(() => sider.getAttribute('class')).toContain('ant-layout-sider-light');
  await expect.poll(() => sider.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe('rgb(255, 255, 255)');
  await expect.poll(() => menu.getAttribute('class')).not.toContain('ant-menu-dark');
  await expect.poll(() => menu.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe('rgb(255, 255, 255)');
  await expect.poll(() => sider.evaluate((element) => getComputedStyle(element).borderRightColor)).not.toBe('rgb(240, 240, 240)');
  const brand = page.locator('[data-testid="nebula-sidebar-brand"]');
  await expect.poll(() => brand.evaluate((element) => getComputedStyle(element).borderBottomColor)).not.toBe('rgb(240, 240, 240)');
  await expect.poll(() => brand.getByRole('button').evaluate((element) => getComputedStyle(element).borderColor)).not.toBe('rgb(240, 240, 240)');
  await page.getByRole('menuitem', { name: '工作台分组' }).click();
  await expect(page.getByRole('link', { name: '仪表盘' })).toBeVisible();
  await expect.poll(() => sider.locator('.ant-menu-sub').evaluate((element) => getComputedStyle(element).backgroundColor)).toBe('rgb(255, 255, 255)');
  await expect.poll(() => brand.locator('.ant-typography').evaluate((element) => getComputedStyle(element).color)).toBe('rgb(15, 23, 42)');

  await openPreferences(page);
  await chooseRadio(page, /显示模式/, /深色|Dark/);
  await page.getByRole('button', { name: /保\s*存|Save/i }).click();
  await expect(page.locator('html')).toHaveAttribute('data-nebula-theme', 'dark');
  await expect.poll(() => sider.getAttribute('class')).toContain('ant-layout-sider-dark');
  await expect.poll(() => sider.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe('rgb(51, 68, 85)');
  await expect.poll(() => menu.getAttribute('class')).toContain('ant-menu-dark');
  await expect.poll(() => menu.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe('rgb(51, 68, 85)');
  await expect.poll(() => brand.locator('.ant-typography').evaluate((element) => getComputedStyle(element).color)).toBe('rgb(255, 255, 255)');
});

test('keeps the graphite catalog sidebar readable in light appearance', async ({ page }) => {
  await installMockApi(page);
  await login(page);
  await openPreferences(page);

  const themeSelect = page.getByLabel('配色方案', { exact: true });
  await themeSelect.focus();
  await themeSelect.press('ArrowDown');
  await themeSelect.press('ArrowDown');
  await themeSelect.press('Enter');
  await chooseRadio(page, /显示模式/, /浅色|Light/);
  await page.getByRole('button', { name: /保\s*存|Save/i }).click();

  const sider = page.locator('.ant-layout-sider');
  const menu = sider.locator('.ant-menu-root');
  const brand = page.locator('[data-testid="nebula-sidebar-brand"]');
  await expect(page.locator('html')).toHaveAttribute('data-nebula-theme', 'light');
  await expect.poll(() => sider.getAttribute('class')).toContain('ant-layout-sider-light');
  await expect.poll(() => sider.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe('rgb(255, 255, 255)');
  await expect(menu).not.toHaveClass(/ant-menu-dark/);
  await expect.poll(() => brand.locator('.ant-typography').evaluate((element) => getComputedStyle(element).color)).toBe('rgb(28, 25, 23)');
});

test('failed save keeps the current layout unchanged and leaves the drawer open', async ({ page }) => {
  const api = await installMockApi(page, { failPreferenceSave: true });
  await login(page);
  await openPreferences(page);
  await chooseRadio(page, /导航模式/, /顶部导航|Top navigation/i);
  await page.getByRole('button', { name: /保\s*存|Save/i }).click();

  await expect(page.getByRole('dialog', { name: '偏好设置' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: '主导航' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: /顶部导航|Top navigation/i })).not.toBeVisible();
  expect(api.getPreferences().navigationLayoutCode).toBe('side-nav');
  expect(api.getPutBodies()).toHaveLength(1);
});

test('mobile navigation drawer routes to the selected menu page', async ({ page }) => {
  await installMockApi(page);
  await login(page, { width: 390, height: 844 });

  await page.getByRole('button', { name: '展开侧边栏' }).click();
  const drawer = page.locator('.ant-drawer').filter({ has: page.getByRole('navigation', { name: '主导航' }) });
  await expect(drawer).toBeVisible();
  await drawer.getByRole('link', { name: '辅助页面' }).click();

  await expect(page).toHaveURL(/\/profile-route$/);
  await expect(page.getByText('Operations Overview')).toBeVisible();
  await expect(drawer).not.toBeVisible();
});
