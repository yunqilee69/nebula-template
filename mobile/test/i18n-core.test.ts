import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MOBILE_I18N_NAMESPACES,
  flattenMessageKeys,
  getBaselineMessage,
  getCurrentLocale,
  getLocaleRevision,
  setMobileLocale,
  subscribeI18n,
  t,
  toI18nKey,
  translate,
} from '../src/i18n/index.ts';

/**
 * i18n 底座语义：namespace 路由、`{{var}}` 插值、缺 key 返回 key、点分 keySeparator、
 * 切语言与订阅通知（验收 `mobile-i18n-i18next-keyseparator-var-key`）。
 *
 * <p>这些是「一套代码三端（iOS/Android/鸿蒙）共用」的语义保证：页面只写点分 key，
 * 路由与兜底行为集中在这里，任何一条退化都会静默污染全部页面文案。</p>
 */

test('I18nCoreTest.testOnlyCommonAndMobileNamespaces', () => {
  assert.deepEqual([...MOBILE_I18N_NAMESPACES], ['common', 'mobile']);
});

test('I18nCoreTest.testNamespaceRoutingByFirstSegment', () => {
  assert.equal(toI18nKey('common.actions.delete'), 'common:actions.delete');
  assert.equal(toI18nKey('mobile.settings.languageTitle'), 'mobile:settings.languageTitle');
  // 未知首段：按 common 路由，完整 key 仍作为路径（漏配时可 grep 到原 key）
  assert.equal(toI18nKey('unknownGroup.title'), 'common:unknownGroup.title');
  // 没有分隔符：原样交给 i18next（命中 defaultNS）
  assert.equal(toI18nKey('bareKey'), 'bareKey');
});

test('I18nCoreTest.testTranslateRoutesBothNamespaces', async () => {
  await setMobileLocale('zh-CN');
  assert.equal(t('common.actions.delete'), '删除');
  assert.equal(t('mobile.settings.languageTitle'), '界面语言');

  await setMobileLocale('en-US');
  assert.equal(t('common.actions.delete'), 'Delete');
  assert.equal(t('mobile.settings.languageTitle'), 'Language');

  await setMobileLocale('zh-CN');
});

test('I18nCoreTest.testDotSeparatorResolvesNestedPath', async () => {
  await setMobileLocale('zh-CN');
  // keySeparator='.'：两层与三层路径都要命中嵌套对象，而不是当成字面 key
  assert.equal(t('common.empty.noData'), '暂无数据');
  assert.equal(t('mobile.profile.logoutConfirmContent'), '退出后需要重新登录，确定退出吗？');
  // 字面 key 里没有点，不会被误拆
  assert.equal(t('common.notProvided'), '未填写');
});

test('I18nCoreTest.testInterpolationWithVariables', async () => {
  await setMobileLocale('zh-CN');
  assert.equal(t('common.pagination.total', { total: 12 }), '共 12 条');
  assert.equal(t('mobile.settings.languageSwitched', { language: '中文' }), '已切换为 中文');

  await setMobileLocale('en-US');
  assert.equal(t('common.pagination.total', { total: 3 }), '3 total');
  assert.equal(
    t('mobile.settings.languageSwitchFailed', { reason: 'timeout' }),
    'Failed to switch language: timeout',
  );

  await setMobileLocale('zh-CN');
});

test('I18nCoreTest.testMissingKeyReturnsKeyItself', () => {
  // 漏配信号：返回调用点传入的完整 key，而不是被拆掉 ns 的路径
  assert.equal(t('mobile.settings.notExists'), 'mobile.settings.notExists');
  assert.equal(t('common.actions.notExists'), 'common.actions.notExists');
  assert.equal(translate('noNamespaceKey'), 'noNamespaceKey');
  // 未知 ns 也返回原 key（不抛错、不返回 undefined）
  assert.equal(t('layout.sidebar.collapse'), 'layout.sidebar.collapse');
});

test('I18nCoreTest.testLanguageSwitchNotifiesAndIsIdempotent', async () => {
  await setMobileLocale('zh-CN');
  const seen: string[] = [];
  const unsubscribe = subscribeI18n(() => {
    seen.push(getCurrentLocale());
  });

  const revisionBefore = getLocaleRevision();
  await setMobileLocale('en-US');
  assert.equal(getCurrentLocale(), 'en-US');
  assert.ok(getLocaleRevision() > revisionBefore, '切语言必须让文案版本号前进');
  assert.deepEqual(seen, ['en-US']);

  // 同一语言重复设置：不通知、不重渲染
  const revisionAfter = getLocaleRevision();
  await setMobileLocale('en-US');
  assert.equal(getLocaleRevision(), revisionAfter);
  assert.deepEqual(seen, ['en-US']);

  unsubscribe();
  await setMobileLocale('zh-CN');
});

test('I18nCoreTest.testUnsupportedLocaleFallsBackToDefault', async () => {
  // 平台可能放开 ja-JP，但移动端没有词表：回退默认语言，而不是渲染一堆 key
  assert.equal(await setMobileLocale('ja-JP'), 'zh-CN');
  assert.equal(getCurrentLocale(), 'zh-CN');
  // 常见变体写法归一化到词表语言
  assert.equal(await setMobileLocale('en'), 'en-US');
  await setMobileLocale('zh-CN');
});

test('I18nCoreTest.testBaselineKeysIdenticalAcrossLocales', () => {
  const zhKeys = flattenMessageKeys('zh-CN').sort();
  const enKeys = flattenMessageKeys('en-US').sort();
  assert.equal(zhKeys.length > 0, true, '基线不能是空词表');
  assert.deepEqual(zhKeys, enKeys, '中英词表 key 集合必须一一对应');
});

test('I18nCoreTest.testBaselineMessageReadsLocalBaseline', () => {
  assert.equal(getBaselineMessage('common.actions.delete', 'zh-CN'), '删除');
  assert.equal(getBaselineMessage('common.actions.delete', 'en-US'), 'Delete');
  assert.equal(getBaselineMessage('mobile.settings.languageTitle', 'en-US'), 'Language');
  assert.equal(getBaselineMessage('mobile.notExists', 'zh-CN'), undefined);
  assert.equal(getBaselineMessage('unknownNs.whatever', 'zh-CN'), undefined);
});
