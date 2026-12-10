/**
 * 移动端 i18n 底座（iOS / Android / 鸿蒙一套代码）。
 *
 * <p>引擎选型：<b>与 web 同一个 i18next</b>（纯 JS、无原生依赖，RN 与 RNOH 都能跑），
 * 因此两端在 key 形态、插值、缺失 key 行为上完全一致，管理页覆写同一套 key 两端同时生效：</p>
 * <ul>
 *   <li>{@code keySeparator: '.'}：key 是点分路径，与词表结构一一对应；</li>
 *   <li>{@code {{var}}} 插值：`t('common.pagination.total', { total: 12 })`；</li>
 *   <li>缺 key 返回 key：`parseMissingKeyHandler` + {@code translate} 的双保险，
 *       漏配在界面上直接暴露成 key（可直接 grep），不做静默兜底；</li>
 *   <li>按首段路由 namespace：`mobile.settings.languageTitle` → `mobile:settings.languageTitle`。</li>
 * </ul>
 *
 * <p>命名空间固定两个：{@code common}（跨端通用，与 web key 集合一致）与
 * {@code mobile}（移动端专属）。运行期覆写只合并这两个 ns，见 `overrides.ts`。</p>
 */
import i18next from 'i18next';
import type { TOptions } from 'i18next';
import {
  DEFAULT_MOBILE_LOCALE,
  getCurrentLocale,
  MOBILE_I18N_LOCALES,
  normalizeLocale,
  setCurrentLocale,
  subscribeI18n,
} from './language.ts';
import { enUS } from './locales/en-US/index.ts';
import { zhCN } from './locales/zh-CN/index.ts';
import type { MobileLocale, MobileMessageKey, MobileMessages } from './types.ts';

/** 词表按业务范围切分命名空间，key 的首段即 namespace（如 `common.actions.delete`）。 */
export const MOBILE_I18N_NAMESPACES = ['common', 'mobile'] as const;

export type MobileI18nNamespace = (typeof MOBILE_I18N_NAMESPACES)[number];

/** 语言 → 命名空间 → 词条树，作为 i18next 的本地基线资源。 */
export const mobileI18nResources: Record<MobileLocale, MobileMessages> = {
  'zh-CN': zhCN,
  'en-US': enUS,
};

export function isMobileI18nNamespace(value: string): value is MobileI18nNamespace {
  return (MOBILE_I18N_NAMESPACES as readonly string[]).includes(value);
}

/**
 * 深拷贝一份基线资源。
 *
 * <p>i18next 的 `resources` 会被 ResourceStore 直接持有，`addResourceBundle(deep=true)`
 * 又会原地深合并；若把基线对象本体交出去，运行期覆写会污染基线，
 * 「基线原文」与「恢复基线」都会读到覆写后的值。初始化与恢复基线都必须传拷贝。</p>
 */
export function cloneI18nResource<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** i18next 实例（移动端唯一实例；不要在别处再 `createInstance`）。 */
export const i18n = i18next.createInstance();

let initPromise: Promise<unknown> | null = null;

/**
 * 初始化 i18next（资源全部在内存里，同步完成，首屏不会出现 key 闪烁）。
 *
 * <p>可重复调用：只有第一次真正 `init`，后续只切语言。</p>
 */
export function initMobileI18n(locale: MobileLocale = DEFAULT_MOBILE_LOCALE): Promise<unknown> {
  initPromise ??= i18n.init({
    // 词表接口是具名 interface（没有隐式索引签名），交给 i18next 前收敛成 ns → 词条树
    resources: buildI18nResources(),
    lng: locale,
    fallbackLng: DEFAULT_MOBILE_LOCALE,
    supportedLngs: [...MOBILE_I18N_LOCALES],
    defaultNS: 'common',
    ns: [...MOBILE_I18N_NAMESPACES],
    keySeparator: '.',
    // 缺 key 直接返回 key（漏配信号），不做静默兜底
    parseMissingKeyHandler: (key: string) => key,
    interpolation: { escapeValue: false },
    returnNull: false,
    // 资源在内存里：同步初始化，入口可在首次渲染前完成
    initAsync: false,
    // RN 控制台不刷 i18next 的调试日志
    debug: false,
  });

  return initPromise;
}

/**
 * 构造 i18next 的 `resources`：每个语言一份基线拷贝（命名空间 → 词条树）。
 *
 * <p>必须拷贝：i18next 的 ResourceStore 会直接持有该对象，覆写深合并会原地改写它。</p>
 */
function buildI18nResources(): Record<string, Record<string, object>> {
  const resources: Record<string, Record<string, object>> = {};
  for (const locale of MOBILE_I18N_LOCALES) {
    resources[locale] = cloneI18nResource(mobileI18nResources[locale]) as unknown as Record<string, object>;
  }
  return resources;
}

// 模块加载即初始化：任何 `t` 调用点都早于首次渲染可用。
void initMobileI18n(getCurrentLocale());

/**
 * 语言变化时同步 i18next 的当前语言。
 *
 * <p>这是「语言状态 → i18next 实例」的唯一同步点：无论语言是启动时从缓存恢复的、
 * 还是 `setMobileLocale` 切换的，都经由这里落到实例上，避免出现两套切换逻辑。</p>
 */
