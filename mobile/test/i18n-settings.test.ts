import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { FrontendInitResp } from '../../packages/client-sdk/index.ts';
import { getCurrentLocale, setMobileLocale, t } from '../src/i18n/index.ts';
import {
  readCachedLocale,
  resetLocaleStateForTest,
  restoreCachedLocale,
} from '../src/i18n/language.ts';
import {
  replaceI18nOverrides,
  resetI18nOverridesStateForTest,
  writeCachedI18nOverrides,
} from '../src/i18n/overrides.ts';
import {
  configureI18nStorage,
  createInMemoryI18nStorage,
} from '../src/i18n/storage.ts';
import type { RequestConfig } from '../src/request/types.ts';
import {
  FRONTEND_LOCALE_PREFERENCE_ENDPOINT,
  LocaleSwitchError,
  buildLocaleOptions,
  buildLocaleSwitchedMessage,
  isLocaleAvailable,
  resolveLocaleOptions,
  switchLocale,
} from '../src/settings/locale-settings.ts';

/**
 * 语言切换入口（验收 `frontend-locale-options-put-api-frontend`）：
 *
 * <ul>
 *   <li>选项只来自平台下发的 `frontend.locale-options`（移动端不自己造清单）；</li>
 *   <li>切换时先 `PUT /api/frontend/preferences/locale`，成功后才 changeLanguage；</li>
 *   <li>切换后重新应用缓存覆写，并把语言写进本地缓存（重启 App 仍是该语言）；</li>
 *   <li>接口失败或语言不在清单内：不改语言、不改状态。</li>
 * </ul>
 */

function initWithLocales(localeOptions: string[] | undefined, preferred = 'zh-CN'): FrontendInitResp {
  return {
    frontendConfig: localeOptions === undefined ? {} : { localeOptions, defaultLocale: 'zh-CN' },
    defaultPreference: { localeTag: preferred },
  };
}

/** 记录请求的假请求函数。 */
function createFakeRequest(failWith?: Error) {
  const calls: RequestConfig[] = [];
  return {
    calls,
    request: async <T>(config: RequestConfig): Promise<T> => {
      calls.push(config);
      if (failWith) throw failWith;
      return { localeTag: (config.data as { localeTag: string }).localeTag } as unknown as T;
    },
  };
}

function reset(): void {
  configureI18nStorage(createInMemoryI18nStorage());
  resetI18nOverridesStateForTest();
  replaceI18nOverrides('zh-CN', {});
  replaceI18nOverrides('en-US', {});
}

test('I18nSettingsTest.testLocaleOptionsComeFromPlatformConfig', () => {
  assert.deepEqual(resolveLocaleOptions(initWithLocales(['zh-CN', 'en-US']), 'zh-CN'), ['zh-CN', 'en-US']);
  // 平台放开了但移动端没有词表：过滤掉，避免切过去看到一堆 key
  assert.deepEqual(resolveLocaleOptions(initWithLocales(['ja-JP', 'zh-CN', 'en-US']), 'zh-CN'), ['zh-CN', 'en-US']);
  // 常见变体写法归一化
  assert.deepEqual(resolveLocaleOptions(initWithLocales(['zh', 'en_US']), 'zh-CN'), ['zh-CN', 'en-US']);
});

test('I18nSettingsTest.testLocaleOptionsFallbackWhenPlatformSendsNothing', () => {
  // 旧后端不下发 locale-options：至少保留「当前语言」可选，入口不会变成空白
  assert.deepEqual(resolveLocaleOptions(initWithLocales(undefined), 'en-US'), ['zh-CN', 'en-US']);
  assert.deepEqual(resolveLocaleOptions(null, 'zh-CN'), ['zh-CN']);
});

test('I18nSettingsTest.testBuildLocaleOptionsLabelsAndSelection', async () => {
  reset();
  await setMobileLocale('zh-CN');

  const options = buildLocaleOptions(initWithLocales(['zh-CN', 'en-US']), 'zh-CN');
  assert.deepEqual(options, [
    { value: 'zh-CN', label: '中文', selected: true },
    { value: 'en-US', label: 'English', selected: false },
  ]);

  // 标签本身也要跟界面语言走（英文界面下中文选项仍显示「中文」）
  await setMobileLocale('en-US');
  const english = buildLocaleOptions(initWithLocales(['zh-CN', 'en-US']), 'en-US');
  assert.equal(english.find((option) => option.value === 'en-US')?.selected, true);
  await setMobileLocale('zh-CN');
});

