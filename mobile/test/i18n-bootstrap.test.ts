import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { CurrentUserResp, FrontendInitResp } from '../../packages/client-sdk/index.ts';
import { runBootstrap } from '../src/bootstrap/bootstrap.ts';
import { resetMobileI18nStartupForTest } from '../src/bootstrap/i18n-bridge.ts';
import { getCurrentLocale, setMobileLocale, t } from '../src/i18n/index.ts';
import {
  replaceI18nOverrides,
  resetI18nOverridesStateForTest,
} from '../src/i18n/overrides.ts';
import { configureI18nStorage, createInMemoryI18nStorage } from '../src/i18n/storage.ts';

/**
 * 启动引导与 i18n 的衔接（验收 `get-api-frontend-init-i18n-version-names` 的「启动与登录后」时机）。
 *
 * <p>启动引导是启动与登录后都会走的那条链路，因此覆写只需挂在这里一次：
 * init 到达 → 用服务端权威语言校正界面语言 → 按 version 决定是否合并覆写。</p>
 */

const USER: CurrentUserResp = {
  id: '1',
  username: 'tester',
  roleCodeList: ['OPERATOR'],
  permissionCodeList: ['MENU:profile:Allow'],
  menuList: [],
};

/** 模拟后端新增的 `i18n` 字段（SDK 类型尚未包含，故此处结构化补齐）。 */
function initWithI18n(overrides: Record<string, unknown>, locale = 'zh-CN'): FrontendInitResp {
  return {
    frontendConfig: { defaultLocale: locale },
    defaultPreference: { localeTag: locale },
    ...overrides,
  } as unknown as FrontendInitResp;
}

function reset(): void {
  configureI18nStorage(createInMemoryI18nStorage());
  resetI18nOverridesStateForTest();
  resetMobileI18nStartupForTest();
  replaceI18nOverrides('zh-CN', {});
  replaceI18nOverrides('en-US', {});
}

test('I18nBootstrapTest.testBootstrapAppliesLocaleAndOverridesFromInit', async () => {
  reset();
  await setMobileLocale('zh-CN');

  const result = await runBootstrap({
    fetchInit: async () =>
      initWithI18n(
        {
          i18n: {
            version: 'v1',
            namespaces: { mobile: { settings: { languageTitle: 'Language (override)' } } },
          },
        },
        'en-US',
      ),
    fetchCurrentUser: async () => USER,
  });

  // 服务端偏好语言 = 界面语言（换设备/换租户后仍回到用户真实偏好）
  assert.equal(getCurrentLocale(), 'en-US');
  assert.equal(result.i18n?.locale, 'en-US');
  assert.equal(result.i18n?.overrides.reason, 'updated');
  assert.equal(t('mobile.settings.languageTitle'), 'Language (override)');
  // 同 ns 的其它词条走英文基线
  assert.equal(t('common.actions.delete'), 'Delete');
});

test('I18nBootstrapTest.testSecondBootstrapWithSameVersionSkipsMerge', async () => {
  reset();
  const init = initWithI18n({
    i18n: {
      version: 'v1',
      namespaces: { common: { actions: { delete: '移除' } } },
    },
  });

  const first = await runBootstrap({ fetchInit: async () => init, fetchCurrentUser: async () => USER });
  assert.equal(first.i18n?.overrides.reason, 'updated');
  assert.equal(t('common.actions.delete'), '移除');

  const second = await runBootstrap({ fetchInit: async () => init, fetchCurrentUser: async () => USER });
  assert.equal(second.i18n?.overrides.applied, false, '版本未变不应重复合并');
  assert.equal(second.i18n?.overrides.reason, 'unchanged');
  assert.equal(t('common.actions.delete'), '移除');
});

test('I18nBootstrapTest.testInitFallbackKeepsCurrentLocaleAndBaseline', async () => {
  reset();
  await setMobileLocale('en-US');

  const result = await runBootstrap({
    fetchInit: async () => {
      throw new Error('init down');
    },
    fetchCurrentUser: async () => USER,
  });

  assert.equal(result.initFromFallback, true);
  // init 失败时不能把用户语言重置成默认值：保持当前语言
  assert.equal(getCurrentLocale(), 'en-US');
  assert.equal(result.i18n, undefined);
  assert.equal(t('mobile.settings.languageTitle'), 'Language');
  await setMobileLocale('zh-CN');
});

test('I18nBootstrapTest.testInjectedI18nHookDoesNotBreakBootstrap', async () => {
  reset();
  let called = 0;

  const result = await runBootstrap({
    fetchInit: async () => initWithI18n({}),
    fetchCurrentUser: async () => USER,
    applyI18n: () => {
      called += 1;
      throw new Error('i18n layer down');
    },
  });

  // 文案层异常不得阻塞进入主界面
  assert.equal(called, 1);
  assert.equal(result.i18n, undefined);
  assert.deepEqual(result.permissionCodes, ['MENU:profile:Allow']);
});
