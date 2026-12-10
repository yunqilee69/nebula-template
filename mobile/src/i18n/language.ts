/**
 * 语言状态：移动端<b>唯一</b>的语言事实来源。
 *
 * <p>约束（验收 `usei18n-t-key-opts-language-i18n`）：语言状态只在 i18n 层维护。
 * 其他模块（请求层、页面、服务层）不得自己拼语言字符串，也不得各自缓存一份语言，
 * 一律通过 {@code getCurrentLocale()} / {@code buildAcceptLanguage()} 取当前生效语言。</p>
 *
 * <p>状态同时驱动两件事：</p>
 * <ul>
 *   <li>i18next 的当前语言（切换后组件重渲染，见 `use-i18n.ts`）；</li>
 *   <li>请求头 `Accept-Language`（见 `request/client.ts`，保证后端 message 语言与界面一致）。</li>
 * </ul>
 *
 * <p>{@code revision} 是「文案版本号」：语言切换或运行期套用覆写都会 +1，
 * 订阅者据此重渲染——覆写生效与切语言共用同一条通知通道。</p>
 */
import { I18N_LOCALE_STORAGE_KEY, readI18nJson, writeI18nJson } from './storage.ts';
import type { I18nKeyValueStorage } from './storage.ts';
import type { MobileLocale } from './types.ts';

/** 移动端可用的语言标签（词表里有基线文案的语言）。 */
export const MOBILE_I18N_LOCALES = ['zh-CN', 'en-US'] as const;

/** 内置默认语言。 */
export const DEFAULT_MOBILE_LOCALE: MobileLocale = 'zh-CN';

export function isMobileLocale(value: string): value is MobileLocale {
  return (MOBILE_I18N_LOCALES as readonly string[]).includes(value);
}

/**
 * 语言标签 → 展示名词条 key。
 *
 * <p>「哪种语言叫什么名字」属于 i18n 层的知识，页面只拿 key 去 `t()`，
 * 这样切语言后选项名也跟着变（英文界面里中文项仍显示「中文」）。</p>
 */
export const MOBILE_LOCALE_LABEL_KEYS = {
  'zh-CN': 'common.languageZh',
  'en-US': 'common.languageEn',
} as const;

/**
 * 归一化语言标签。
 *
 * <p>接受 `zh` / `ZH-cn` / `en_US` 这类服务端或参数中心里常见写法，
 * 统一成 `zh-CN` / `en-US`；不在支持列表内返回 `null`（由调用方回退默认语言）。</p>
 */
export function normalizeLocale(value: string | null | undefined): MobileLocale | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().replace(/_/g, '-');
  if (!trimmed) return null;
  if (isMobileLocale(trimmed)) return trimmed;

  const [language] = trimmed.split('-');
  switch (language?.toLowerCase()) {
    case 'zh':
      return 'zh-CN';
    case 'en':
      return 'en-US';
    default:
      return null;
  }
}

let currentLocale: MobileLocale = DEFAULT_MOBILE_LOCALE;
let revision = 0;
const listeners = new Set<() => void>();

function notify(): void {
  revision += 1;
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch {
      // 单个订阅者出错不能拖垮其他订阅者（例如页面已卸载）
    }
  }
}

export function getCurrentLocale(): MobileLocale {
  return currentLocale;
}

/** 文案版本号：语言切换或覆写套用时递增，供 `useSyncExternalStore` 做快照。 */
export function getLocaleRevision(): number {
  return revision;
}

/** 订阅语言/文案变化；返回取消订阅函数。 */
export function subscribeI18n(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * 通知「文案已变化」（覆写套用后调用）。
 *
 * <p>切语言本身会通知一次；覆写是在语言不变的前提下换了文案，所以需要独立入口。</p>
 */
export function bumpLocaleRevision(): void {
  notify();
}

/**
 * 设置当前语言。
 *
 * <p>只在语言真的变化时通知订阅者；`persist` 默认开启，把选择写进本地缓存，
 * 用于「重启 App 后仍为该语言」的首屏兜底（权威值仍以服务端 init 下发为准）。</p>
 *
 * @returns 语言是否发生了变化。
 */
export function setCurrentLocale(
  locale: MobileLocale,
  options: { persist?: boolean; storage?: I18nKeyValueStorage } = {},
): boolean {
  const persist = options.persist ?? true;
  if (persist) writeCachedLocale(locale, options.storage);
  if (currentLocale === locale) return false;

  currentLocale = locale;
  notify();
  return true;
}

/** 读取上次生效语言（本地缓存）；无缓存/不可解析返回 `null`。 */
export function readCachedLocale(
  storage?: I18nKeyValueStorage,
): MobileLocale | null {
  const raw = readI18nJson<unknown>(I18N_LOCALE_STORAGE_KEY, storage);
  return typeof raw === 'string' ? normalizeLocale(raw) : null;
}

/** 写入语言缓存。 */
export function writeCachedLocale(
  locale: MobileLocale,
  storage?: I18nKeyValueStorage,
): void {
  writeI18nJson(I18N_LOCALE_STORAGE_KEY, locale, storage);
}

/**
 * 启动期恢复语言：本地缓存 > 内置默认。
 *
 * <p>首屏在 init 返回前就用上次的语言渲染，避免「先中文后英文」的跳变；
 * init 返回后再用服务端权威值校正（登录后切换租户/换设备时以服务端为准）。</p>
 */
export function restoreCachedLocale(storage?: I18nKeyValueStorage): MobileLocale {
  const cached = readCachedLocale(storage) ?? DEFAULT_MOBILE_LOCALE;
  setCurrentLocale(cached, { persist: false, ...(storage ? { storage } : {}) });
  return cached;
}

/**
 * 仅供测试：把语言状态复位到指定值（不通知、不写缓存）。
 *
 * <p>保留订阅者：引擎在模块加载时注册了「语言 → i18next 实例」的同步点，
 * 清掉订阅者会让之后的切换不落到实例上。</p>
 */
export function resetLocaleStateForTest(locale: MobileLocale = DEFAULT_MOBILE_LOCALE): void {
  currentLocale = locale;
  revision = 0;
}
