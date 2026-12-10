/**
 * 覆写消费：从 `GET /api/frontend/init` 的 `i18n` 字段读取平台下发的文案覆写。
 *
 * <p>契约（与后端 `api-frontend-init-overrides` 工单一致）：</p>
 *
 * <pre>
 * GET /api/frontend/init
 *   → { ..., i18n: { version: string | null, namespaces: { common?: {...}, mobile?: {...} } } }
 * </pre>
 *
 * <p>关键约束：</p>
 * <ul>
 *   <li><b>不单独请求任何 i18n 接口</b>：覆写只搭 init 的车，启动、登录、切语言复用同一次 init，
 *       没有新增请求，也没有 SSE / WebSocket / EventSource / 轮询；</li>
 *   <li><b>只合并 common 与 mobile 两个 namespace</b>：其余 ns 一律丢弃（移动端没有它们的基线，
 *       合并进来只会污染资源包）；</li>
 *   <li><b>按 version 比对</b>：本地缓存版本与服务端一致时不再合并（不重复渲染、不闪烁）；
 *       版本变化或本地无缓存时才合并并回写缓存；</li>
 *   <li><b>旧后端优雅降级</b>：`init.i18n` 缺失/格式非法时什么都不做，界面继续用基线（或缓存）；</li>
 *   <li><b>快照是全量的</b>：服务端删除某条覆写后，该 key 不再出现，所以版本变化时必须先还原
 *       基线再合并，否则旧覆写会一直留在资源包里。</li>
 * </ul>
 */
import { bumpLocaleRevision, getCurrentLocale, normalizeLocale } from './language.ts';
import type { MobileLocale } from './types.ts';
import {
  cloneI18nResource,
  i18n,
  isMobileI18nNamespace,
  MOBILE_I18N_NAMESPACES,
  mobileI18nResources,
} from './index.ts';
import type { MobileI18nNamespace } from './index.ts';
import {
  I18N_OVERRIDES_STORAGE_KEY,
  getI18nStorage,
  readI18nJson,
  writeI18nJson,
} from './storage.ts';
import type { I18nKeyValueStorage } from './storage.ts';

/** init 里新增的 i18n 字段（`version` 为 null 表示该租户一条覆写都没有）。 */
export interface FrontendInitI18n {
  version?: string | null;
  namespaces?: Record<string, Record<string, unknown> | null | undefined> | null;
}

/** 归一化后的覆写快照（缓存与合并都用这一形状）。 */
export interface I18nOverridesSnapshot {
  /** 空串代表服务端「没有任何覆写」（version 为 null 时的归一值）。 */
  version: string;
  locale: string;
  namespaces: Record<string, Record<string, unknown>>;
}

/** 覆写合并需要的最小 i18next 能力（测试可注入假的实现来数调用次数）。 */
export interface I18nLike {
  addResourceBundle: (
    lng: string,
    ns: string,
    resources: object,
    deep?: boolean,
    overwrite?: boolean,
  ) => unknown;
  removeResourceBundle: (lng: string, ns: string) => unknown;
}

export interface I18nOverridesOptions {
  /** 存储实现；默认取 `getI18nStorage()`（App 壳可注入持久化实现）。 */
  storage?: I18nKeyValueStorage;
  /** 合并目标；默认全局 i18next 实例。 */
  target?: I18nLike;
  /** 告警出口（默认静默，避免 RN 控制台噪音）。 */
  warn?: (message: string) => void;
}

/** `syncI18nOverridesFromInit` 的结果，便于调用方打点/断言。 */
export interface I18nOverridesSyncResult {
  /** 是否真的执行了合并（跨语言/跨版本的重渲染由它触发）。 */
  applied: boolean;
  /**
   * - `updated`：服务端版本与本地缓存不同，已合并并回写缓存；
   * - `cache`：版本一致但本进程还没套用过，直接套用本地缓存；
   * - `unchanged`：版本一致且已生效，什么都不做；
   * - `absent`：init 没有 `i18n` 字段（旧后端）或格式非法，保持基线/缓存。
   */
  reason: 'updated' | 'cache' | 'unchanged' | 'absent';
  version: string | null;
}

