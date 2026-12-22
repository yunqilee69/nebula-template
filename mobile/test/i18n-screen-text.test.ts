import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import {
  flattenMessageKeys,
  getBaselineMessage,
  setMobileLocale,
  t,
} from '../src/i18n/index.ts';
import type { MobileLocale } from '../src/i18n/types.ts';
import { extractTranslateKeys, placeholderNames } from './i18n-source-scan.ts';

/**
 * 验收 `criterion`（"文本变长/变短后不溢出，中英文各看一遍关键页面"）+ 文案渲染覆盖。
 *
 * <p>移动端页面依赖 React Native 运行时，无法在 `node --test` 里真实布局，
 * 因此这里用两条<b>可执行</b>的替代检查，把「翻成英文之后界面会不会坏」变成回归测试：</p>
 *
 * <ol>
 *   <li><b>词条本身</b>：页面用到的每个 key 在中英两种语言下都存在、非空、插值占位符一致，
 *       英文词条里不残留中文（漏翻会被这条抓住）。</li>
 *   <li><b>布局约束（静态审计）</b>：8 个页面的文本样式不得声明固定 `width`/`height`，
 *       文本容器必须能收缩（`flexShrink`）或能换行（`flexWrap`），
 *       且不出现 `numberOfLines={1}` 这种「一长就截断」的写法。</li>
 * </ol>
 *
 * <p>两端的真实渲染仍需人工过一遍（中/英各一次关键页面），这条测试保证代码侧的
 * 硬约束不会退化：文案加长只会换行，不会把按钮/输入框挤出屏幕。</p>
 */

const SRC_DIR = fileURLToPath(new URL('../src/', import.meta.url));

/** 本次迁移覆盖的 8 个页面（验收 `mobile-src-8-login-register-profile-pers`）。 */
const MIGRATED_SCREENS = [
  'screens/LoginScreen.tsx',
  'screens/RegisterScreen.tsx',
  'screens/ProfileScreen.tsx',
  'screens/PersonAccountScreen.tsx',
  'screens/AccountSecurityScreen.tsx',
  'screens/BindingScreen.tsx',
  'screens/TenantSwitchScreen.tsx',
  'screens/AccountOnlyScreen.tsx',
  'screens/TabRoutesScreen.tsx',
  'components/NePageList.tsx',
  'components/NeScanInput.tsx',
] as const;

const LOCALES: readonly MobileLocale[] = ['zh-CN', 'en-US'];

/** 按 key 取当前语言的文案（不切全局语言，避免影响并行测试）。 */
function message(key: string, locale: MobileLocale): string | undefined {
  return getBaselineMessage(key, locale);
}

/** 把 `{{name}}` 换成一个「偏长」的样例值，模拟真实数据把文案撑长的情况。 */
function fillPlaceholders(text: string): string {
  return text.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => `${name}-sample-value`);
}

test('I18nScreenTextTest.testEveryScreenKeyResolvesInBothLocales', () => {
  for (const screen of MIGRATED_SCREENS) {
    const source = readFileSync(join(SRC_DIR, screen), 'utf8');
    const keys = [...new Set(extractTranslateKeys(source))];
    assert.ok(keys.length > 0, `${screen} 没有任何 t()/translate() 字面量 key`);

    for (const key of keys) {
      // 只有带命名空间前缀的 key 能自解析（裸 key 属于「缺 key 返回 key」的兜底场景）
      if (!/^(common|mobile)\./.test(key)) continue;
      for (const locale of LOCALES) {
        const text = message(key, locale);
        assert.equal(typeof text, 'string', `${screen}: ${key} 在 ${locale} 缺失`);
        assert.ok((text ?? '').length > 0, `${screen}: ${key} 在 ${locale} 是空串`);
        assert.notEqual(text, key, `${screen}: ${key} 在 ${locale} 渲染成了裸 key`);
      }
    }
  }
});

test('I18nScreenTextTest.testNoChineseLeftInEnglishLexicon', () => {
  // 漏翻最典型的症状：英文词条里还留着中文。语言名（中文/English）是唯一例外。
  const allowed = new Set(['common.languageZh']);
  for (const key of flattenMessageKeys('en-US')) {
    if (allowed.has(key)) continue;
    const text = getBaselineMessage(key, 'en-US') ?? '';
    assert.equal(
      /[\u4e00-\u9fff]/.test(text),
      false,
      `en-US 词条 ${key} 仍含中文：「${text}」`,
    );
  }
});

test('I18nScreenTextTest.testPlaceholdersAgreeAcrossLocales', () => {
  const zhKeys = new Set(flattenMessageKeys('zh-CN'));
  const enKeys = new Set(flattenMessageKeys('en-US'));
  assert.deepEqual([...zhKeys].sort(), [...enKeys].sort(), '中英词表 key 集合必须完全一致（成对存在）');

  for (const key of zhKeys) {
    const zh = getBaselineMessage(key, 'zh-CN') ?? '';
    const en = getBaselineMessage(key, 'en-US') ?? '';
    assert.deepEqual(
      placeholderNames(zh),
      placeholderNames(en),
      `${key} 的中英插值占位符必须一致（否则一种语言会渲染出 {{var}}）`,
    );
  }
});

