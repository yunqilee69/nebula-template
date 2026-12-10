import i18next from 'i18next';
import type { TOptions } from 'i18next';
import type { NebulaLocale } from './types';
import { enUS } from './locales/en-US';
import { zhCN } from './locales/zh-CN';

/**
 * 前端词表按业务模块切分命名空间，key 的首段即 namespace（如 `auth.roleManagement.title`）。
 * 只收录前端界面文案；后端错误码文案由后端 properties 承载，前端不持有。
 */
export const NEBULA_I18N_NAMESPACES = [
  'common',
  'layout',
  'auth',
  'system',
  'tenantSettings',
  'scheduler',
  'audit',
  'onlineUser',
  'loginLog',
  'siteMessage',
  'storageManage',
] as const;

export type NebulaI18nNamespace = (typeof NEBULA_I18N_NAMESPACES)[number];

export const NEBULA_DEFAULT_LOCALE: NebulaLocale = 'zh-CN';

/** 语言 → 命名空间 → 词条树，作为 i18next 的本地基线资源（运行期覆写按 ns 深合并进同一实例）。 */
export const nebulaI18nResources: Record<NebulaLocale, Record<NebulaI18nNamespace, object>> = {
  'zh-CN': zhCN,
  'en-US': enUS,
};

/**
 * 深拷贝一份基线资源。
 *
 * <p>i18next 的 `resources` 会被 ResourceStore 直接持有，`addResourceBundle(deep=true)`
 * 又会原地深合并到对应 namespace 对象上；若把 `nebulaI18nResources` 本体交给它，
 * 运行期覆写会污染基线，「基线原文」与「恢复基线」都会读到覆写后的值。
 * 因此初始化与恢复基线都必须传拷贝。</p>
 */
export function cloneI18nResource<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * 前端 i18next 实例。
 *
 * <p>关键约定：
 * - `keySeparator: '.'` 与既有词条结构（点分路径）保持一致；
 * - `parseMissingKeyHandler` 返回 key 本身，漏配即暴露，不做静默兜底；
 * - `interpolation.escapeValue = false`，React 侧已完成转义，文案里的 `{{var}}` 直接插值。</p>
 */
export const i18n = i18next.createInstance();

let initPromise: Promise<unknown> | null = null;

export function initNebulaI18n(locale: NebulaLocale = NEBULA_DEFAULT_LOCALE): Promise<unknown> {
  initPromise ??= i18n.init({
    resources: {
      'zh-CN': cloneI18nResource(nebulaI18nResources['zh-CN']),
      'en-US': cloneI18nResource(nebulaI18nResources['en-US']),
    },
    lng: locale,
    fallbackLng: NEBULA_DEFAULT_LOCALE,
    supportedLngs: Object.keys(nebulaI18nResources),
    defaultNS: 'common',
    ns: [...NEBULA_I18N_NAMESPACES],
    keySeparator: '.',
    // 缺 key 返回 key 本身（漏配信号），不做静默兜底
    parseMissingKeyHandler: (key) => key,
    interpolation: { escapeValue: false },
    returnNull: false,
    // 资源全部在内存里，同步初始化：入口可在首次渲染前完成，首屏不出现 key 闪烁。
    initAsync: false,
  });

  return initPromise;
}

// 模块加载即完成初始化，保证任何 `i18n.t` 调用点都早于首次渲染可用。
void initNebulaI18n();

/** key 首段不是已知命名空间时的归宿：裸 key 仍按原样返回（漏配信号），不抛错。 */
const FALLBACK_NAMESPACE: NebulaI18nNamespace = 'common';

function isNebulaNamespace(segment: string): segment is NebulaI18nNamespace {
  return (NEBULA_I18N_NAMESPACES as readonly string[]).includes(segment);
}

/**
 * 把「首段 = namespace」的点分 key 拆成 i18next 的 `ns:path` 形式。
 *
 * <p>这是结构事实（词表按模块分文件），集中在这一处，调用点无需感知 namespace。</p>
 */
export function toI18nKey(key: string): string {
  const separatorIndex = key.indexOf('.');
  if (separatorIndex <= 0) return key;

  const namespace = key.slice(0, separatorIndex);
  if (!isNebulaNamespace(namespace)) return `${FALLBACK_NAMESPACE}:${key}`;

  return `${namespace}:${key.slice(separatorIndex + 1)}`;
}

/**
 * 不经 React 的翻译入口：供工具函数与测试复用，按 ns 路由并支持 `{{var}}` 插值。
 *
 * <p>漏配时返回调用点传入的完整 key（`auth.roleManagement.title`），而不是被拆掉 ns 的路径，
 * 这样日志与界面里看到的就是可直接 grep 的原始 key。</p>
 */
export function translate(
  key: string,
  options?: Record<string, unknown> & { lng?: NebulaLocale },
): string {
  const nsKey = toI18nKey(key);
  if (!i18n.exists(nsKey, options as TOptions)) return key;
  return i18n.t(nsKey, options as TOptions) as string;
}

/** 切语言：i18next 实例与 locale-store 保持同步（antd / dayjs 由 nebula-provider 订阅联动）。 */
export async function changeNebulaLanguage(locale: NebulaLocale): Promise<void> {
  initNebulaI18n(locale);
  await i18n.changeLanguage(locale);
}
