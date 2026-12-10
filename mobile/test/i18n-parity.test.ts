import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { flattenMessageKeys, getBaselineMessage } from '../src/i18n/index.ts';

// web 端基线词表（只 import 叶子文件：Node 的 strip-only TS 不解析 web 的 extensionless 内部引用）
import { common as webCommonZh } from '../../web/src/i18n/locales/zh-CN/common.ts';
import { common as webCommonEn } from '../../web/src/i18n/locales/en-US/common.ts';

/**
 * 词表一致性校验（验收 `mobile-web-common-key-mobile-key`），随 `npm test` 一起跑：
 *
 * <ol>
 *   <li><b>跨端 common 集合一致</b>：移动端 `common` 命名空间的 key 集合必须与 web 完全相同。
 *       理由：`common` 是两端共享的「标准动词与状态」，管理员覆写 `common.actions.delete`
 *       必须两端同时生效；只要有一端多一个或少一个 key，就会出现「只在 web 生效」的静默偏差。</li>
 *   <li><b>调用点 key 均存在</b>：`mobile/src` 里出现的 `t('...')` / `translate('...')` 字面量 key
 *       必须都能在基线里找到，防止改了词表名却漏改调用点（否则界面直接渲染 key）。</li>
 * </ol>
 *
 * <p>脚本入口即本测试（`cd mobile && npm test`）；`scripts/i18n-check.sh` 的说明里也登记了它。</p>
 */

const SRC_DIR = fileURLToPath(new URL('../src/', import.meta.url));

/** 递归收集 `mobile/src` 下的 ts/tsx 源码（跳过测试与声明文件）。 */
function collectSourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(full));
      continue;
    }
    if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) files.push(full);
  }
  return files;
}

/** 词条树的叶子 key 列表（`common.actions.delete` 这种完整点分 key）。 */
function flattenObjectKeys(node: unknown, prefix = ''): string[] {
  if (typeof node === 'string') return [prefix];
  if (!node || typeof node !== 'object') return [];
  return Object.entries(node as Record<string, unknown>).flatMap(([segment, child]) =>
    flattenObjectKeys(child, prefix ? `${prefix}.${segment}` : segment),
  );
}

test('I18nParityTest.testCommonKeySetMatchesWeb', () => {
  const mobileCommonZh = flattenObjectKeys(getCommonBaseline('zh-CN')).sort();
  const mobileCommonEn = flattenObjectKeys(getCommonBaseline('en-US')).sort();
  const webZh = flattenObjectKeys(webCommonZh).sort();
  const webEn = flattenObjectKeys(webCommonEn).sort();

  assert.deepEqual(mobileCommonZh, webZh, 'zh-CN：mobile.common 的 key 集合必须与 web 一致');
  assert.deepEqual(mobileCommonEn, webEn, 'en-US：mobile.common 的 key 集合必须与 web 一致');
  assert.deepEqual(mobileCommonZh, mobileCommonEn, '中英 common 的 key 集合必须一致');
  assert.ok(mobileCommonZh.length > 0);
});

test('I18nParityTest.testMobileBaselineKeysUsedInSourceExist', () => {
  const baselineKeys = new Set(flattenMessageKeys('zh-CN'));
  const files = collectSourceFiles(SRC_DIR);
  assert.ok(files.length > 20, `源码文件数异常：${files.length}`);

  // t('...') / translate('...') 的字面量 key（模板串与变量 key 不参与，由类型系统兜住）
  const callPattern = /\b(?:t|translate)\(\s*'([^']+)'/g;
  const used: Array<{ key: string; file: string }> = [];

  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    for (const match of content.matchAll(callPattern)) {
      const key = match[1]!;
      // 只校验带命名空间前缀的 key（裸 key 是「缺 key 返回 key」的兜底场景）
      if (!/^(common|mobile)\./.test(key)) continue;
      used.push({ key, file: file.slice(SRC_DIR.length) });
    }
  }

  assert.ok(used.length > 0, '没有扫描到任何 t()/translate() 字面量 key，检查校验是否失效');
  const missing = used.filter(({ key }) => !baselineKeys.has(key));
  assert.deepEqual(
    missing,
    [],
    `以下调用点使用了基线里不存在的 key：${missing.map(({ key, file }) => `${file}: ${key}`).join(', ')}`,
  );

  // 反向抽查：确认真正用到了两个命名空间（否则上面的校验可能只覆盖了一半）
  assert.equal(used.some(({ key }) => key.startsWith('common.')), true);
  assert.equal(used.some(({ key }) => key.startsWith('mobile.')), true);
});

test('I18nParityTest.testUsedKeysResolveInBothLocales', () => {
  for (const locale of ['zh-CN', 'en-US'] as const) {
    assert.equal(typeof getBaselineMessage('common.actions.delete', locale), 'string');
    assert.equal(typeof getBaselineMessage('mobile.settings.languageTitle', locale), 'string');
  }
});

/** 取移动端某个语言的 common 词条树（经基线读取，避免与 web 的类型耦合）。 */
function getCommonBaseline(locale: 'zh-CN' | 'en-US'): Record<string, unknown> {
  const keys = flattenMessageKeys(locale).filter((key) => key.startsWith('common.'));
  const tree: Record<string, unknown> = {};
  for (const key of keys) {
    const parts = key.split('.').slice(1);
    let node = tree;
    for (const [index, part] of parts.entries()) {
      if (index === parts.length - 1) {
        node[part] = getBaselineMessage(key, locale);
        break;
      }
      node[part] = (node[part] as Record<string, unknown> | undefined) ?? {};
      node = node[part] as Record<string, unknown>;
    }
  }
  return tree;
}
