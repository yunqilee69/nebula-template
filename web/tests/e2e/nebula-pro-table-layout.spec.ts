import { expect, test, type Page, type Route } from '@playwright/test';

function apiResult(data: unknown) {
  return { code: '0', message: 'success', data };
}

const dictionaryTypes = Array.from({ length: 30 }, (_, index) => ({
  id: `dict-type-${index + 1}`,
  code: `TYPE_${String(index + 1).padStart(2, '0')}`,
  name: `类型 ${index + 1}`,
  remark: '用于验证表体滚动区域的长列表数据',
  source: 'TENANT',
  deletable: true,
  resetable: false,
}));

async function installDictionaryApi(page: Page) {
  await page.route((url) => url.pathname.startsWith('/api/'), async (route: Route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();

    let data: unknown = {};
    if (path === '/api/frontend/init' && method === 'GET') {
      data = {
        loginConfig: { usernameEnabled: true, phoneEnabled: false, emailEnabled: false, githubEnabled: false },
        frontendConfig: {
          projectName: 'Nebula E2E',
          layoutMode: 'mix',
          defaultLocale: 'zh-CN',
          localeOptions: ['zh-CN'],
        },
      };
    } else if (path === '/api/auth/login' && method === 'POST') {
      data = {
        flowStatus: 'SESSION',
        accessToken: 'e2e-access-token',
        refreshToken: 'e2e-refresh-token',
        accessTokenExpiresIn: 3600,
      };
    } else if (path === '/api/auth/current-user' && method === 'GET') {
      data = {
        id: 'e2e-user',
        username: 'admin',
        nickname: 'Nebula Tester',
        roleCodeList: ['ADMIN'],
        permissionCodeList: ['MENU:DICT_MANAGEMENT:Allow'],
        orgCodeList: ['ROOT'],
        menuList: [{
          id: 'catalog-system',
          code: 'SYSTEM',
          name: '系统管理',
          type: 'CATALOG',
          path: '/system',
          status: 1,
          sort: 1,
          children: [{
            id: 'dict-management',
            parentId: 'catalog-system',
            code: 'DICT_MANAGEMENT',
            name: '字典管理',
            type: 'MENU',
            path: '/system/config/dict',
            component: 'DictManagementPage',
            status: 1,
            sort: 1,
          }],
        }],
      };
    } else if (path === '/api/frontend/preferences' && method === 'GET') {
      data = {
        localeTag: 'zh-CN',
        themeCode: 'nebula-light',
        navigationLayoutCode: 'side-nav',
        sidebarLayoutCode: 'classic-sidebar',
      };
    } else if (path === '/api/frontend/themes' && method === 'GET') {
      data = { themes: [], configItems: [] };
    } else if (path === '/api/frontend/tenant-brand' && method === 'GET') {
      data = null;
    } else if (path === '/api/notify/announcements/current/popup' && method === 'GET') {
      data = [];
    } else if (path === '/api/dict/types/page' && method === 'POST') {
      data = { data: dictionaryTypes.slice(0, 10), total: dictionaryTypes.length };
    } else {
      data = { data: [], total: 0 };
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(apiResult(data)),
    });
  });
}

async function login(page: Page) {
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.getByRole('textbox', { name: '用户名' }).fill('admin');
  await page.getByLabel('密码').fill('password123');
  await page.getByRole('button', { name: /登\s*录/ }).click();
  await page.waitForURL('**/system/config/dict');
}

function readLayout(page: Page) {
  return page.getByRole('main').evaluate((main) => {
    const element = (selector: string) => {
      const match = main.querySelector<HTMLElement>(selector);
      if (!match) throw new Error(`Missing dictionary table element: ${selector}`);
      return match;
    };
    const body = element('.ant-table-body');
    const header = element('.ant-table-header').getBoundingClientRect();
    const heading = element('.ant-table-header .ant-table-thead').getBoundingClientRect();
    const pagination = element('.ant-table-pagination').getBoundingClientRect();
    return {
      fixed: {
        windowScroll: window.scrollY,
        mainScroll: main.scrollTop,
        searchTop: element('.ant-pro-table-search').getBoundingClientRect().top,
        toolbarTop: element('.ant-pro-table-list-toolbar').getBoundingClientRect().top,
        headerTop: heading.top,
        paginationTop: pagination.top,
      },
      mainOverflow: main.scrollHeight - main.clientHeight,
      headerHeight: header.height,
      headingHeight: heading.height,
      paginationBottom: pagination.bottom,
      bodyScroll: body.scrollTop,
      maxScroll: body.scrollHeight - body.clientHeight,
    };
  });
}

test('scrolls only dictionary rows while search, header and pagination stay fixed', async ({ page }) => {
  await page.setViewportSize({ width: 1598, height: 669 });
  await installDictionaryApi(page);
  await login(page);
  await expect(page.getByText('TYPE_01')).toBeVisible({ timeout: 20_000 });
  const body = page.locator('.ant-table-body');
  await body.hover();
  const initial = await readLayout(page);
  expect(initial.mainOverflow).toBe(0);
  expect(initial.fixed.mainScroll).toBe(0);
  expect(initial.fixed.windowScroll).toBe(0);
  expect(initial.headingHeight).toBeGreaterThan(0);
  expect(initial.headerHeight).toBeGreaterThanOrEqual(initial.headingHeight);
  expect(initial.paginationBottom).toBeLessThanOrEqual(669);
  expect(initial.maxScroll).toBeGreaterThan(0);
  expect(initial.bodyScroll).toBe(0);

  const scrollTop = () => body.evaluate((element) => element.scrollTop);
  await page.mouse.wheel(0, Math.ceil(initial.maxScroll / 2));
  await expect.poll(scrollTop).toBeGreaterThan(0);
  expect((await readLayout(page)).fixed).toEqual(initial.fixed);

  await page.mouse.wheel(0, initial.maxScroll);
  await expect.poll(scrollTop).toBe(initial.maxScroll);
  expect((await readLayout(page)).fixed).toEqual(initial.fixed);

  // Wait for Chromium to dispatch each wheel event and paint its scroll result.
  for (const target of [body, page.locator('.ant-pro-table-search')]) {
    await target.hover();
    await target.evaluate((element) => {
      element.addEventListener('wheel', () => {
        requestAnimationFrame(() => requestAnimationFrame(() => element.setAttribute('data-wheel-handled', '')));
      }, { once: true });
    });
    await page.mouse.wheel(0, 700);
    await expect(target).toHaveAttribute('data-wheel-handled', '');
    const afterBoundaryScroll = await readLayout(page);
    expect(afterBoundaryScroll.fixed).toEqual(initial.fixed);
    expect(afterBoundaryScroll.bodyScroll).toBe(initial.maxScroll);
  }
});