test('I18nScreenTextTest.testLongTextRendersWithoutLeftoverPlaceholders', async () => {
  // 用「偏长」的样例值渲染全部词条：插值必须被替换干净（不会露出 {{var}}），
  // 且渲染结果里不出现裸 key。
  for (const locale of LOCALES) {
    await setMobileLocale(locale);
    try {
      for (const key of flattenMessageKeys(locale)) {
        const rendered = fillPlaceholders(t(key));
        assert.equal(rendered.includes('{{'), false, `${locale}：${key} 渲染后仍留占位符「${rendered}」`);
        assert.notEqual(rendered, key, `${locale}：${key} 渲染成了裸 key`);
      }
    } finally {
      await setMobileLocale('zh-CN');
    }
  }
});

/** 抓 `StyleSheet.create({...})` 里的样式名与样式体（够用的静态解析）。 */
function styleBlocks(source: string): Array<{ name: string; body: string }> {
  const start = source.indexOf('StyleSheet.create(');
  if (start === -1) return [];
  const open = source.indexOf('{', start);
  let depth = 0;
  let end = open;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  const body = source.slice(open + 1, end);

  const blocks: Array<{ name: string; body: string }> = [];
  const pattern = /(\w+):\s*\{([^{}]*)\}/g;
  for (const match of body.matchAll(pattern)) blocks.push({ name: match[1]!, body: match[2]! });
  return blocks;
}

test('I18nScreenTextTest.testTextStylesCanGrowAndWrap', () => {
  // 文本容器不得有固定宽高；行容器必须能换行；不允许 numberOfLines=1 把长文案截断。
  const textStyleName = /(?:text|label|title|hint|meta|desc|value|name|note|empty|link|sub|count|help|error|message|placeholder)/i;

  for (const screen of MIGRATED_SCREENS) {
    const source = readFileSync(join(SRC_DIR, screen), 'utf8');

    assert.match(
      source,
      /flexShrink|flexWrap/,
      `${screen} 缺少 flexShrink/flexWrap：英文文案更长时会被挤出容器`,
    );

    for (const { name, body } of styleBlocks(source)) {
      if (!textStyleName.test(name)) continue;
      assert.equal(
        /(?:^|[\s,{])(width|height):\s*\d/.test(body),
        false,
        `${screen}: 样式 ${name} 用了固定宽高，文案变长会溢出`,
      );
    }

    for (const match of source.matchAll(/numberOfLines=\{(\d+)\}/g)) {
      assert.ok(
        Number(match[1]) >= 2,
        `${screen}: numberOfLines={${match[1]}} 会截断变长的本地化文案（至少给 2 行或去掉）`,
      );
    }
  }
});

test('I18nScreenTextTest.testRowStylesAllowWrappingOrShrinking', () => {
  // 行容器（flexDirection: 'row'）里放的都是一串本地化文本：必须能换行，
  // 或者其子文本声明了 flexShrink（否则长文案把兄弟节点压成 0 宽）。
  for (const screen of MIGRATED_SCREENS) {
    const source = readFileSync(join(SRC_DIR, screen), 'utf8');
    const rowBlocks = styleBlocks(source).filter(({ body }) => /flexDirection:\s*'row'/.test(body));
    if (rowBlocks.length === 0) continue;

    const wraps = rowBlocks.some(({ body }) => /flexWrap/.test(body));
    const shrinks = /flexShrink/.test(source);
    assert.ok(
      wraps || shrinks,
      `${screen}: ${rowBlocks.length} 个横向容器既没 flexWrap 也没有 flexShrink`,
    );
  }
});

test('I18nScreenTextTest.testEnglishStaysWithinTextExpansionBudget', () => {
  // 文案加长预算：业界常用的「翻译膨胀」经验值是英文比中文长 30%~50%。
  // 这条检查只覆盖<b>短标签/按钮/字段名</b>（不带句读、中文 ≤ 16 字），
  // 给到「4 倍 + 24 字符」的宽松上限——它拦的是「一个标签长到任何布局都放不下」的极端翻译；
  // 真正的溢出由上面的 flexShrink/flexWrap 静态审计与中英两端人工走查兜住。
  // `*.errors.*` 是整句错误提示（渲染在带 lineHeight 的换行段落里），不参与标签预算。
  const sentencePattern = /[，。；：、！？]/;
  const offenders: string[] = [];
  for (const key of flattenMessageKeys('zh-CN')) {
    const zh = getBaselineMessage(key, 'zh-CN') ?? '';
    const en = getBaselineMessage(key, 'en-US') ?? '';
    if (key.includes('.errors.')) continue;
    if (sentencePattern.test(zh) || zh.length > 16) continue;
    if (en.length > Math.max(zh.length * 4, zh.length + 24)) {
      offenders.push(`${key}: zh=${zh.length} en=${en.length}「${en}」`);
    }
  }
  assert.deepEqual(offenders, [], `以下短标签的英文明显超长，检查对应布局能否容纳：\n${offenders.join('\n')}`);
});
