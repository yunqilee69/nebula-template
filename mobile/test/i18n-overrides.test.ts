import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCachedI18nOverrides,
  normalizeInitI18nOverrides,
  readCachedI18nOverrides,
  replaceI18nOverrides,
  resetI18nOverridesStateForTest,
  syncI18nOverridesFromInit,
  writeCachedI18nOverrides,
} from '../src/i18n/overrides.ts';
import { getBaselineMessage, setMobileLocale, t } from '../src/i18n/index.ts';
import { createInMemoryI18nStorage, I18N_OVERRIDES_STORAGE_KEY } from '../src/i18n/storage.ts';

/**
 * 覆写消费（验收 `get-api-frontend-init-i18n-version-names`）：
 *
 * <ul>
 *   <li>只从 `GET /api/frontend/init` 的 `i18n` 字段读覆写，不发任何 i18n 请求；</li>
 *   <li>只合并 `common` 与 `mobile` 两个 namespace；</li>
 *   <li>本地缓存版本与服务端一致时跳过合并，变化时才合并并回写缓存；</li>
 *   <li>旧后端没有 `i18n` 字段时优雅降级为纯基线。</li>
 * </ul>
 */

interface AddedCall {
  lng: string;
  ns: string;
  resources: object;
  deep?: boolean;
  overwrite?: boolean;
}

/** 假目标：数合并调用次数，验证「版本没变就不合并」。 */
function createRecordingTarget() {
  const added: AddedCall[] = [];
  const removed: Array<{ lng: string; ns: string }> = [];
  return {
    added,
    removed,
    target: {
      addResourceBundle(
        lng: string,
        ns: string,
        resources: object,
        deep?: boolean,
        overwrite?: boolean,
      ) {
        added.push({ lng, ns, resources, ...(deep === undefined ? {} : { deep }), ...(overwrite === undefined ? {} : { overwrite }) });
        return undefined;
      },
      removeResourceBundle(lng: string, ns: string) {
        removed.push({ lng, ns });
        return undefined;
      },
    },
  };
}

/** 每个用例都从干净状态开始：基线资源复位 + 版本记忆清空 + 全新存储。 */
async function resetAll() {
  await setMobileLocale('zh-CN');
  replaceI18nOverrides('zh-CN', {});
  replaceI18nOverrides('en-US', {});
  resetI18nOverridesStateForTest();
  return createInMemoryI18nStorage();
}

test('I18nOverridesTest.testOldBackendWithoutI18nFieldKeepsBaseline', async () => {
  const storage = await resetAll();
  const recording = createRecordingTarget();

  const result = syncI18nOverridesFromInit(
    { frontendConfig: { defaultLocale: 'zh-CN' } },
    { storage, target: recording.target },
  );

  assert.deepEqual(result, { applied: false, reason: 'absent', version: null });
  assert.equal(recording.added.length, 0, '旧后端不应触发任何合并');
  assert.equal(t('common.actions.delete'), '删除');
});

test('I18nOverridesTest.testMalformedPayloadIsIgnored', async () => {
  const storage = await resetAll();
  const recording = createRecordingTarget();

  // namespaces 是数组、i18n 是字符串：都视为「没有覆写」，不能抛错
  assert.equal(normalizeInitI18nOverrides({ i18n: { version: 'v1', namespaces: [] } }), null);
  assert.equal(normalizeInitI18nOverrides({ i18n: 'oops' }), null);
  assert.equal(normalizeInitI18nOverrides(null), null);

  const result = syncI18nOverridesFromInit(
    { i18n: { version: 'v1', namespaces: [] } },
    { storage, target: recording.target },
  );
  assert.equal(result.reason, 'absent');
  assert.equal(recording.added.length, 0);
});

test('I18nOverridesTest.testOnlyCommonAndMobileNamespacesAreMerged', async () => {
  const storage = await resetAll();
  const recording = createRecordingTarget();
  const init = {
    i18n: {
      version: '2026-12-10T00:00:00Z',
      namespaces: {
        common: { actions: { delete: '移除' } },
        mobile: { settings: { languageTitle: '界面语种' } },
        // 移动端没有这些 ns 的基线：必须丢弃
        layout: { sidebar: { collapse: '收起' } },
        auth: { title: '认证' },
      },
    },
  };

  const result = syncI18nOverridesFromInit(init, { storage, target: recording.target });

  assert.equal(result.applied, true);
  assert.equal(result.reason, 'updated');
  const mergedNamespaces = new Set(recording.added.map((call) => call.ns));
  assert.deepEqual([...mergedNamespaces].sort(), ['common', 'mobile']);
  assert.equal(recording.added.some((call) => call.ns === 'layout'), false);
  // 覆写合并必须「深合并（deep=true）+ 覆盖（overwrite=true）」：只替换同名叶子、不丢其它词条。
  // （同一次快照里每个 ns 还会先有一次基线还原调用，那一次的 overwrite 是 false）
  const overrideCalls = recording.added.filter((call) => call.overwrite === true);
  assert.deepEqual([...new Set(overrideCalls.map((call) => call.ns))].sort(), ['common', 'mobile']);
  assert.equal(overrideCalls.every((call) => call.deep === true), true);
});

