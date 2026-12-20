import { request } from '@/request/request';
import { applyI18nOverridesFromInit } from '@/i18n/overrides';
import { cacheUploadPolicyFromInit } from '@/stores/upload-policy-store';
import type {
  AuthInitResp,
  FrontendInitResp,
  LoginReq,
  LoginResp,
  RegisterReq,
  PhoneLoginReq,
  EmailLoginReq,
  ForgotPasswordChangeReq,
  ForgotPasswordSendCodeReq,
  ForgotPasswordVerifyCodeReq,
  ForgotPasswordVerifyCodeResp,
  SendPhoneCodeReq,
  SendEmailCodeReq,
  RefreshTokenReq,
  CurrentUserResp,
  GitHubCallbackReq,
  GitHubCallbackResp,
  GitHubLoginStatusResp,
  GitHubRedirectPrepareReq,
  GitHubRedirectPrepareResp,
  WechatWebCallbackReq,
  WechatWebCallbackResp,
  WechatWebClaimTokenReq,
  WechatWebPrepareReq,
  WechatWebPrepareResp,
  WechatWebStatusResp,
  UnifiedLoginReq,
  ContinueTenantSelectionReq,
  SendPersonPhoneCodeReq,
  SendPersonEmailCodeReq,
  PersonPhoneLoginReq,
  PersonEmailLoginReq,
} from '@/types/auth';

export interface AuthService {
  getInit: () => Promise<FrontendInitResp>;
  getAuthConfig: () => Promise<AuthInitResp>;
  login: (data: LoginReq) => Promise<LoginResp>;
  personLogin: (data: LoginReq) => Promise<LoginResp>;
  phoneLogin: (data: PhoneLoginReq) => Promise<LoginResp>;
  emailLogin: (data: EmailLoginReq) => Promise<LoginResp>;
  unifiedLogin?: (data: UnifiedLoginReq) => Promise<LoginResp>;
  continueTenantSelection?: (data: ContinueTenantSelectionReq) => Promise<LoginResp>;
  personPhoneLogin?: (data: PersonPhoneLoginReq) => Promise<LoginResp>;
  personEmailLogin?: (data: PersonEmailLoginReq) => Promise<LoginResp>;
  register: (data: RegisterReq) => Promise<string>;
  sendPersonPhoneCode?: (data: SendPersonPhoneCodeReq) => Promise<void>;
  sendPersonEmailCode?: (data: SendPersonEmailCodeReq) => Promise<void>;
  sendPhoneCode: (data: SendPhoneCodeReq) => Promise<void>;
  sendEmailCode: (data: SendEmailCodeReq) => Promise<void>;
  sendForgotPasswordCode: (data: ForgotPasswordSendCodeReq) => Promise<void>;
  verifyForgotPasswordCode: (data: ForgotPasswordVerifyCodeReq) => Promise<ForgotPasswordVerifyCodeResp>;
  changeForgottenPassword: (data: ForgotPasswordChangeReq) => Promise<LoginResp>;
  refreshToken: (data: RefreshTokenReq) => Promise<LoginResp>;
  logout: () => Promise<void>;
  getCurrentUser: () => Promise<CurrentUserResp>;
  prepareGitHubRedirect: (data: GitHubRedirectPrepareReq) => Promise<GitHubRedirectPrepareResp>;
  getGitHubLoginStatus: (loginId: string) => Promise<GitHubLoginStatusResp>;
  completeGitHubRedirectCallback: (data: GitHubCallbackReq) => Promise<GitHubCallbackResp>;
  prepareWechatWebRedirect: (data: WechatWebPrepareReq) => Promise<WechatWebPrepareResp>;
  getWechatWebLoginStatus: (loginId: string) => Promise<WechatWebStatusResp>;
  completeWechatWebCallback: (data: WechatWebCallbackReq) => Promise<WechatWebCallbackResp>;
  claimWechatWebToken: (data: WechatWebClaimTokenReq) => Promise<LoginResp>;
}