let boundLocale = getCurrentLocale();
let pendingLanguageChange: Promise<unknown> = Promise.resolve();
subscribeI18n(() => {
  const locale = getCurrentLocale();
  if (locale === boundLocale) return;
  boundLocale = locale;
  pendingLanguageChange = i18n.changeLanguage(locale);
});

/** key 首段不是已知命名空间时的归宿：按 `common` 路由，key 原样返回（漏配信号）。 */
const FALLBACK_NAMESPACE: MobileI18nNamespace = 'common';

/**
 * 把「首段 = namespace」的点分 key 拆成 i18next 的 `ns:path` 形式。
 *
 * <p>路由规则只存在于这一处，调用点继续写完整点分 key（与 web 完全同形）。</p>
 */
export function toI18nKey(key: string): string {
  const separatorIndex = key.indexOf('.');
  if (separatorIndex <= 0) return key;

  const namespace = key.slice(0, separatorIndex);
  if (!isMobileI18nNamespace(namespace)) return `${FALLBACK_NAMESPACE}:${key}`;

  return `${namespace}:${key.slice(separatorIndex + 1)}`;
}

export type MobileTranslateOptions = Record<string, unknown> & { lng?: MobileLocale };

/**
 * 不经 React 的翻译入口：工具函数、服务层与测试复用。
 *
 * <p>漏配时返回调用点传入的<b>完整 key</b>（`mobile.settings.languageTitle`），
 * 而不是被拆掉 ns 的路径，这样界面与日志里看到的就是可直接 grep 的原始 key。</p>
 */
export function translate(key: MobileMessageKey | string, options?: MobileTranslateOptions): string {
  const lng = options?.lng ?? getCurrentLocale();
  const nsKey = toI18nKey(key);
  const resolved = options ? { ...options, lng } : { lng };
  if (!i18n.exists(nsKey, resolved as TOptions)) return key;
  return i18n.t(nsKey, resolved as TOptions) as string;
}

/** `translate` 的短别名，语义与 i18next 的 `t` 一致（`t(key, opts?)`）。 */
export function t(key: MobileMessageKey | string, options?: MobileTranslateOptions): string {
  return translate(key, options);
}

/**
 * 切换语言：更新 i18n 层的语言状态并切换 i18next 实例。
 *
 * <p>只接受移动端支持的语言；不支持的标签回退默认语言并返回实际生效值，
 * 调用方可据此提示「平台未提供该语言」。</p>
 */
export async function setMobileLocale(locale: string): Promise<MobileLocale> {
  const effective = normalizeLocale(locale) ?? DEFAULT_MOBILE_LOCALE;
  await initMobileI18n(effective);
  // 状态更新会通知订阅者（组件重渲染），并由唯一的同步点把语言落到 i18next 实例上
  setCurrentLocale(effective);
  await pendingLanguageChange;
  return effective;
}

/**
 * 从 init 响应解析「生效语言」（服务端权威值）。
 *
 * <p>优先级：用户偏好 `defaultPreference.localeTag` > 平台默认 `frontendConfig.defaultLocale`
 * > 内置默认；平台下发的是移动端没有词表的语言时回退默认语言（否则界面全是 key）。</p>
 */
export function resolveEffectiveLocale(
  init:
    | {
        defaultPreference?: { localeTag?: string } | null;
        frontendConfig?: { defaultLocale?: string } | null;
      }
    | null
    | undefined,
): MobileLocale {
  const preferred = normalizeLocale(init?.defaultPreference?.localeTag);
  if (preferred) return preferred;
  const platformDefault = normalizeLocale(init?.frontendConfig?.defaultLocale);
  return platformDefault ?? DEFAULT_MOBILE_LOCALE;
}

/** 按语言枚举基线里的全部叶子 key（`common.actions.delete` 这种完整点分 key）。 */
export function flattenMessageKeys(locale: MobileLocale = DEFAULT_MOBILE_LOCALE): string[] {
  const resources = mobileI18nResources[locale];
  const keys: string[] = [];

  const walk = (node: unknown, prefix: string): void => {
    if (typeof node === 'string') {
      keys.push(prefix);
      return;
    }
    if (!node || typeof node !== 'object') return;
    for (const [segment, child] of Object.entries(node as Record<string, unknown>)) {
      walk(child, prefix ? `${prefix}.${segment}` : segment);
    }
  };

  for (const namespace of MOBILE_I18N_NAMESPACES) {
    walk(resources[namespace], namespace);
  }
  return keys;
}

/** 读取本地基线原文（不受运行期覆写影响），漏配返回 `undefined`。 */
export function getBaselineMessage(
  key: string,
  locale: MobileLocale = DEFAULT_MOBILE_LOCALE,
): string | undefined {
  const separatorIndex = key.indexOf('.');
  if (separatorIndex <= 0) return undefined;

  const namespace = key.slice(0, separatorIndex);
  if (!isMobileI18nNamespace(namespace)) return undefined;

  let node: unknown = mobileI18nResources[locale][namespace];
  for (const segment of key.slice(separatorIndex + 1).split('.')) {
    if (!node || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[segment];
  }
  return typeof node === 'string' ? node : undefined;
}

export * from './language.ts';
export * from './locale.ts';
export * from './storage.ts';
export * from './types.ts';