test('I18nOverridesTest.testMergedOverrideIsVisibleThroughT', async () => {
  const storage = await resetAll();
  syncI18nOverridesFromInit(
    {
      i18n: {
        version: 'v1',
        namespaces: { common: { actions: { delete: '移除' } }, mobile: { settings: { languageTitle: '界面语种' } } },
      },
    },
    { storage },
  );

  assert.equal(t('common.actions.delete'), '移除');
  assert.equal(t('mobile.settings.languageTitle'), '界面语种');
  // 同 ns 其它词条不受影响（深合并）
  assert.equal(t('common.actions.save'), '保存');
  // 基线本身不被覆写污染（「基线原文」与「恢复基线」都靠它）
  assert.equal(getBaselineMessage('common.actions.delete', 'zh-CN'), '删除');
});

test('I18nOverridesTest.testUnchangedVersionSkipsSecondMerge', async () => {
  const storage = await resetAll();

  // 第一次：真实实例，覆写生效
  const first = syncI18nOverridesFromInit(
    { i18n: { version: 'v1', namespaces: { common: { actions: { delete: '移除' } } } } },
    { storage },
  );
  assert.equal(first.reason, 'updated');
  assert.equal(t('common.actions.delete'), '移除');

  // 第二次同版本：用「记账」目标来证明一次合并都没发生（不碰真实资源）
  const recording = createRecordingTarget();
  const second = syncI18nOverridesFromInit(
    { i18n: { version: 'v1', namespaces: { common: { actions: { delete: '不该生效' } } } } },
    { storage, target: recording.target },
  );

  assert.deepEqual(second, { applied: false, reason: 'unchanged', version: 'v1' });
  assert.equal(recording.added.length, 0, '版本未变时不得再次 addResourceBundle');
  assert.equal(recording.removed.length, 0, '版本未变时不得还原基线');
  assert.equal(t('common.actions.delete'), '移除', '运行期文案保持上一次合并结果');
});

test('I18nOverridesTest.testVersionChangeMergesAndDropsDeletedOverrides', async () => {
  const storage = await resetAll();

  syncI18nOverridesFromInit(
    { i18n: { version: 'v1', namespaces: { common: { actions: { delete: '移除' } } } } },
    { storage },
  );
  assert.equal(t('common.actions.delete'), '移除');

  // v2 里这条覆写被删了：快照是全量的，必须回到基线而不是继续用 v1 的值
  const result = syncI18nOverridesFromInit(
    { i18n: { version: 'v2', namespaces: {} } },
    { storage },
  );

  assert.equal(result.applied, true);
  assert.equal(result.version, 'v2');
  assert.equal(t('common.actions.delete'), '删除');
  assert.equal(readCachedI18nOverrides('zh-CN', { storage })?.version, 'v2');
});

test('I18nOverridesTest.testNullVersionMeansNoOverrides', async () => {
  const storage = await resetAll();
  const snapshot = normalizeInitI18nOverrides({ i18n: { version: null, namespaces: {} } });
  assert.deepEqual(snapshot, { version: '', locale: 'zh-CN', namespaces: {} });

  const result = syncI18nOverridesFromInit({ i18n: { version: null, namespaces: {} } }, { storage });
  assert.equal(result.applied, true);
  assert.equal(result.version, '');
  assert.equal(t('common.actions.delete'), '删除');
});

test('I18nOverridesTest.testCachedSnapshotAppliedAtStartupWithoutRequest', async () => {
  const storage = await resetAll();
  writeCachedI18nOverrides(
    {
      version: 'v9',
      locale: 'zh-CN',
      namespaces: { mobile: { settings: { languageTitle: '启动缓存' } } },
    },
    { storage },
  );

  const applied = applyCachedI18nOverrides('zh-CN', { storage });
  assert.equal(applied, true);
  assert.equal(t('mobile.settings.languageTitle'), '启动缓存');
});

test('I18nOverridesTest.testVersionMatchUsesCacheInsteadOfServerPayload', async () => {
  const storage = await resetAll();
  // 缓存里有 v3 的旧快照，但本进程还没套用过
  writeCachedI18nOverrides(
    { version: 'v3', locale: 'zh-CN', namespaces: { mobile: { settings: { languageTitle: '缓存优先' } } } },
    { storage },
  );

  const result = syncI18nOverridesFromInit(
    { i18n: { version: 'v3', namespaces: { mobile: { settings: { languageTitle: '服务端' } } } } },
    { storage },
  );

  assert.equal(result.reason, 'cache');
  assert.equal(result.applied, false, '版本一致不算「有新覆写」');
  assert.equal(t('mobile.settings.languageTitle'), '缓存优先');
});

test('I18nOverridesTest.testCacheIsScopedToLocale', async () => {
  const storage = await resetAll();
  syncI18nOverridesFromInit(
    { i18n: { version: 'v1', namespaces: { mobile: { settings: { languageTitle: '中文覆写' } } } } },
    { storage, locale: 'zh-CN' },
  );

  // 缓存属于 zh-CN：按 en-US 读不到，也不会被误用
  assert.equal(readCachedI18nOverrides('en-US', { storage }), null);
  assert.equal(readCachedI18nOverrides('zh-CN', { storage })?.version, 'v1');
  const raw = storage.getItem(I18N_OVERRIDES_STORAGE_KEY);
  assert.ok(raw && raw.includes('中文覆写'));
});

test('I18nOverridesTest.testCorruptedCacheIsIgnored', async () => {
  const storage = await resetAll();
  storage.setItem(I18N_OVERRIDES_STORAGE_KEY, '{not json');

  assert.equal(readCachedI18nOverrides('zh-CN', { storage }), null);
  assert.equal(applyCachedI18nOverrides('zh-CN', { storage }), false);
  assert.equal(t('common.actions.delete'), '删除');
});
