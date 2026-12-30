import type { ReactNode } from 'react';
import type { AuthService } from '@/api/auth';
import type { BackendMenuItem } from '@/route/types';
import type { TenantBranding } from '@/types/tenant-profile';
import type { FrontendI18nOverrides } from '@/types/i18n';

export interface CurrentUser {
  id: string;
  name: string;
  username?: string;
  sessionType?: string;
  authenticationScope?: string;
  loginType?: string;
  avatar?: string;
  avatarPreview?: string;
  tenantId?: string;
  tenantCode?: string;
  tenantName?: string;
  personId?: string;
  platformAdmin?: boolean;
  roles: string[];
  permissions: string[];
  organizations?: Organization[];
  currentOrganizationId?: string;
  menuList?: BackendMenuItem[];
  preferences?: UserPreferences;
}

export interface Organization {
  id: string;
  name: string;
  code?: string;
}

export interface UserPreferences {
  themeMode?: 'light' | 'dark';
  compactMode?: boolean;
}

export interface AuthAdapter {
  getCurrentUser: () => Promise<CurrentUser | null>;
  onUnauthorized?: () => void;
}

export interface NebulaLoginBadgeContextValue {
  loginPath: string;
  registerPath: string;
  defaultLoginMethods: BuiltInLoginMethodKey[];
  extraLoginBadges: NebulaExtraLoginBadge[];
  authService?: AuthService;
  onLoginSuccess?: (response: LoginResp | GitHubLoginStatusResp) => void | Promise<void>;
  onLogoutSuccess?: () => void | Promise<void>;
  onRegisterSuccess?: () => void | Promise<void>;
}

export interface NebulaExtraLoginBadgeRenderContext {
  onSuccess: (response?: LoginResp | GitHubLoginStatusResp) => void | Promise<void>;
  loginBadge: NebulaLoginBadgeContextValue;
}

export interface NebulaExtraLoginBadge {
  key: string;
  label: string;
  render: (ctx: NebulaExtraLoginBadgeRenderContext) => ReactNode;
}

export interface LoginBadgeOptions {
  loginPath?: string;
  registerPath?: string;
  defaultLoginMethods?: BuiltInLoginMethodKey[];
  extraLoginBadges?: NebulaExtraLoginBadge[];
  authService?: AuthService;
  onLoginSuccess?: (response: LoginResp | GitHubLoginStatusResp) => void | Promise<void>;
  onLogoutSuccess?: () => void | Promise<void>;
  onRegisterSuccess?: () => void | Promise<void>;
}

export interface ApiResult<T> {
  code: string;
  message: string;
  data: T;
}

export interface AuthInitResp {
  lockedTenantCode?: string;
  /** 多租户模式：额外提供独立的平台账号登录方式 */
  tenantEnabled?: boolean;
  usernameEnabled?: boolean;
  phoneEnabled?: boolean;
  emailEnabled?: boolean;
  usernameRegisterAllowed?: boolean;
  usernamePasswordMinLength?: number;
  usernamePasswordMaxLength?: number;
  phoneRegisterAllowed?: boolean;
  phoneCodeExpireMinutes?: number;
  phoneSendIntervalSeconds?: number;
  emailRegisterAllowed?: boolean;
  emailCodeExpireMinutes?: number;
  emailSendIntervalSeconds?: number;
  oauth2Enabled?: boolean;
  oauth2RegisterAllowed?: boolean;
  githubEnabled?: boolean;
  /** 微信提供商级开关，覆盖网站应用与小程序两个渠道 */
  wechatEnabled?: boolean;
  /** 网站应用渠道是否可用：浏览器扫码登录入口按此展示 */
  wechatWebEnabled?: boolean;
  /** 小程序渠道是否可用 */
  wechatMiniEnabled?: boolean;
  /** 当前企业是否启用 OIDC 登录（仅企业上下文返回 true） */
  oidcEnabled?: boolean;
  /** 当前企业是否拥有完整可用的 GitHub 网站登录配置（仅企业上下文返回 true） */
  enterpriseGithubEnabled?: boolean;
  /** 当前企业是否拥有完整可用的微信网站扫码登录配置（仅企业上下文返回 true） */
  enterpriseWechatWebEnabled?: boolean;
}

export interface FrontendConfigResp {
  projectName?: string;
  layoutMode?: string;
  defaultThemeCode?: string;
  defaultLocale?: string;
  localeOptions?: string[];
}

export interface FrontendPreferenceResp {
  localeTag?: string;
  themeCode?: string;
  navigationLayoutCode?: string;
  sidebarLayoutCode?: string;
}

export interface FrontendThemeResp {
  themeCode?: string;
  themeName?: string;
  builtinFlag?: boolean;
  themeConfig?: Record<string, string>;
}

