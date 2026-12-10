/**
 * 启动引导与 i18n 层的衔接（纯逻辑，便于单测）。
 *
 * <p>两个时机，各一个函数：</p>
 * <ul>
 *   <li>{@code startMobileI18n}：渲染首屏之前，同步套用本地缓存（上次语言 + 覆写快照），
 *       避免「基线 → 覆写」的二次跳变；</li>
 *   <li>{@code applyInitI18n}：`GET /api/frontend/init` 返回之后（启动与登录后各一次），
 *       用服务端权威语言校正界面语言，并按 version 比对决定是否合并覆写。</li>
 * </ul>
 *
 * <p>两处都<b>不发任何 i18n 请求</b>：覆写搭 init 的车到达，符合
 * 「不单独请求 i18n 接口、不引入 SSE/WebSocket/轮询」的约束。</p>
 */
import type { FrontendInitResp } from '../../../packages/client-sdk/index.ts';
import { getCurrentLocale, restoreCachedLocale } from '../i18n/language.ts';
import { resolveEffectiveLocale, setMobileLocale } from '../i18n/index.ts';
import type { MobileLocale } from '../i18n/types.ts';
import { applyCachedI18nOverrides, syncI18nOverridesFromInit } from '../i18n/overrides.ts';
import type { I18nOverridesOptions, I18nOverridesSyncResult } from '../i18n/overrides.ts';

/** 首屏套用结果。 */
export interface StartI18nResult {
  /** 当前生效语言（缓存值或默认值）。 */
  locale: MobileLocale;
  /** 是否套用了缓存的覆写快照。 */
  cachedOverridesApplied: boolean;
}

let started = false;

/**
 * 首屏之前调用：恢复上次语言并同步套用覆写缓存。
 *
 * <p>幂等：重复调用不会反复覆盖运行期已合并的覆写。</p>
 */
export function startMobileI18n(
  options: I18nOverridesOptions = {},
): StartI18nResult {
  if (started) {
    // 后续 bootstrap（登录后 / 重试）不再重复套用缓存：覆写由 init 的 version 比对负责
    return { locale: getCurrentLocale(), cachedOverridesApplied: false };
  }
  restoreCachedLocale(options.storage);
  started = true;

  const locale = getCurrentLocale();
  const cachedOverridesApplied = applyCachedI18nOverrides(locale, options);
  return { locale, cachedOverridesApplied };
}

/** init 到达后的应用结果。 */
export interface InitI18nResult {
  /** 服务端权威语言（已回退到有词表的语言）。 */
  locale: MobileLocale;
  /** 覆写比对结果（`absent` 表示旧后端没下发 i18n 字段）。 */
  overrides: I18nOverridesSyncResult;
}

/**
 * init 到达后调用：校正语言 + 按 version 合并/跳过覆写。
 *
 * <p>语言以服务端为准（用户偏好 > 平台默认 > 内置默认）：换设备、换租户、
 * 在设置页改过语言后重启，都靠这一步回到用户真实偏好。</p>
 */
export async function applyInitI18n(
  init: FrontendInitResp | null | undefined,
  options: I18nOverridesOptions = {},
): Promise<InitI18nResult> {
  const locale = await setMobileLocale(resolveEffectiveLocale(init));
  const overrides = syncI18nOverridesFromInit(init, { ...options, locale });
  return { locale, overrides };
}

/** 仅供测试：复位「已启动」标记。 */
export function resetMobileI18nStartupForTest(): void {
  started = false;
}
