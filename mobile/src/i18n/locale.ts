/**
 * 语言解析与 `Accept-Language` 构造。
 *
 * <p>本文件是「语言」相关纯函数的唯一出口：解析服务端下发的语言、构造请求头。
 * 当前生效语言由 i18n 层（`language.ts`）维护，<b>不允许</b>其它模块自己拼语言字符串
 * 或另存一份语言状态。</p>
 */
import type { FrontendInitResp } from '../../../packages/client-sdk/index.ts';
import { DEFAULT_MOBILE_LOCALE, getCurrentLocale } from './language.ts';
import type { MobileLocale } from './types.ts';

/** 国际化默认语言（保留旧名，与 `DEFAULT_MOBILE_LOCALE` 同源）。 */
export const DEFAULT_LOCALE = DEFAULT_MOBILE_LOCALE;

/**
 * 解析 init 下发的语言（原始标签，不做支持性校验）。
 *
 * <p>优先级：用户偏好 `defaultPreference.localeTag` > 平台默认 `frontendConfig.defaultLocale`
 * > 内置默认。需要「可渲染」的语言请用 `resolveEffectiveLocale`（会回退到有词表的语言）。</p>
 */
export function resolveLocale(init: FrontendInitResp | null | undefined): string {
  return (
    init?.defaultPreference?.localeTag ??
    init?.frontendConfig?.defaultLocale ??
    DEFAULT_MOBILE_LOCALE
  );
}

/**
 * 构造 `Accept-Language`；服务端按此返回国际化 message。
 *
 * <p>不传参数时取 i18n 层维护的当前生效语言——这是「后端 message 语言与界面语言一致」
 * 的唯一保证点：请求层不自己猜语言，只调用这里。</p>
 */
export function buildAcceptLanguage(locale?: string): string {
  const normalized = (locale ?? getCurrentLocale()).trim() || DEFAULT_MOBILE_LOCALE;
  const [language] = normalized.split('-');
  if (!language || language === normalized) return normalized;
  return `${normalized},${language}`;
}

/** 当前生效语言对应的 `Accept-Language`（请求层默认值）。 */
export function resolveAcceptLanguage(): string {
  return buildAcceptLanguage(getCurrentLocale());
}

/** 语言标签是否是移动端可渲染的语言（有基线词表）。 */
export function isSupportedLocale(locale: string | null | undefined): locale is MobileLocale {
  return locale === 'zh-CN' || locale === 'en-US';
}
