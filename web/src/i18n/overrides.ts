import { cloneI18nResource, i18n, NEBULA_I18N_NAMESPACES, nebulaI18nResources } from './index';
import type { NebulaI18nNamespace } from './index';
import type { NebulaLocale } from './types';
import { useAuthStore } from '@/stores/auth-store';
import { useLocaleStore } from '@/stores/locale-store';
import type { FrontendI18nOverrides, I18nOverridesCache } from '@/types/i18n';

/**
 * 覆写消费：覆写**只随 `GET /api/frontend/init` 的 `i18n` 节点下发**（i18n-runtime §5.5）。
 *
 * <p>关键约束：
 * - 启动时先用 localStorage 缓存同步套用，首屏直接是最终文案，不出现「基线 → 覆写」的二次跳变；
 * - init 返回后比对 `version`：变化时按 namespace 深合并并回写缓存，未变化时不动资源包、
 *   不触发重渲染；
 * - 不再有任何 i18n 专属请求：登录/登出/切换语言/切换租户复用既有 init 调用链各触发一次初始化；
 * - 不引入 SSE / WebSocket / EventSource / 定时轮询：文案管理页保存成功后本页签局部合并，
 *   其他页签与其他设备通过下一次 init 自然生效。</p>
 */
export const I18N_OVERRIDES_CACHE_KEY = 'nebula-i18n-overrides';

export interface I18nOverridesStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export interface I18nOverridesOptions {
  /** 可注入的存储（默认 window.localStorage）。 */
  storage?: I18nOverridesStorage | null;
  /** 可注入的告警出口（默认 console.warn）。 */
  warn?: (message: string) => void;
  /**
   * 复用既有 init 调用链刷新一次的方法（生产由 main.tsx 注入 `useTenantBrandStore.load`）。
   *
   * <p>只在语言切换与身份变化（登录/登出/切换租户）时调用：不为 i18n 单独发请求，
   * 也不需要这些时机之外的任何探测。</p>
   */
  refreshInit?: () => void;
}

interface I18nLike {
  addResourceBundle: (
    lng: string,
    ns: string,
    resources: object,
    deep?: boolean,
    overwrite?: boolean,
  ) => unknown;
  removeResourceBundle: (lng: string, ns: string) => unknown;
}

function getDefaultStorage(): I18nOverridesStorage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage ?? null;
  } catch {
    // 隐私模式等场景访问 localStorage 会抛错：缓存是可选项，静默降级
    return null;
  }
}

function isNebulaNamespace(value: string): value is NebulaI18nNamespace {
  return (NEBULA_I18N_NAMESPACES as readonly string[]).includes(value);
}

function isNebulaLocale(value: string): value is NebulaLocale {
  return value === 'zh-CN' || value === 'en-US';
}

type NamespaceTree = Record<string, Record<string, unknown>>;

/**
 * 归一化 init 响应里的覆写快照。
 *
 * <p>契约上 `version` 是该租户 FRONTEND 行 `max(update_time)`；一条覆写都没有时为 `null`。
 * 删除最后一条覆写后版本会变为空，前端必须仍能接受该快照（把全部 namespace 还原基线），
 * 否则界面会一直停留在已删除的旧覆写上。</p>
 */
function normalizeInitOverrides(value: unknown): { version: string; namespaces: NamespaceTree } | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const namespaces = raw.namespaces;
  if (!namespaces || typeof namespaces !== 'object' || Array.isArray(namespaces)) return null;

  const version = typeof raw.version === 'string'
    ? raw.version
    : raw.version === undefined || raw.version === null
      ? ''
      : String(raw.version);

  return { version, namespaces: namespaces as NamespaceTree };
}

function normalizeCachePayload(value: unknown, fallbackLocale: string): I18nOverridesCache | null {
  const normalized = normalizeInitOverrides(value);
  if (!normalized) return null;
  const raw = value as Record<string, unknown>;
  const locale = typeof raw.locale === 'string' && raw.locale ? raw.locale : fallbackLocale;
  return { version: normalized.version, locale, namespaces: normalized.namespaces };
}

export function readCachedI18nOverrides(
  locale: NebulaLocale,
  options: I18nOverridesOptions = {},
): I18nOverridesCache | null {
  const storage = options.storage === undefined ? getDefaultStorage() : options.storage;
  if (!storage) return null;

  try {
    const raw = storage.getItem(I18N_OVERRIDES_CACHE_KEY);
    if (!raw) return null;
    const cached = normalizeCachePayload(JSON.parse(raw), locale);
    if (!cached) return null;
    return cached.locale === locale ? cached : null;
  } catch {
    return null;
  }
}

