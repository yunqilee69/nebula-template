/**
 * 语言设置入口的纯逻辑（页面只负责渲染与收集点击）。
 *
 * <p>三段职责：</p>
 * <ol>
 *   <li><b>选项来源</b>：只读平台下发的 `frontend.locale-options`（init 响应里的
 *       `frontendConfig.localeOptions`），移动端不自己造语言清单；</li>
 *   <li><b>切换</b>：调用 `PUT /api/frontend/preferences/locale`（服务端持久化用户偏好），
 *       成功后才 `changeLanguage`，并重新应用本地缓存覆写；重启 App 时 init 会带回
 *       这条偏好，因此语言得以保持；</li>
 *   <li><b>失败</b>：接口失败不切语言、不改状态，把错误抛给页面展示（避免「界面变了但服务端没存」）。</li>
 * </ol>
 */
import type { FrontendInitResp } from '../../../packages/client-sdk/index.ts';
import { MOBILE_LOCALE_LABEL_KEYS, getCurrentLocale, normalizeLocale } from '../i18n/language.ts';
import { setMobileLocale, translate } from '../i18n/index.ts';
import { reapplyCachedI18nOverrides } from '../i18n/overrides.ts';
import type { MobileLocale } from '../i18n/types.ts';
import { resolveLocale } from '../i18n/locale.ts';
import type { RequestConfig } from '../request/types.ts';

/**
 * 切换语言偏好端点。
 *
 * <p>后端：`PUT /api/frontend/preferences/locale`，body `{ localeTag }`，
 * 返回 `FrontendPreferenceResp`（`packages/client-sdk` 的 `FRONTEND_ENDPOINTS` 暂未收录，
 * SDK 不在本工单写域内，故在此登记常量，避免魔法字符串散落页面）。</p>
 */
export const FRONTEND_LOCALE_PREFERENCE_ENDPOINT = '/api/frontend/preferences/locale';

/** 语言选项（下拉/列表项）。 */
export interface LocaleOption {
  /** 语言标签（`zh-CN` / `en-US`）。 */
  value: MobileLocale;
  /** 展示名，取自 `common.languageZh` / `common.languageEn`。 */
  label: string;
  /** 是否为当前生效语言。 */
  selected: boolean;
}

/**
 * 读取平台可选语言（`frontend.locale-options`）。
 *
 * <p>只保留移动端<b>有基线词表</b>的语言——平台如果放开了 `ja-JP` 但 App 没有日语词表，
 * 切过去只会看到一堆 key，所以这里做交集；交集为空时回退到「默认语言 + 当前语言」，
 * 保证入口永远有可选项。</p>
 */
export function resolveLocaleOptions(
  init: FrontendInitResp | null | undefined,
  currentLocale: MobileLocale = getCurrentLocale(),
): MobileLocale[] {
  const declared = init?.frontendConfig?.localeOptions ?? [];
  const supported: MobileLocale[] = [];
  for (const raw of declared) {
    const locale = normalizeLocale(raw);
    if (locale && !supported.includes(locale)) supported.push(locale);
  }
  if (supported.length > 0) return supported;

  const fallback = normalizeLocale(init?.frontendConfig?.defaultLocale)
    ?? normalizeLocale(expectedDefault(init))
    ?? currentLocale;
  return fallback && fallback !== currentLocale ? [fallback, currentLocale] : [currentLocale];
}

/** 服务端偏好的语言（用户上次的选择）。 */
function expectedDefault(init: FrontendInitResp | null | undefined): string | null {
  return init?.defaultPreference?.localeTag ?? null;
}

/** 语言标签的展示名：走 i18n 层登记的 `common.language*` 词条。 */
export function localeOptionLabel(locale: MobileLocale): string {
  const key = MOBILE_LOCALE_LABEL_KEYS[locale];
  return key ? translate(key) : locale;
}