export const authService: AuthService = {
  getInit: async () => {
    const resp = await request<FrontendInitResp>({
      method: 'GET',
      url: '/api/frontend/init',
      // 无法解析企业时后端返回 auth.19001 或 auth.19002，登录页自行渲染企业码输入，不弹全局提示。
      _nebulaSilent: true,
    });
    // init 响应同时携带上传策略，顺手写入缓存，后续上传无需再请求该端点
    cacheUploadPolicyFromInit(resp);
    // 前端界面文案覆写同样只随 init 下发：版本变化才按 namespace 深合并并回写 localStorage 缓存。
    // 登录、登出、切换语言、切换租户都复用这条 init 调用链，故不需要任何 i18n 专属请求。
    applyI18nOverridesFromInit(resp?.i18n);
    return resp;
  },

  getAuthConfig: async () => {
    const resp = await authService.getInit();
    return resp.loginConfig ?? {};
  },

  login: (data: LoginReq) =>
    request<LoginResp>({
      method: 'POST',
      url: '/api/auth/login',
      data,
    }),

  personLogin: (data: LoginReq) =>
    request<LoginResp>({
      method: 'POST',
      url: '/api/auth/person-login',
      data,
    }),

  phoneLogin: (data: PhoneLoginReq) =>
    request<LoginResp>({
      method: 'POST',
      url: '/api/auth/phone-login',
      data,
    }),

  emailLogin: (data: EmailLoginReq) =>
    request<LoginResp>({
      method: 'POST',
      url: '/api/auth/email-login',
      data,
    }),

  unifiedLogin: (data: UnifiedLoginReq) =>
    request<LoginResp>({
      method: 'POST',
      url: '/api/auth/unified-login',
      data,
      _nebulaAnonymous: true,
      _nebulaSkipAuthRefresh: true,
    }),

  continueTenantSelection: (data: ContinueTenantSelectionReq) =>
    request<LoginResp>({
      method: 'POST',
      url: '/api/auth/tenant-selection/continue',
      data,
      _nebulaAnonymous: true,
      _nebulaSkipAuthRefresh: true,
    }),

  personPhoneLogin: (data: PersonPhoneLoginReq) =>
    request<LoginResp>({
      method: 'POST',
      url: '/api/auth/person/phone-login',
      data,
      _nebulaAnonymous: true,
      _nebulaKeepTenantCode: true,
      _nebulaSkipAuthRefresh: true,
    }),

  personEmailLogin: (data: PersonEmailLoginReq) =>
    request<LoginResp>({
      method: 'POST',
      url: '/api/auth/person/email-login',
      data,
      _nebulaAnonymous: true,
      _nebulaKeepTenantCode: true,
      _nebulaSkipAuthRefresh: true,
    }),

  register: (data: RegisterReq) =>
    request<string>({
      method: 'POST',
      url: '/api/auth/register',
      data,
      _nebulaAnonymous: true,
      _nebulaKeepTenantCode: true,
      _nebulaSkipAuthRefresh: true,
    }),

  sendPersonPhoneCode: (data: SendPersonPhoneCodeReq) =>
      request<void>({
      method: 'POST',
      url: '/api/auth/person/send-phone-code',
      data,
      _nebulaAnonymous: true,
      _nebulaKeepTenantCode: true,
      _nebulaSkipAuthRefresh: true,
    }),

  sendPersonEmailCode: (data: SendPersonEmailCodeReq) =>
    request<void>({
      method: 'POST',
      url: '/api/auth/person/send-email-code',
      data,
      _nebulaAnonymous: true,
      _nebulaKeepTenantCode: true,
      _nebulaSkipAuthRefresh: true,
    }),

  sendPhoneCode: (data: SendPhoneCodeReq) =>
    request<void>({
      method: 'POST',
      url: '/api/auth/send-phone-code',
      data,
    }),

  sendEmailCode: (data: SendEmailCodeReq) =>
    request<void>({
      method: 'POST',
      url: '/api/auth/send-email-code',
      data,
    }),

  sendForgotPasswordCode: (data: ForgotPasswordSendCodeReq) =>
    request<void>({
      method: 'POST',
      url: '/api/auth/forgot-password/send-code',
      data,
    }),

  verifyForgotPasswordCode: (data: ForgotPasswordVerifyCodeReq) =>
    request<ForgotPasswordVerifyCodeResp>({
      method: 'POST',
      url: '/api/auth/forgot-password/verify-code',
      data,
    }),

  changeForgottenPassword: (data: ForgotPasswordChangeReq) =>
    request<LoginResp>({
      method: 'POST',
      url: '/api/auth/forgot-password/change',
      data,
    }),

  refreshToken: (data: RefreshTokenReq) =>
    request<LoginResp>({
      method: 'POST',
      url: '/api/auth/refresh',
      data,
      _nebulaSkipAuthRefresh: true,
    }),

  logout: () =>
    request<void>({
      method: 'POST',
      url: '/api/auth/logout',
    }),

  getCurrentUser: () =>
    request<CurrentUserResp>({
      method: 'GET',
      url: '/api/auth/current-user',
    }),

  prepareGitHubRedirect: (data: GitHubRedirectPrepareReq) =>
    request<GitHubRedirectPrepareResp>({
      method: 'POST',
      url: '/api/auth/github/redirect/prepare',
      data,
    }),

  getGitHubLoginStatus: (loginId: string) =>
    request<GitHubLoginStatusResp>({
      method: 'GET',
      url: '/api/auth/github/status',
      params: { loginId },
    }),

  completeGitHubRedirectCallback: (data: GitHubCallbackReq) =>
    request<GitHubCallbackResp>({
      method: 'POST',
      url: '/api/auth/github/redirect/callback',
      data,
    }),

  prepareWechatWebRedirect: (data: WechatWebPrepareReq) =>
    request<WechatWebPrepareResp>({
      method: 'POST',
      url: '/api/auth/wechat/web/redirect/prepare',
      data,
    }),

  getWechatWebLoginStatus: (loginId: string) =>
    request<WechatWebStatusResp>({
      method: 'GET',
      url: '/api/auth/wechat/web/status',
      params: { loginId },
    }),

  completeWechatWebCallback: (data: WechatWebCallbackReq) =>
    request<WechatWebCallbackResp>({
      method: 'POST',
      url: '/api/auth/wechat/web/callback',
      data,
    }),

  claimWechatWebToken: (data: WechatWebClaimTokenReq) =>
    request<LoginResp>({
      method: 'POST',
      url: '/api/auth/wechat/web/redirect/callback',
      data,
    }),
};
