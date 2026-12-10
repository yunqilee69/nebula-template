/**
 * 源码扫描工具（测试专用）：找出 `mobile/src` 里「未经 `t()` 的中文界面字面量」。
 *
 * <p>为什么需要手写词法扫描而不是正则一把梭：界面文案可能出现在三种位置，
 * 只有把它们分开处理，才能既<b>不漏报</b>（JSX 文本节点、属性值、模板串）
 * 又<b>不误报</b>（注释、日志）：</p>
 *
 * <ol>
 *   <li><b>字符串字面量</b>：`'…'` / `"…"` / `` `…` ``（含模板串插值）；</li>
 *   <li><b>JSX 文本节点</b>：`<Text …>中文</Text>` —— 既不是字符串也不是注释；
 *       做法是先把注释与字符串内容「抹成空格」得到骨架，再在骨架上匹配 `>…<`；</li>
 *   <li><b>注释</b>：`//` 与 `/* *\/`，必须整体跳过（本项目注释是中文为主，误报会淹掉真问题）。</li>
 * </ol>
 *
 * <p>放行清单（验收里明确排除的类别）：</p>
 * <ul>
 *   <li>日志调用所在行的字符串（`console.*` / `logger.*` / `warn(...)` 等）——日志不是界面文案；</li>
 *   <li>{@code src/i18n/locales/**}：词表本体，中文正是"数据"；</li>
 *   <li>推送渠道名已迁到词表 `mobile.notify.channels.*`，因此不再需要单独放行。</li>
 * </ul>
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

/** 中文（含常见全角标点不算）：只认 CJC 统一表意文字区间，避免把「，」「：」当字面量。 */
export const HAN_PATTERN = /[\u4e00-\u9fff]/;

/** 词表目录（中文是数据，不参与扫描）。 */
const LOCALE_DIR_SEGMENT = join('i18n', 'locales');

/** 日志调用的特征：命中则整行放行。 */
const LOG_CALL_PATTERN = /(?:console\.(?:log|warn|error|info|debug)|logger\.\w+|(?:^|[^\w.])(?:warn|log|debug|info)\s*\()/;

export interface ChineseLiteral {
  /** 相对 `mobile/` 的路径（便于在断言信息里定位）。 */
  file: string;
  line: number;
  /** 命中内容（字符串字面量原文或 JSX 文本）。 */
  text: string;
  /** 出现位置：字符串 / 模板串 / JSX 文本。 */
  kind: 'string' | 'template' | 'jsx-text';
}

/** 递归收集 ts/tsx 源文件（跳过词表目录与声明文件）。 */
export function collectMobileSources(srcDir: string): string[] {
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (full.includes(LOCALE_DIR_SEGMENT)) continue;
        walk(full);
        continue;
      }
      if (!entry.name.endsWith('.ts') && !entry.name.endsWith('.tsx')) continue;
      if (entry.name.endsWith('.d.ts')) continue;
      files.push(full);
    }
  };
  walk(srcDir);
  return files;
}

interface Blade {
  /** 把注释与字符串内容抹成空格后的骨架（长度与原文一致，行号可复用）。 */
  skeleton: string;
  /** 字符串字面量（注释已跳过）。 */
  literals: Array<{ line: number; text: string; kind: 'string' | 'template' }>;
}