/** 构造渲染用的语言选项列表（当前语言标记为 selected）。 */
export function buildLocaleOptions(
  init: FrontendInitResp | null | undefined,
  currentLocale: MobileLocale = getCurrentLocale(),
): LocaleOption[] {
  return resolveLocaleOptions(init, currentLocale).map((locale) => ({
    value: locale,
    label: localeOptionLabel(locale),
    selected: locale === currentLocale,
  }));
}

/** 平台是否提供该语言（切换前的白名单校验）。 */
export function isLocaleAvailable(
  localeTag: string,
  init: FrontendInitResp | null | undefined,
): boolean {
  const locale = normalizeLocale(localeTag);
  if (!locale) return false;
  return resolveLocaleOptions(init).includes(locale);
}

/** 页面注入的依赖（测试可替换，生产由组合根注入）。 */
export interface SwitchLocaleDeps {
  /** 请求函数（与其它服务一致：只依赖 `request(config)` 这个能力）。 */
  request: <T>(config: RequestConfig) => Promise<T>;
  /** 平台下发的 init（校验可选语言用）；未知时传 `null` 表示不做白名单校验。 */
  init?: FrontendInitResp | null;
  /** 语言切换实现，默认走 i18n 层。 */
  setLocale?: (locale: string) => Promise<MobileLocale>;
  /** 切换后重新应用缓存覆写，默认走覆写模块。 */
  reapplyOverrides?: (locale: MobileLocale) => boolean;
}

/** 切换失败的错误码：`unsupported` = 不在平台可选语言内，`request-failed` = 接口失败。 */
export type LocaleSwitchErrorCode = 'unsupported' | 'request-failed';

/** 切换失败时的错误：错误码便于页面区分「不在可选语言内」与「接口失败」。 */
export interface LocaleSwitchError {
  readonly code: LocaleSwitchErrorCode;
  readonly cause?: unknown;
}

// 不用「构造函数参数属性」：`node --test` 的 strip-only TS 模式不支持该语法
export class LocaleSwitchError extends Error {
  constructor(code: LocaleSwitchErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = 'LocaleSwitchError';
    const self = this as { code?: LocaleSwitchErrorCode; cause?: unknown };
    self.code = code;
    if (cause !== undefined) self.cause = cause;
  }
}

/**
 * 切换语言：校验 → `PUT /api/frontend/preferences/locale` → `changeLanguage` → 重新套用缓存覆写。
 *
 * @returns 实际生效语言。
 * @throws LocaleSwitchError 语言不在平台清单内（`unsupported`）或接口失败（`request-failed`）。
 */
export async function switchLocale(
  localeTag: string,
  deps: SwitchLocaleDeps,
): Promise<MobileLocale> {
  const locale = normalizeLocale(localeTag);
  // init 未知（旧后端/init 失败）时不做白名单校验：宁可让用户试，也不要因为拿不到配置就禁用入口
  const allowList = deps.init == null ? null : resolveLocaleOptions(deps.init);
  if (!locale || (allowList && !allowList.includes(locale))) {
    throw new LocaleSwitchError('unsupported', translate('mobile.settings.unsupportedLocale'));
  }

  try {
    await deps.request({
      method: 'PUT',
      url: FRONTEND_LOCALE_PREFERENCE_ENDPOINT,
      data: { localeTag: locale },
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new LocaleSwitchError(
      'request-failed',
      translate('mobile.settings.languageSwitchFailed', { reason }),
      error,
    );
  }

  const effective = await (deps.setLocale ?? setMobileLocale)(locale);
  // 切语言后缓存里的覆写快照属于「上一个语言」，要按新语言重新套用一次
  (deps.reapplyOverrides ?? reapplyCachedI18nOverrides)(effective);
  return effective;
}

/** 语言切换成功后的提示文案（`已切换为 中文`）。 */
export function buildLocaleSwitchedMessage(locale: MobileLocale): string {
  return translate('mobile.settings.languageSwitched', { language: localeOptionLabel(locale) });
}

/** 服务端 init 下发的当前偏好语言（页面初始化时用来定位「当前语言」）。 */
export function resolvePreferredLocale(
  init: FrontendInitResp | null | undefined,
): string {
  return resolveLocale(init);
}
