/**
 * 组件取文案的统一入口：`const { t, locale, setLocale } = useI18n()`。
 *
 * <p>约束（验收 `usei18n-t-key-opts-language-i18n`）：</p>
 * <ul>
 *   <li>组件只通过这里拿文案与语言，<b>不</b>自己读写语言字符串；</li>
 *   <li>语言变化（以及运行期套用覆写）会让订阅者重渲染，
 *       组件无需手动刷新，`t` 的函数身份也随之更新（可直接进 `useMemo`/`useEffect` 依赖）；</li>
 *   <li>`t(key, opts?)` 与 i18next 同形：首段路由 namespace、支持 `{{var}}` 插值、
 *       缺 key 返回 key。</li>
 * </ul>
 */
import { useCallback, useSyncExternalStore } from 'react';
import {
  getCurrentLocale,
  getLocaleRevision,
  subscribeI18n,
} from './language.ts';
import { setMobileLocale, translate } from './index.ts';
import type { MobileMessageKey, MobileLocale } from './types.ts';

/** 插值参数：`t('common.pagination.total', { total: 12 })` 对应词条 `共 {{total}} 条`。 */
export type I18nOptions = Record<string, unknown> & { lng?: MobileLocale };

export type TranslateFn = (key: MobileMessageKey | string, options?: I18nOptions) => string;

export interface UseI18nResult {
  /** 当前生效语言（只在 i18n 层维护，组件只读）。 */
  locale: MobileLocale;
  /** 取文案：首段路由 namespace + `{{var}}` 插值 + 缺 key 返回 key。 */
  t: TranslateFn;
  /** 切换语言（写缓存 + 切 i18next）；返回实际生效语言。 */
  setLocale: (locale: string) => Promise<MobileLocale>;
  /** 文案版本号，便于把「文案变了」作为依赖项。 */
  revision: number;
}

export function translateWithLocaleSnapshot(
  locale: MobileLocale,
  revision: number,
  key: MobileMessageKey | string,
  options?: I18nOptions,
): string {
  const currentLocale = getLocaleRevision() === revision ? locale : getCurrentLocale();
  if (options?.lng !== undefined) return translate(key, options);
  return translate(key, { ...options, lng: currentLocale });
}

export function useI18n(): UseI18nResult {
  // 语言变化 / 覆写套用都会 +1，因此订阅的是 revision 而不是语言字符串
  const revision = useSyncExternalStore(subscribeI18n, getLocaleRevision, getLocaleRevision);
  const locale = getCurrentLocale();

  const t = useCallback<TranslateFn>(
    (key, options) => translateWithLocaleSnapshot(locale, revision, key, options),
    [locale, revision],
  );

  return { locale, t, setLocale: setMobileLocale, revision };
}
