import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import {
  collectMobileSources,
  extractTranslateKeys,
  findChineseLiterals,
  findChineseLiteralsInDir,
} from './i18n-source-scan.ts';
import { readFileSync } from 'node:fs';

/**
 * 验收 `mobile-src-t-0`：迁移后 `mobile/src` 中<b>不再有不经 t() 的中文界面字面量</b>。
 *
 * <p>断言口径（用脚本而不是人眼，避免「下次又写死一条」）：</p>
 * <ul>
 *   <li>扫描 `mobile/src` 下全部 .ts / .tsx 的字符串字面量、模板串与 JSX 文本节点；</li>
 *   <li>排除：注释（本项目注释是中文为主）、日志调用行（`console.*` / `logger.*` / `warn(…)`）、
 *       词表本体 `src/i18n/locales` 目录（中文是数据而不是写死文案）；</li>
 *   <li>推送渠道名已迁到 `mobile.notify.channels.*`，因此不在放行清单里也能过。</li>
 * </ul>
 *
 * <p>失败信息里会打印 `文件:行号 → 命中内容`，可直接照着改。</p>
 */

const SRC_DIR = fileURLToPath(new URL('../src/', import.meta.url));

test('I18nHardcodedLiteralsTest.testNoChineseUiLiteralsOutsideLexicon', () => {
  const hits = findChineseLiteralsInDir(SRC_DIR);
  const report = hits.map((hit) => `${hit.file}:${hit.line} [${hit.kind}] ${hit.text}`).join('\n');
  assert.deepEqual(hits, [], `mobile/src 仍有未经 t() 的中文界面字面量：\n${report}`);
});

test('I18nHardcodedLiteralsTest.testScannerCatchesAllThreePositions', () => {
  // 扫不到东西不等于合规：这里自测「字符串 / 模板串 / JSX 文本」三类都能被检出
  const sample = [
    "import { View, Text } from 'react-native';",
    "// 这一行是注释：写死中文也不该报",
    "const a = '写死的中文';",
    'const b = `模板里的${a}中文`;',
    'function C() {',
    '  return <Text>界面里的中文</Text>;',
    '}',
    "console.warn('日志里的中文不算界面文案');",
  ].join('\n');

  const hits = findChineseLiterals(sample, 'sample.tsx');
  const kinds = hits.map((hit) => hit.kind).sort();
  assert.deepEqual(kinds, ['jsx-text', 'string', 'template']);
  assert.equal(
    hits.every((hit) => !hit.text.includes('注释') && !hit.text.includes('日志')),
    true,
    '注释与日志必须被排除',
  );
});

test('I18nHardcodedLiteralsTest.testEveryScreenAndServiceUsesTranslate', () => {
  // 迁移的可见证据：页面与 auth/profile/request/notify 服务都必须真的在调 t()/translate()
  const sources = new Map<string, string>();
  for (const file of collectMobileSources(SRC_DIR)) {
    sources.set(`src/${file.slice(SRC_DIR.length)}`, readFileSync(file, 'utf8'));
  }

  /** 页面：key 必须是字面量（可被词表校验抓到，防止写错 key 渲染成裸 key）。 */
  const screensWithLiteralKeys = [
    'src/screens/LoginScreen.tsx',
    'src/screens/RegisterScreen.tsx',
    'src/screens/ProfileScreen.tsx',
    'src/screens/PersonAccountScreen.tsx',
    'src/screens/AccountSecurityScreen.tsx',
    'src/screens/BindingScreen.tsx',
    'src/screens/TenantSwitchScreen.tsx',
    'src/screens/TabRoutesScreen.tsx',
  ];
  for (const file of screensWithLiteralKeys) {
    const keys = extractTranslateKeys(sources.get(file) ?? '');
    assert.ok(keys.length > 0, `${file} 没有通过 t()/translate() 取任何文案`);
  }

  /**
   * 服务层：除了字面量 key，也允许「key 常量」（如 envelope 的 DEFAULT_BUSINESS_ERROR_KEY），
   * 因此这里只要求存在 t()/translate() 调用点。
   */
  const servicesWithTranslate = [
    'src/auth/login-service.ts',
    'src/auth/profile-service.ts',
    'src/request/client.ts',
    'src/request/transport.ts',
    'src/request/envelope.ts',
    'src/notify/push-channel-ids.ts',
    'src/storage/upload-policy.ts',
    'src/storage/upload-service.ts',
  ];
  for (const file of servicesWithTranslate) {
    const source = sources.get(file) ?? '';
    assert.match(source, /(?:^|[^\w.])t\(|translate\(/m, `${file} 没有通过 t()/translate() 取兜底文案`);
  }
});