export function writeCachedI18nOverrides(
  overrides: I18nOverridesCache,
  options: I18nOverridesOptions = {},
): void {
  const storage = options.storage === undefined ? getDefaultStorage() : options.storage;
  if (!storage) return;

  try {
    storage.setItem(I18N_OVERRIDES_CACHE_KEY, JSON.stringify({
      version: overrides.version,
      locale: overrides.locale,
      namespaces: overrides.namespaces,
    } satisfies I18nOverridesCache));
  } catch {
    // 配额满/隐私模式：缓存失败不影响覆写已生效
  }
}

/**
 * 按 namespace 把覆写深合并进 i18next 资源。
 *
 * <p>`deep = true` 保证同一 ns 内只覆盖叶子文案、不丢其它基线词条；
 * `overwrite = true` 让同一 key 的第二次覆写直接替换上一次的合并结果。</p>
 */
export function applyI18nOverrides(
  locale: NebulaLocale,
  namespaces: NamespaceTree,
  target: I18nLike = i18n,
): void {
  for (const [namespace, resources] of Object.entries(namespaces)) {
    if (!isNebulaNamespace(namespace) || !resources || typeof resources !== 'object') continue;
    target.addResourceBundle(locale, namespace, resources, true, true);
  }
}

/**
 * 用一份完整的覆写快照替换当前运行期覆写。
 *
 * <p>只做「深合并」不够：某个 key 的覆写在服务端删除后，下一次快照里不再出现该 key，
 * 深合并会把旧覆写留在资源包里。因此每次版本变化时先把全部前端 namespace 还原到基线，
 * 再合并新快照——响应本身就是全量差异，语义与 localStorage 缓存一致。</p>
 */
export function replaceI18nOverrides(
  locale: NebulaLocale,
  namespaces: NamespaceTree,
  target: I18nLike = i18n,
): void {
  for (const namespace of NEBULA_I18N_NAMESPACES) {
    resetNamespaceToBaseline(locale, namespace, target);
  }
  applyI18nOverrides(locale, namespaces, target);
}

/** 恢复某个 namespace 的本地基线（删除覆写即时回退时使用）。 */
export function resetNamespaceToBaseline(
  locale: NebulaLocale,
  namespace: NebulaI18nNamespace,
  target: I18nLike = i18n,
): void {
  target.removeResourceBundle(locale, namespace);
  // 传拷贝：addResourceBundle 会原地深合并，直接传 baseline 对象会再次污染基线
  target.addResourceBundle(locale, namespace, cloneI18nResource(nebulaI18nResources[locale][namespace]), true, false);
}

/** 启动时套用本地缓存（同步，不发请求），失败静默回退基线。 */
export function applyCachedI18nOverrides(
  locale: NebulaLocale = useLocaleStore.getState().locale,
  options: I18nOverridesOptions = {},
): boolean {
  const cached = readCachedI18nOverrides(locale, options);
  if (!cached) return false;
  replaceI18nOverrides(locale, cached.namespaces);
  return true;
}

/**
 * 消费 init 响应里的 `i18n` 节点：版本变化才按 namespace 深合并并回写缓存。
 *
 * <p>这是覆写进入运行期的<b>唯一网络来源</b>：`/api/frontend/init` 已在放行名单内且本来就会
 * 被登录页/应用启动调用，覆写搭它的车，前端不再有独立的 i18n 接口请求。</p>
 *
 * @returns 是否真的执行了合并（`false` 表示版本未变化、无覆写或响应格式非法）。
 */
export function applyI18nOverridesFromInit(
  initI18n: FrontendI18nOverrides | null | undefined,
  options: I18nOverridesOptions & { locale?: NebulaLocale } = {},
): boolean {
  const warn = options.warn ?? ((message: string) => console.warn(message));
  const locale = options.locale ?? useLocaleStore.getState().locale;
  if (!isNebulaLocale(locale)) return false;

  if (initI18n === undefined || initI18n === null) {
    // 未下发 i18n 节点（旧后端）：保持缓存/基线，不视为错误
    return false;
  }

  const remote = normalizeInitOverrides(initI18n);
  if (!remote) {
    warn('[i18n] init 覆写格式非法，继续使用本地基线');
    return false;
  }

  const cached = readCachedI18nOverrides(locale, options);
  if (cached && cached.version === remote.version) {
    // 版本未变化：不动资源包，避免整树重渲染与文案闪烁
    return false;
  }

  replaceI18nOverrides(locale, remote.namespaces);
  writeCachedI18nOverrides({ version: remote.version, locale, namespaces: remote.namespaces }, options);
  return true;
}

/** 文案管理页保存/删除的局部变更：把单条覆写合并进当前快照。 */
export interface I18nOverrideChange {
  locale: NebulaLocale;
  /** 完整点分 key，如 `common.actions.delete`；首段即 namespace。 */
  messageKey: string;
  /** 覆写后的文案；省略表示删除该覆写（回退基线）。 */
  content?: string;
}