test('I18nSettingsTest.testIsLocaleAvailableRejectsUnsupported', () => {
  const init = initWithLocales(['zh-CN']);
  assert.equal(isLocaleAvailable('zh-CN', init), true);
  assert.equal(isLocaleAvailable('en-US', init), false);
  assert.equal(isLocaleAvailable('ja-JP', init), false);
});

test('I18nSettingsTest.testSwitchLocaleCallsPreferenceApiThenChangesLanguage', async () => {
  reset();
  await setMobileLocale('zh-CN');

  // 目标语言的覆写快照已在缓存里：切语言后必须重新套用
  writeCachedI18nOverrides({
    version: 'v2',
    locale: 'en-US',
    namespaces: { mobile: { settings: { languageTitle: 'Language from override' } } },
  });

  const fake = createFakeRequest();
  const effective = await switchLocale('en-US', {
    request: fake.request,
    init: initWithLocales(['zh-CN', 'en-US']),
  });

  assert.equal(effective, 'en-US');
  assert.equal(fake.calls.length, 1);
  assert.equal(fake.calls[0]!.method, 'PUT');
  assert.equal(fake.calls[0]!.url, FRONTEND_LOCALE_PREFERENCE_ENDPOINT);
  assert.deepEqual(fake.calls[0]!.data, { localeTag: 'en-US' });

  assert.equal(getCurrentLocale(), 'en-US');
  assert.equal(t('mobile.settings.languageTitle'), 'Language from override');
  // 重启 App 的首屏兜底：本地缓存也记住了这次选择
  assert.equal(readCachedLocale(), 'en-US');
});

test('I18nSettingsTest.testSwitchLocaleRejectsLocaleNotOfferedByPlatform', async () => {
  reset();
  await setMobileLocale('zh-CN');
  const fake = createFakeRequest();

  await assert.rejects(
    () => switchLocale('en-US', { request: fake.request, init: initWithLocales(['zh-CN']) }),
    (error: unknown) => {
      assert.equal(error instanceof LocaleSwitchError, true);
      assert.equal((error as LocaleSwitchError).code, 'unsupported');
      return true;
    },
  );

  assert.equal(fake.calls.length, 0, '不在清单内的语言不发请求');
  assert.equal(getCurrentLocale(), 'zh-CN');
});

test('I18nSettingsTest.testSwitchLocaleFailureKeepsLanguage', async () => {
  reset();
  await setMobileLocale('zh-CN');
  const fake = createFakeRequest(new Error('network down'));

  await assert.rejects(
    () => switchLocale('en-US', { request: fake.request }),
    (error: unknown) => {
      assert.equal(error instanceof LocaleSwitchError, true);
      assert.equal((error as LocaleSwitchError).code, 'request-failed');
      assert.match((error as Error).message, /network down/);
      return true;
    },
  );

  // 服务端没存成功就不切语言，避免「界面变了但偏好没存」
  assert.equal(getCurrentLocale(), 'zh-CN');
  assert.equal(readCachedLocale(), 'zh-CN');
});

test('I18nSettingsTest.testLanguageSurvivesRestartViaCacheAndInitPreference', async () => {
  reset();
  await setMobileLocale('zh-CN');
  const fake = createFakeRequest();
  await switchLocale('en-US', { request: fake.request, init: initWithLocales(['zh-CN', 'en-US']) });

  // 模拟重启：进程内语言状态回到默认（不清缓存），靠本地缓存恢复
  resetLocaleStateForTest('zh-CN');
  assert.equal(readCachedLocale(), 'en-US');
  assert.equal(restoreCachedLocale(), 'en-US');
  assert.equal(getCurrentLocale(), 'en-US');

  // init 也会带回服务端持久化的偏好（换设备场景）
  const { resolveEffectiveLocale } = await import('../src/i18n/index.ts');
  assert.equal(resolveEffectiveLocale(initWithLocales(['zh-CN', 'en-US'], 'en-US')), 'en-US');
  await setMobileLocale('zh-CN');
});

test('I18nSettingsTest.testSwitchedMessageUsesNewLanguage', async () => {
  reset();
  await setMobileLocale('zh-CN');
  assert.equal(buildLocaleSwitchedMessage('en-US'), '已切换为 English');

  await setMobileLocale('en-US');
  assert.equal(buildLocaleSwitchedMessage('zh-CN'), 'Language switched to 中文');
  await setMobileLocale('zh-CN');
});