/** 每个语言当前已生效的覆写版本（`''` 表示「已确认无覆写」）。 */
const appliedVersions = new Map<string, string>();

function resolveLocale(locale?: string | null): MobileLocale {
  return normalizeLocale(locale) ?? getCurrentLocale();
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * 归一化 init 里的 `i18n` 字段。
 *
 * @returns 缺失/格式非法返回 `null`（旧后端 → 纯基线）；否则返回只含 common/mobile 的快照。
 */
export function normalizeInitI18nOverrides(
  init: unknown,
  locale: MobileLocale = getCurrentLocale(),
): I18nOverridesSnapshot | null {
  const raw = readInitI18nField(init);
  if (!raw) return null;

  const rawNamespaces = raw.namespaces;
  if (rawNamespaces !== undefined && rawNamespaces !== null && !isPlainObject(rawNamespaces)) {
    return null;
  }

  const rawVersion = raw.version;
  const version = rawVersion === undefined || rawVersion === null
    ? ''
    : String(rawVersion);

  const namespaces: Record<string, Record<string, unknown>> = {};
  for (const [namespace, resources] of Object.entries(rawNamespaces ?? {})) {
    // 只认 common / mobile：其余 ns 移动端没有基线，合并进来只会污染资源包
    if (!isMobileI18nNamespace(namespace)) continue;
    if (!isPlainObject(resources)) continue;
    namespaces[namespace] = resources;
  }

  return { version, locale, namespaces };
}

/** 读取本地缓存的覆写快照（语言必须匹配，否则视为无缓存）。 */
export function readCachedI18nOverrides(
  locale: MobileLocale = getCurrentLocale(),
  options: I18nOverridesOptions = {},
): I18nOverridesSnapshot | null {
  const storage = options.storage ?? getI18nStorage();
  const cached = readI18nJson<I18nOverridesSnapshot>(I18N_OVERRIDES_STORAGE_KEY, storage);
  if (!cached || typeof cached !== 'object') return null;
  if (!isPlainObject((cached as I18nOverridesSnapshot).namespaces)) return null;

  const cachedLocale = normalizeLocale(cached.locale);
  if (cachedLocale !== locale) return null;

  const namespaces: Record<string, Record<string, unknown>> = {};
  for (const [namespace, resources] of Object.entries(cached.namespaces)) {
    if (!isMobileI18nNamespace(namespace) || !isPlainObject(resources)) continue;
    namespaces[namespace] = resources;
  }

  return {
    version: typeof cached.version === 'string' ? cached.version : String(cached.version ?? ''),
    locale,
    namespaces,
  };
}

export function writeCachedI18nOverrides(
  snapshot: I18nOverridesSnapshot,
  options: I18nOverridesOptions = {},
): void {
  const storage = options.storage ?? getI18nStorage();
  writeI18nJson(
    I18N_OVERRIDES_STORAGE_KEY,
    { version: snapshot.version, locale: snapshot.locale, namespaces: snapshot.namespaces },
    storage,
  );
}

/**
 * 按 namespace 深合并覆写。
 *
 * <p>`deep = true` 保证同一 ns 内只覆盖叶子文案、不丢其它基线词条；
 * `overwrite = true` 让同一 key 的第二次覆写替换上一次的合并结果。</p>
 */
export function applyI18nOverrides(
  locale: MobileLocale,
  namespaces: Record<string, Record<string, unknown>>,
  target: I18nLike = i18n,
): void {
  for (const [namespace, resources] of Object.entries(namespaces)) {
    if (!isMobileI18nNamespace(namespace)) continue;
    if (!isPlainObject(resources)) continue;
    target.addResourceBundle(locale, namespace, resources, true, true);
  }
}

/** 恢复某个 namespace 的本地基线（删干净某个 key 的覆写时用）。 */
export function resetNamespaceToBaseline(
  locale: MobileLocale,
  namespace: MobileI18nNamespace,
  target: I18nLike = i18n,
): void {
  target.removeResourceBundle(locale, namespace);
  // 传拷贝：addResourceBundle 会原地深合并，传基线本体反而会污染基线
  target.addResourceBundle(
    locale,
    namespace,
    cloneI18nResource(mobileI18nResources[locale][namespace]),
    true,
    false,
  );
}

/** 用一份完整快照替换当前运行期覆写：先还原两个 ns 的基线，再合并新值。 */
export function replaceI18nOverrides(
  locale: MobileLocale,
  namespaces: Record<string, Record<string, unknown>>,
  target: I18nLike = i18n,
): void {
  for (const namespace of MOBILE_I18N_NAMESPACES) {
    resetNamespaceToBaseline(locale, namespace, target);
  }
  applyI18nOverrides(locale, namespaces, target);
}

/**
 * 启动期同步套用本地缓存（不发请求、不等待），失败静默回退基线。
 *
 * @returns 是否套用了缓存。
 */
export function applyCachedI18nOverrides(
  locale: MobileLocale = getCurrentLocale(),
  options: I18nOverridesOptions = {},
): boolean {
  const cached = readCachedI18nOverrides(locale, options);
  if (!cached) return false;

  replaceI18nOverrides(locale, cached.namespaces, options.target ?? i18n);
  appliedVersions.set(locale, cached.version);
  bumpLocaleRevision();
  return true;
}

/**
 * 语言切换后重新应用缓存覆写。
 *
 * <p>切语言时 i18next 换了资源语言，新语言下的覆写需要重新合并一次
 * （缓存是「某语言最后一次快照」，只对同语言有效）。</p>
 */
export function reapplyCachedI18nOverrides(
  locale: MobileLocale = getCurrentLocale(),
  options: I18nOverridesOptions = {},
): boolean {
  return applyCachedI18nOverrides(locale, options);
}

/**
 * 启动 / 登录后用 init 响应校验覆写版本。
 *
 * <p>这是覆写的<b>唯一</b>入口：init 由启动引导与登录后各拉一次，因此这里天然覆盖
 * 「启动」与「登录后」两个时机，不增加任何额外请求。</p>
 */
export function syncI18nOverridesFromInit(
  init: unknown,
  options: I18nOverridesOptions & { locale?: MobileLocale } = {},
): I18nOverridesSyncResult {
  const locale = resolveLocale(options.locale);
  const warn = options.warn ?? (() => {});

  const snapshot = normalizeInitI18nOverrides(init, locale);
  if (!snapshot) {
    // 旧后端没有 i18n 字段：保持基线/缓存，不打日志刷屏
    return { applied: false, reason: 'absent', version: null };
  }

  const cached = readCachedI18nOverrides(locale, options);
  if (cached && cached.version === snapshot.version) {
    if (appliedVersions.get(locale) === snapshot.version) {
      return { applied: false, reason: 'unchanged', version: snapshot.version };
    }
    // 版本没变：直接用缓存（与本进程刚拉到的一致），不再合并服务端那份
    replaceI18nOverrides(locale, cached.namespaces, options.target ?? i18n);
    appliedVersions.set(locale, cached.version);
    bumpLocaleRevision();
    return { applied: false, reason: 'cache', version: snapshot.version };
  }

  replaceI18nOverrides(locale, snapshot.namespaces, options.target ?? i18n);
  appliedVersions.set(locale, snapshot.version);
  writeCachedI18nOverrides(snapshot, options);
  bumpLocaleRevision();
  if (Object.keys(snapshot.namespaces).length === 0 && snapshot.version === '') {
    warn('[i18n] init 未下发任何覆写，界面使用本地基线');
  }
  return { applied: true, reason: 'updated', version: snapshot.version };
}

/**
 * 把 init 的 `i18n` 字段原样取出，供 App 壳无需知道 SDK 类型也能透传。
 *
 * <p>SDK 契约类型（`packages/client-sdk`）不在本工单写域内，后端加了 `i18n` 字段后
 * 也不必等 SDK 升级：这里用结构化读取，字段缺失就是旧后端。</p>
 */
export function readInitI18nField(init: unknown): FrontendInitI18n | null {
  if (!isPlainObject(init)) return null;
  const raw = (init as { i18n?: unknown }).i18n;
  return isPlainObject(raw) ? (raw as FrontendInitI18n) : null;
}

/** 仅供测试：清空「已生效版本」记忆。 */
export function resetI18nOverridesStateForTest(): void {
  appliedVersions.clear();
}
