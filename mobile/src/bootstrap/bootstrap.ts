import type {
  CurrentUserResp,
  FrontendInitResp,
  FrontendPushInitResp,
  MenuTreeResp,
} from '../../../packages/client-sdk/index.ts';
import { createFallbackInit, mergeInitWithDefaults } from './init-defaults.ts';
import { applyInitI18n, startMobileI18n } from './i18n-bridge.ts';
import type { InitI18nResult } from './i18n-bridge.ts';

/** 启动引导依赖（由 App 壳注入真实实现，便于测试）。 */
export interface BootstrapDeps {
  /** 拉取 `GET /api/frontend/init`（匿名可调，带 platform/channel）。 */
  fetchInit: () => Promise<FrontendInitResp>;
  /** 拉取 `GET /api/auth/current-user`（含权限码与菜单）。 */
  fetchCurrentUser: () => Promise<CurrentUserResp>;
  /** init 失败时的观测回调（上报诊断），不影响兜底流程。 */
  onInitFallback?: (error: unknown) => void;
  /**
   * init 到达后的 i18n 应用钩子（语言校正 + 覆写按 version 合并）。
   *
   * <p>默认接移动端 i18n 层；测试可注入假实现。钩子抛错<b>不得</b>影响引导
   * （文案层出问题也要能进主界面）。</p>
   */
  applyI18n?: (init: FrontendInitResp) => void | Promise<void>;
}

/** 启动引导结果。 */
export interface BootstrapResult {
  init: FrontendInitResp;
  /** init 是否走了兜底（true 表示拉取失败，UI 应允许重试）。 */
  initFromFallback: boolean;
  currentUser: CurrentUserResp;
  permissionCodes: readonly string[];
  roleCodes: readonly string[];
  menuTree: readonly MenuTreeResp[];
  /**
   * 服务端下发的推送初始化配置（透传自 init，缺省表示不初始化任何推送 SDK）。
   * 供推送 SDK 初始化流程消费。
   */
  push?: FrontendPushInitResp;
  /** init 触发的 i18n 应用结果（语言 + 覆写比对）；init 走兜底时为 `undefined`。 */
  i18n?: InitI18nResult;
}

/**
 * 启动引导：先 init（拿登录开关/上传策略/默认主题），再拉 current-user（拿权限码与菜单）。
 *
 * <p>语义（功能说明书 §7.1 / §7.3）：
 * <ul>
 *   <li>两步都完成才视为引导完成，调用方才渲染主界面；</li>
 *   <li>init 失败<b>不白屏</b>：用兜底默认值继续，标记 `initFromFallback`；</li>
 *   <li>current-user 失败<b>直接抛出</b>（token 未过期时视为网络问题，由调用方重试，而不是登出）。</li>
 * </ul></p>
 */
export async function runBootstrap(deps: BootstrapDeps): Promise<BootstrapResult> {
  // 首屏之前先把上次的语言与覆写快照（本地缓存）同步套用，避免二次跳变
  startMobileI18n();

  let init: FrontendInitResp;
  let initFromFallback = false;

  try {
    init = mergeInitWithDefaults(await deps.fetchInit());
  } catch (error) {
    initFromFallback = true;
    deps.onInitFallback?.(error);
    init = createFallbackInit();
  }

  // 语言与覆写跟随 init（启动与登录后各一次），不新增任何请求
  const i18nResult = initFromFallback
    ? undefined
    : await applyInitI18nSafely(deps, init);

  const currentUser = await deps.fetchCurrentUser();

  return {
    init,
    initFromFallback,
    currentUser,
    permissionCodes: currentUser.permissionCodeList ?? [],
    roleCodes: currentUser.roleCodeList ?? [],
    menuTree: currentUser.menuList ?? [],
    push: init.push,
    ...(i18nResult ? { i18n: i18nResult } : {}),
  };
}

/**
 * 应用 init 的 i18n 副作用：失败只降级为「界面用基线」，不影响引导流程。
 *
 * <p>典型失败场景：i18next 初始化异常、存储实现抛错；此时语言回退默认、覆写不合并。</p>
 */
async function applyInitI18nSafely(
  deps: BootstrapDeps,
  init: FrontendInitResp,
): Promise<InitI18nResult | undefined> {
  try {
    if (deps.applyI18n) {
      // 注入的钩子只负责副作用，不返回比对结果
      await deps.applyI18n(init);
      return undefined;
    }
    return await applyInitI18n(init);
  } catch {
    // 文案层失败不阻塞引导：语言回退默认、覆写保持基线/缓存
    return undefined;
  }
}
