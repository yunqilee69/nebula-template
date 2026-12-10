import {
  AUTH_ENDPOINTS,
  type LoginRecordPageReq,
  type LoginRecordResp,
  type OAuth2BindingListResp,
  type PageResp,
  type ProfileResp,
} from '../../../packages/client-sdk/index.ts';
import { translate } from '../i18n/index.ts';
import type { RequestConfig } from '../request/types.ts';

/**
 * 个人资料 / 第三方账号绑定 / 登录记录服务。
 *
 * <p>三个接口都需要登录态，token 由 `createRequestClient` 统一注入。
 * 绑定与解绑依赖浏览器 OAuth 回调，移动端当前只展示绑定状态；
 * 需要管理绑定时使用 Web 端个人中心。</p>
 */

export interface ProfileServiceDeps {
  request: <T>(config: RequestConfig) => Promise<T>;
}

export interface ProfileService {
  /** 当前用户资料。 */
  getProfile(): Promise<ProfileResp>;
  /** 所有可用第三方 Provider 及其绑定状态。 */
  listOAuth2Bindings(): Promise<OAuth2BindingListResp>;
  /** 当前用户登录记录分页。 */
  pageLoginRecords(pageNum: number, pageSize: number): Promise<PageResp<LoginRecordResp>>;
}

/**
 * 服务端枚举值 → 词表 key。
 *
 * <p>「登录方式」「登录结果」「客户端类型」都是<b>跨端通用状态</b>，key 落在
 * `common.*`（与 web 同一套词条，管理员覆写一次两端同时生效）；
 * 账号状态与绑定状态是移动端个人中心的展示口径，落在 `mobile.profile.*`。</p>
 *
 * <p>未知枚举值不猜文案，原样返回服务端值（便于定位服务端新增了没登记的类型）。</p>
 */
export const LOGIN_TYPE_LABEL_KEYS: Record<string, string> = {
  PASSWORD: 'common.loginType.password',
  PHONE: 'common.loginType.phone',
  EMAIL: 'common.loginType.email',
  OAUTH2: 'common.loginType.oauth2',
};

export const LOGIN_RESULT_LABEL_KEYS: Record<string, string> = {
  SUCCESS: 'common.loginResult.success',
  FAILED: 'common.loginResult.failed',
};

export const CLIENT_TYPE_LABEL_KEYS: Record<string, string> = {
  WEB: 'common.clientType.web',
  H5: 'common.clientType.h5',
  MP_WEIXIN: 'common.clientType.mpWeixin',
  MP_ALIPAY: 'common.clientType.mpAlipay',
  APP: 'common.clientType.app',
  API: 'common.clientType.api',
  UNKNOWN: 'common.clientType.unknown',
};

export function formatLoginType(value?: string): string {
  if (!value) return '-';
  const key = LOGIN_TYPE_LABEL_KEYS[value];
  return key ? translate(key) : value;
}

export function formatLoginResult(value?: string): string {
  if (!value) return '-';
  const key = LOGIN_RESULT_LABEL_KEYS[value];
  return key ? translate(key) : value;
}

export function formatClientType(value?: string): string {
  if (!value) return '-';
  const key = CLIENT_TYPE_LABEL_KEYS[value];
  return key ? translate(key) : value;
}

export function formatAccountStatus(status?: number): string {
  if (status === 1) return translate('mobile.profile.accountStatus.normal');
  if (status === 0) return translate('mobile.profile.accountStatus.disabled');
  return '-';
}

export function formatBindingStatus(bound?: boolean): string {
  return translate(bound ? 'mobile.profile.binding.linked' : 'mobile.profile.binding.unlinked');
}

/** 后端 `LocalDateTime` 序列化为 `2026-01-01T10:00:00`，展示时换成空格。 */
export function formatDateTime(value?: string): string {
  if (!value) return '-';
  return value.replace('T', ' ');
}

export function createProfileService(deps: ProfileServiceDeps): ProfileService {
  return {
    getProfile() {
      return deps.request<ProfileResp>({
        method: 'GET',
        url: AUTH_ENDPOINTS.profile,
      });
    },

    listOAuth2Bindings() {
      return deps.request<OAuth2BindingListResp>({
        method: 'GET',
        url: AUTH_ENDPOINTS.oauth2Bindings,
      });
    },

    pageLoginRecords(pageNum, pageSize) {
      const body: LoginRecordPageReq = { pageNum, pageSize };
      return deps.request<PageResp<LoginRecordResp>>({
        method: 'POST',
        url: AUTH_ENDPOINTS.loginRecordsPage,
        data: body,
      });
    },
  };
}