function cloneNamespaces(namespaces: NamespaceTree): NamespaceTree {
  const clone: NamespaceTree = {};
  for (const [namespace, resources] of Object.entries(namespaces)) {
    clone[namespace] = structuredCloneSafe(resources);
  }
  return clone;
}

function structuredCloneSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function setNested(root: Record<string, unknown>, path: string[], content: string): void {
  let current = root;
  for (let index = 0; index < path.length - 1; index += 1) {
    const next = current[path[index]];
    if (!next || typeof next !== 'object' || Array.isArray(next)) {
      current[path[index]] = {};
    }
    current = current[path[index]] as Record<string, unknown>;
  }
  current[path[path.length - 1]] = content;
}

function deleteNested(root: Record<string, unknown>, path: string[]): void {
  // parents[i] 是「以 path[i] 为键」的父节点，用于删除后自底向上回收空对象
  const parents: Record<string, unknown>[] = [];
  let current: Record<string, unknown> = root;
  for (let index = 0; index < path.length - 1; index += 1) {
    const next = current[path[index]];
    if (!next || typeof next !== 'object' || Array.isArray(next)) return;
    parents.push(current);
    current = next as Record<string, unknown>;
  }
  const leaf = path[path.length - 1];
  if (!(leaf in current)) return;
  delete current[leaf];
  for (let index = parents.length - 1; index >= 0; index -= 1) {
    const node = parents[index];
    const key = path[index];
    const child = node[key];
    if (child && typeof child === 'object' && !Array.isArray(child) && Object.keys(child).length === 0) {
      delete node[key];
    }
  }
}

/**
 * 文案管理页保存/删除成功后，让**本页签**立即按 namespace 生效。
 *
 * <p>不请求任何接口：新值就在手里（保存后的内容 / 被删除的 key），直接改运行期资源并回写
 * localStorage 缓存。其他页签与其他设备通过下一次 init 自然生效——刻意不做跨页签广播，
 * 也就不需要 SSE / WebSocket / EventSource / 定时轮询这些常驻通道。</p>
 *
 * @returns 是否已应用到运行期资源（key 结构非法或语言不是前端支持的语言时返回 `false`）。
 */
export function applyLocalI18nOverrideChange(
  change: I18nOverrideChange,
  options: I18nOverridesOptions = {},
): boolean {
  const { locale, messageKey } = change;
  if (!isNebulaLocale(locale)) return false;

  const [namespace, ...path] = messageKey.split('.');
  if (!namespace || path.length === 0 || !isNebulaNamespace(namespace)) return false;

  const cached = readCachedI18nOverrides(locale, options);
  const namespaces = cloneNamespaces(cached?.namespaces ?? {});
  const namespaceTree = namespaces[namespace] ?? {};

  if (change.content === undefined) {
    deleteNested(namespaceTree, path);
  } else {
    setNested(namespaceTree, path, change.content);
  }
  if (Object.keys(namespaceTree).length === 0) {
    delete namespaces[namespace];
  } else {
    namespaces[namespace] = namespaceTree;
  }

  replaceI18nOverrides(locale, namespaces);
  // 版本保持原值：服务端 update_time 必然已变化，下一次 init 会比对出差异并重新下发全量快照
  writeCachedI18nOverrides({ version: cached?.version ?? '', locale, namespaces }, options);
  return true;
}

let disposeBootstrap: (() => void) | null = null;

function identityOf(user: { id?: string; tenantId?: string } | null): string {
  if (!user) return 'anonymous';
  return `${user.id ?? ''}|${user.tenantId ?? ''}`;
}

/**
 * 应用启动入口：**只做「同步套用 localStorage 缓存」**，网络来源交给既有 init 调用链。
 *
 * <p>未登录的登录页同样能以缓存的租户覆写渲染首屏；随后的 init（页面挂载、登录、登出、
 * 切换语言、切换租户各一次）会把最新覆写带进来。</p>
 */
export function bootstrapI18nOverrides(options: I18nOverridesOptions = {}): () => void {
  if (disposeBootstrap) return disposeBootstrap;

  const applyLocale = (locale: NebulaLocale) => {
    applyCachedI18nOverrides(locale, options);
  };

  applyLocale(useLocaleStore.getState().locale);

  const unsubscribeLocale = useLocaleStore.subscribe((state, previousState) => {
    if (state.locale === previousState.locale) return;
    applyLocale(state.locale);
    // 切换语言：复用既有 init 调用链刷新一次，拿到该语言的最新覆写（不额外加 i18n 请求）
    options.refreshInit?.();
  });

  const unsubscribeAuth = useAuthStore.subscribe((state, previousState) => {
    if (identityOf(state.user) === identityOf(previousState.user)) return;
    // 登录/登出/切换租户：同样复用既有 init 调用链各触发一次初始化
    options.refreshInit?.();
  });

  disposeBootstrap = () => {
    unsubscribeLocale();
    unsubscribeAuth();
    disposeBootstrap = null;
  };

  return disposeBootstrap;
}