/** 词法扫描：抽出字符串字面量，同时产出「注释 + 字符串内容已抹掉」的骨架。 */
function scan(source: string): Blade {
  const literals: Blade['literals'] = [];
  const blank = (text: string): string => text.replace(/[^\n]/g, ' ');
  let skeleton = '';
  let i = 0;
  let line = 1;

  while (i < source.length) {
    const ch = source[i]!;
    const next = source[i + 1];

    if (ch === '\n') {
      skeleton += '\n';
      line += 1;
      i += 1;
      continue;
    }

    // 行注释：整段抹掉（保留行尾换行）
    if (ch === '/' && next === '/') {
      const end = source.indexOf('\n', i);
      const stop = end === -1 ? source.length : end;
      skeleton += blank(source.slice(i, stop));
      i = stop;
      continue;
    }

    // 块注释：抹掉但保留内部换行，行号不丢
    if (ch === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2);
      const stop = end === -1 ? source.length : end + 2;
      const chunk = source.slice(i, stop);
      skeleton += chunk.replace(/[^\n]/g, ' ');
      line += (chunk.match(/\n/g) ?? []).length;
      i = stop;
      continue;
    }

    // 字符串 / 模板串
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      const startLine = line;
      let cursor = i + 1;
      let value = '';
      while (cursor < source.length) {
        const current = source[cursor]!;
        if (current === '\\') {
          value += current + (source[cursor + 1] ?? '');
          if (source[cursor + 1] === '\n') line += 1;
          cursor += 2;
          continue;
        }
        if (current === quote) break;
        if (current === '\n') line += 1;
        value += current;
        cursor += 1;
      }
      const raw = source.slice(i, Math.min(cursor + 1, source.length));
      skeleton += raw.replace(/[^\n]/g, ' ');
      literals.push({
        line: startLine,
        text: value,
        kind: quote === '`' ? 'template' : 'string',
      });
      i = cursor + 1;
      continue;
    }

    skeleton += ch;
    i += 1;
  }

  return { skeleton, literals };
}

/** 找出源码里的中文界面字面量（已排除注释与日志）。 */
export function findChineseLiterals(source: string, file: string): ChineseLiteral[] {
  const { skeleton, literals } = scan(source);
  const sourceLines = source.split('\n');
  const lineOf = (offset: number): number => source.slice(0, offset).split('\n').length;
  const hits: ChineseLiteral[] = [];

  const isLogLine = (line: number): boolean => LOG_CALL_PATTERN.test(sourceLines[line - 1] ?? '');

  for (const literal of literals) {
    if (!HAN_PATTERN.test(literal.text)) continue;
    if (isLogLine(literal.line)) continue;
    hits.push({ file, line: literal.line, text: literal.text.trim(), kind: literal.kind });
  }

  // JSX 文本节点：在骨架上找 >中文<（骨架里字符串与注释已是空格，不会误伤）
  const jsxTextPattern = />([^<>{}]*[\u4e00-\u9fff][^<>{}]*)</g;
  for (const match of skeleton.matchAll(jsxTextPattern)) {
    const offset = match.index ?? 0;
    const line = lineOf(offset);
    if (isLogLine(line)) continue;
    hits.push({ file, line, text: match[1]!.trim(), kind: 'jsx-text' });
  }

  return hits;
}

/** 扫描整个目录，返回全部命中（验收断言为 0）。 */
export function findChineseLiteralsInDir(srcDir: string): ChineseLiteral[] {
  const hits: ChineseLiteral[] = [];
  for (const file of collectMobileSources(srcDir)) {
    const relativePath = relative(fileURLToPath(new URL('..', import.meta.url)), file);
    hits.push(...findChineseLiterals(readFileSync(file, 'utf8'), relativePath));
  }
  return hits;
}

/** 提取文件里所有 `t('…')` / `translate('…')` 的字面量 key。 */
export function extractTranslateKeys(source: string): string[] {
  const keys: string[] = [];
  const pattern = /\b(?:t|translate)\(\s*'([^']+)'/g;
  for (const match of source.matchAll(pattern)) keys.push(match[1]!);
  // 也接受双引号的调用点写法
  const doubleQuoted = /\b(?:t|translate)\(\s*"([^"]+)"/g;
  for (const match of source.matchAll(doubleQuoted)) keys.push(match[1]!);
  return keys;
}

/** 词条里的插值占位符名（`{{count}}` → `count`）。 */
export function placeholderNames(message: string): string[] {
  return [...message.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]!).sort();
}
