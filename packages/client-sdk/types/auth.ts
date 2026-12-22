/**
 * 认证与会话契约，对应后端 `nebula-auth` 的 Req/Resp。
 *
 * <p>字段与服务端 DTO 严格一致，来源：
 * `LoginResp`、`CurrentUserResp`、`MenuTreeResp`、`LoginReq`、`RegisterReq`、
 * `RefreshTokenReq`、`PhoneLoginReq`、`EmailLoginReq`。</p>
 */

/** 登录响应。 */
export interface LoginResp {
  flowStatus?: UnifiedLoginResult['flowStatus'];
  accessToken?: string;
  refreshToken?: string;
  /** 访问令牌过期时间戳（<b>绝对毫秒</b>，不是剩余秒数）。 */
  accessTokenExpiresIn?: number;
  /** 刷新令牌过期时间戳（<b>绝对毫秒</b>，不是剩余秒数）。 */
  refreshTokenExpiresIn?: number;
  bindingRequired?: boolean;
  bindingReason?: 'NO_LINK' | 'LINK_PENDING' | 'LINK_REVOKED';
  linkStatus?: 'NONE' | 'PENDING' | 'REVOKED';
  pendingApproval?: boolean;
  bindingTicket?: string;
  tenantId?: string;
  tenantCode?: string;
  proposedUsername?: string;
  proposedDisplayName?: string;
  /** 企业选择票据，仅 flowStatus=TENANT_SELECTION 时返回。 */
  selectionTicket?: string;
  /** 选择票据剩余有效秒数。 */
  expiresIn?: number;
  /** 可选目标企业，仅 flowStatus=TENANT_SELECTION 时返回。 */
  tenants?: UnifiedLoginTenant[];
}

export interface UnifiedLoginTenant {
  tenantId: string;
  code: string;
  name: string;
  primaryDomain?: string;
}

export interface TenantLoginEntryResp {
  tenantCode: string;
  tenantName?: string;
  loginUrl: string;
}

interface LoginTokenPair {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresIn?: number;
  refreshTokenExpiresIn?: number;
}

export type UnifiedLoginResult =
  | (LoginTokenPair & { flowStatus: 'SESSION'; tenantId?: string; tenantCode?: string; tenantName?: string })
  | (LoginTokenPair & { flowStatus: 'ACCOUNT_ONLY' })
  | { flowStatus: 'TENANT_SELECTION'; selectionTicket: string; expiresIn: number; tenants: UnifiedLoginTenant[] }
  | { flowStatus: 'LOGIN_CLIENT_UPGRADE_REQUIRED' };

/** 使用全局用户名登录；企业代码只指定本次登录目标。 */
export interface UnifiedLoginReq {
  identifier: string;
  password: string;
  tenantCode?: string;
}

export interface ContinueTenantSelectionReq {
  selectionTicket: string;
  tenantId: string;
}

/** Accept a tenant invitation with an ACCOUNT_ONLY global-person credential. */
export interface AcceptPersonInvitationReq {
  token: string;
}

/** Tenant invitation result. The raw token is returned only by invitation creation. */
export interface TenantInvitationResp {
  id: string;
  tenantId: string;
  email?: string;
  phone?: string;
  roleId?: string;
  orgId?: string;
  status: string;
  expiresAt?: string;
  acceptedAt?: string;
}

/** 登录后需要完成的平台账号绑定挑战。 */
export interface BindingChallenge {
  bindingTicket?: string;
  bindingReason: 'NO_LINK' | 'LINK_PENDING' | 'LINK_REVOKED';
  linkStatus?: 'NONE' | 'PENDING' | 'REVOKED';
  pendingApproval?: boolean;
  tenantCode?: string;
  proposedUsername?: string;
  proposedDisplayName?: string;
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
}

export interface PersonTenant {
  tenantId: string;
  code: string;
  name: string;
  status: string;
  logo?: string;
  subdomain?: string;
  linkedAt?: string;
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

export interface TenantSummary {
  id: string;
  code: string;
  name: string;
  status: string;
  logo?: string;
  contactEmail?: string;
  settingsJson?: string;
  subdomain?: string;
  createTime?: string;
}

/** 全局用户名密码登录；企业代码只用于本次显式目标。 */
export interface LoginReq {
  username: string;
  password: string;
  tenantCode?: string;
  captcha?: string;
  captchaKey?: string;
}

/** 全局个人账号注册请求；旧企业 username/password 字段仅保留兼容类型。 */
export interface RegisterReq {
  platformUsername: string;
  platformDisplayName: string;
  platformPassword: string;
  tenantCode?: string;
  /** @deprecated 接口兼容字段，不用于新客户端注册。 */
  username?: string;
  /** @deprecated 接口兼容字段，不用于新客户端注册。 */
  password?: string;
  nickname?: string;
  phone?: string;
  email?: string;
}

/** 刷新 token 请求。refreshToken 单次有效。 */
export interface RefreshTokenReq {
  refreshToken: string;
}

/** 个人手机验证码登录请求。 */
export interface PhoneLoginReq {
  phone: string;
  code: string;
  tenantCode?: string;
}

/** 个人邮箱验证码登录请求。 */
export interface EmailLoginReq {
  email: string;
  code: string;
  tenantCode?: string;
}

export type PersonCodePurpose = 'PERSON_LOGIN' | 'REGISTER_CONTACT';

/** 发送个人手机验证码请求。 */
export interface SendPhoneCodeReq {
  phone: string;
  purpose: PersonCodePurpose;
  tenantCode?: string;
}

/** 发送个人邮箱验证码请求。 */
export interface SendEmailCodeReq {
  email: string;
  purpose: PersonCodePurpose;
  tenantCode?: string;
}

/** 菜单类型。 */
export type MenuType = 'CATALOG' | 'MENU' | 'IFRAME' | 'EXTERNAL';

/** 菜单树节点，对应后端 `MenuTreeResp`。 */
export interface MenuTreeResp {
  id: string;
  parentId?: string;
  code: string;
  name: string;
  path?: string;
  icon?: string;
  component?: string;
  type?: MenuType | string;
  sort?: number;
  status?: number;
  hidden?: boolean;
  externalUrl?: string;
  visibleInBreadcrumb?: boolean;
  visibleInTab?: boolean;
  activeMenuPath?: string;
  remark?: string;
  createTime?: string;
  updateTime?: string;
  children?: MenuTreeResp[];
}

/** 当前登录用户，对应后端 `CurrentUserResp`。含权限码与菜单树。 */
export interface CurrentUserResp {
  id: string;
  tenantId?: string;
  tenantCode?: string;
  tenantName?: string;
  personId?: string;
  platformAdmin?: boolean;
  username: string;
  nickname?: string;
  avatar?: string;
  phone?: string;
  email?: string;
  orgCodeList?: string[];
  roleCodeList?: string[];
  /** 权限码列表，形如 `BUTTON:WMS_X_CREATE:Allow`、`MENU:code:Allow`。 */
  permissionCodeList?: string[];
  menuList?: MenuTreeResp[];
}