export interface FrontendUploadConfig {
  /** 单文件大小上限（MB） */
  maxFileSize?: number;
  /** 分片上传阈值（MB），超过该值必须走分片上传 */
  chunkThreshold?: number;
  /** 分片大小（MB） */
  chunkSize?: number;
  /** 允许的扩展名，逗号分隔，空表示不限制 */
  allowedExtensions?: string;
  /** 临时任务保留天数（服务端清理任务用，客户端不读） */
  tempRetentionDays?: number;
}

export interface FrontendStorageInit {
  upload?: FrontendUploadConfig;
}

export type FrontendTenantResp = Pick<
  TenantBranding,
  'tenantId' | 'code' | 'name' | 'shortName' | 'logo' | 'branding'
>;

export interface FrontendInitResp {
  frontendConfig?: FrontendConfigResp;
  loginConfig?: AuthInitResp;
  tenant?: FrontendTenantResp;
  defaultPreference?: FrontendPreferenceResp;
  defaultTheme?: FrontendThemeResp;
  storage?: FrontendStorageInit;
  /**
   * 前端界面文案覆写（只含 `scope = FRONTEND`）：覆写只随 init 下发，
   * 前端按 `version` 与 localStorage 缓存比对后决定是否按 namespace 深合并。
   */
  i18n?: FrontendI18nOverrides;
}

export interface LoginReq {
  username: string;
  password: string;
  tenantCode?: string;
  autoLogin?: boolean;
}

export interface LoginResp {
  accessToken?: string;
  refreshToken?: string;
  accessTokenExpiresIn?: number;
  refreshTokenExpiresIn?: number;
  /** 统一身份登录的会话分流结果；旧租户登录响应不包含此字段。 */
  flowStatus?: UnifiedLoginResult['flowStatus'];
  selectionTicket?: string;
  /** selection ticket 的秒级有效期。 */
  expiresIn?: number;
  tenants?: UnifiedLoginTenant[];
  tenantId?: string;
  tenantName?: string;
  bindingRequired?: boolean;
  bindingReason?: 'NO_LINK' | 'LINK_PENDING' | 'LINK_REVOKED';
  linkStatus?: 'NONE' | 'PENDING' | 'REVOKED';
  pendingApproval?: boolean;
  bindingTicket?: string;
  tenantCode?: string;
  proposedUsername?: string;
  proposedDisplayName?: string;
}

export interface PersonPhoneLoginReq {
  phone: string;
  code: string;
  tenantCode?: string;
}

export interface PersonEmailLoginReq {
  email: string;
  code: string;
  tenantCode?: string;
}

export interface ContinueTenantSelectionReq {
  selectionTicket: string;
  tenantId: string;
}

export interface CompleteBindingReq {
  bindingTicket: string;
  action: 'CREATE_NEW' | 'BIND_EXISTING';
  username?: string;
  displayName?: string;
  password?: string;
  account?: string;
  credential?: string;
}

export interface PersonSummary {
  id: string;
  username: string;
  displayName?: string;
  status: string;
  platformAdmin?: boolean;
  passwordSet?: boolean;
  emailVerified?: boolean;
  phoneVerified?: boolean;
}

export interface PersonTenant {
  tenantId: string;
  code: string;
  name: string;
  status: string;
  logo?: string;
  subdomain?: string;
  linkedAt?: string;
  linkStatus?: string;
  userId?: string;
  username?: string;
  nickname?: string;
  email?: string;
  phone?: string;
  userStatus?: number;
  roleNames?: string[];
  orgNames?: string[];
}

export interface PlatformPerson {
  id: string;
  username: string;
  displayName?: string;
  status: string;
  platformAdmin?: boolean;
  lastLoginTime?: string;
  createTime?: string;
  tenantCount?: number;
  tenants?: PersonTenant[];
}

export interface PersonLink {
  id: string;
  tenantId: string;
  tenantCode: string;
  tenantName: string;
  userId: string;
  linkStatus: string;
  linkSource?: string;
  verifiedAt?: string;
  revokedAt?: string;
}

export interface TenantInvitation {
  id: string;
  tenantId: string;
  /** One-time invite code returned by the create endpoint. */
  code?: string;
  email?: string;
  phone?: string;
  roleId?: string;
  orgId?: string;
  status: string;
  expiresAt?: string;
  expiresInDays?: number;
  maxUses?: number;
  usedCount?: number;
  acceptedAt?: string;
  /** Deprecated raw-code alias retained during migration. */
  token?: string;
}

export type InvitationChannel = 'PHONE' | 'EMAIL';

export interface SendInvitationCodeReq {
  channel: InvitationChannel;
  contact: string;
}

export interface RegisterInvitationReq {
  email?: string;
  emailCode?: string;
  phone?: string;
  phoneCode?: string;
  displayName?: string;
}

export interface RegisterInvitationResp {
  status: 'ACCEPTED';
}

export interface TenantDomainSummary {
  id: string;
  tenantId: string;
  domain: string;
  primaryDomain?: number;
  status: string;
  verifiedAt?: string;
}

export interface TenantSummary {
  id: string;
  code: string;
  name: string;
  status: string;
  provisionStatus?: string;
  logo?: string;
  contactEmail?: string;
  settingsJson?: string;
  subdomain?: string;
  createTime?: string;
}


export interface RegisterReq {
  tenantCode?: string;
  /** @deprecated Accepted only for compatibility; ignored by the global registration flow. */
  username?: string;
  /** @deprecated Accepted only for compatibility; ignored by the global registration flow. */
  password?: string;
  nickname?: string;
  phone?: string;
  email?: string;
  platformUsername?: string;
  platformDisplayName?: string;
  platformPassword?: string;
  personalPhone?: string;
  personalPhoneCode?: string;
  personalEmail?: string;
  personalEmailCode?: string;
}

export interface SendPersonPhoneCodeReq {
  tenantCode?: string;
  phone: string;
  purpose: 'REGISTER_CONTACT' | 'PERSON_LOGIN';
}

export interface SendPersonEmailCodeReq {
  tenantCode?: string;
  email: string;
  purpose: 'REGISTER_CONTACT' | 'PERSON_LOGIN';
}

export interface ForgotPasswordSendCodeReq {
  identity: string;
}

export interface ForgotPasswordVerifyCodeReq {
  identity: string;
  code: string;
}

export interface ForgotPasswordVerifyCodeResp {
  passwordChangeToken: string;
  expiresInSeconds: number;
}

export interface ForgotPasswordChangeReq {
  passwordChangeToken: string;
  newPassword: string;
}

export interface ForgotPasswordChangeResp {
  flowStatus: 'RESET_COMPLETE';
}

export interface RefreshTokenReq {
  refreshToken: string;
}

export interface CurrentUserResp {
  id: string;
  sessionType?: string;
  authenticationScope?: string;
  loginType?: string;
  tenantId?: string;
  tenantCode?: string;
  tenantName?: string;
  personId?: string;
  platformAdmin?: boolean;
  username?: string;
  nickname?: string;
  avatar?: string;
  phone?: string;
  email?: string;
  orgCodeList?: string[];
  roleCodeList?: string[];
  permissionCodeList?: string[];
  menuList?: BackendMenuItem[];
}

export type GitHubLoginStatus = 'WAITING' | 'SCANNED' | 'PROCESSING' | 'SUCCESS' | 'FAILED' | 'EXPIRED' | 'CONSUMED';

export type GitHubCallbackErrorCode =
  | 'missing_callback_parameter'
  | 'invalid_state'
  | 'expired_state'
  | 'replayed_state'
  | 'provider_error';

export type OAuthProviderScope = 'PLATFORM' | 'ENTERPRISE';

export interface GitHubRedirectPrepareReq {
  scope?: OAuthProviderScope;
  tenantCode?: string;
  redirectAfterLogin?: string;
}

export interface GitHubRedirectPrepareResp {
  loginId: string;
  state: string;
  status: GitHubLoginStatus;
  authorizeUrl: string;
  pollToken?: string;
}

export interface GitHubLoginStatusResp {
  loginId: string;
  status: GitHubLoginStatus;
  state: string;
  loginResult?: LoginResp;
  returnPath?: string;
}

export interface GitHubCallbackReq {
  code: string;
  state: string;
}

export interface GitHubCallbackResp {
  loginId: string;
  status: GitHubLoginStatus;
  returnPath?: string;
  errorCode?: GitHubCallbackErrorCode;
}

export type BuiltInLoginMethodKey =
  | 'password'
  | 'phone'
  | 'email'
  | 'github'
  | 'wechat'
  | 'oidc'
  | 'enterprise-github'
  | 'enterprise-wechat';

export type WechatLoginStatus = GitHubLoginStatus;

export type WechatWebPrepareReq = GitHubRedirectPrepareReq;

export type WechatWebPrepareResp = GitHubRedirectPrepareResp;

export interface WechatWebStatusResp {
  loginId: string;
  status: WechatLoginStatus;
  state?: string;
  loginResult?: LoginResp;
  returnPath?: string;
}

export interface WechatWebCallbackReq {
  code?: string;
  state?: string;
}

export interface WechatWebCallbackResp {
  loginId?: string;
  status: WechatLoginStatus;
  returnPath?: string;
  errorCode?: GitHubCallbackErrorCode;
  frontendRedirect?: string;
}

export interface WechatWebClaimTokenReq {
  code: string;
  state: string;
}

export interface TenantLoginEntryResp {
  tenantCode: string;
  tenantName?: string;
  loginUrl: string;
}
import type { UnifiedLoginResult, UnifiedLoginTenant } from '../../../packages/client-sdk/types/auth';

export type { UnifiedLoginResult, UnifiedLoginTenant };
