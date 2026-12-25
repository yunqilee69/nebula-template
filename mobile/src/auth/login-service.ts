import {
  AUTH_ENDPOINTS,
  type AuthTokenSession,
  type TenantInvitationResp,
  type BindingChallenge,
  type ContinueTenantSelectionReq,
  type EmailLoginReq,
  type FrontendLoginConfigResp,
  type LoginReq,
  type LoginResp,
  type PhoneLoginReq,
  type RegisterReq,
  type SendEmailCodeReq,
  type SendPhoneCodeReq,
  type UnifiedLoginTenant,
} from '../../../packages/client-sdk/index.ts';
import { translate } from '../i18n/index.ts';
import type { RequestConfig } from '../request/types.ts';
import { acceptInvitationForPerson } from './person-invitation-service.ts';

/**
 * 登录 / 注册 / 登出 / 登录配置服务。
 *
 * <p>语义要点：
 * <ul>
 *   <li>登录成功后<b>必须</b>把响应落安全存储（由注入的 `session.save` 负责），
 *       落盘失败（响应缺 token）视为登录失败，不留下半份会话；</li>
 *   <li>登出先尽力调用服务端 `/api/auth/logout`（使服务端失效），
 *       <b>无论成败</b>都清空本地会话——否则用户会卡在「已登出但本地还能用」的状态；</li>
 *   <li>登录页配置来自 `GET /api/auth/get-auth-config`，与 `init.loginConfig` 同构，
 *       便于 `init` 兜底后仍能拿到权威开关；</li>
 *   <li>手机号 / 邮箱验证码登录只验证全局账号已验证的个人联系方式，不自动注册。</li>
 * </ul></p>
 *
 * <p>密码长度类参数（`usernamePasswordMinLength` 等）是<b>注册</b>口径，
 * 不在登录侧做长度校验——否则会拦掉历史遗留的短密码账号。</p>
 *
 * <p><b>文案口径（验收 `login-service-profile-service-request-tr`）</b>：
 * 服务端返回的 message 已按请求头 `Accept-Language` 本地化，页面<b>优先展示它</b>；
 * 本服务只承担「请求还没发出就失败」的本地校验兜底，兜底文案一律取词表 key
 * （`mobile.auth.errors.*`），经 {@link translate} 在当前语言下取值，
 * 服务层不再出现中文字面量。</p>
 */

export interface LoginSessionStore {
  save(response: Partial<LoginResp>): Promise<AuthTokenSession | null>;
  clear(): Promise<void>;
  clearIfAccessToken(expectedAccessToken: string): Promise<boolean>;
  getAccessToken(): string | null;
}

export interface LoginServiceDeps {
  request: <T>(config: RequestConfig) => Promise<T>;
  session: LoginSessionStore;
}

export interface LoginCredentials {
  username: string;
  password: string;
  tenantCode?: string;
  captcha?: string;
  captchaKey?: string;
}

export type PhoneLoginCredentials = PhoneLoginReq;
export type EmailLoginCredentials = EmailLoginReq;

export interface RegisterCredentials {
  platformUsername: string;
  platformDisplayName: string;
  platformPassword: string;
  tenantCode?: string;
}

/** 注册表单输入：`confirmPassword` 只用于本地一致性校验，不发往服务端。 */
export interface RegisterFormInput {
  platformUsername?: string;
  platformDisplayName?: string;
  platformPassword?: string;
  confirmPassword?: string;
}

export type MobileLoginConfig = FrontendLoginConfigResp & { lockedTenantCode?: string };

export function getEffectiveAuthTenantCode(
  config?: MobileLoginConfig | null,
  tenantCode?: string | null,
): string | undefined {
  return config?.lockedTenantCode?.trim().toLowerCase()
    || tenantCode?.trim().toLowerCase()
    || undefined;
}

/** Only the latest target-config response may update the login screen. */
export function createTargetedAuthConfigLoader(
  fetchConfig: (tenantCode?: string) => Promise<MobileLoginConfig | null>,
) {
  let generation = 0;
  return {
    async load(tenantCode?: string): Promise<{ tenantCode?: string; config: MobileLoginConfig | null } | null> {
      const requestGeneration = ++generation;
      const normalizedTenantCode = tenantCode?.trim().toLowerCase() || undefined;
      let config: MobileLoginConfig | null;
      try {
        config = await fetchConfig(normalizedTenantCode);
      } catch {
        config = null;
      }
      return requestGeneration === generation
        ? { ...(normalizedTenantCode ? { tenantCode: normalizedTenantCode } : {}), config }
        : null;
    },
    invalidate() {
      generation += 1;
    },
  };
}

export interface LoginService {
  /** 全局用户名 + 密码登录。 */
  login(credentials: LoginCredentials): Promise<AuthTokenSession>;
  /** Redeem one in-memory tenant selection challenge for its explicitly chosen candidate. */
  continueTenantSelection(challenge: TenantSelectionChallenge, tenantId: string): Promise<AuthTokenSession>;
  /** Invalidate a pending selection (for cancellation, navigation, or replacement login). */
  cancelTenantSelection(challenge?: TenantSelectionChallenge): void;
  /** Accept an invitation with a supplied ACCOUNT_ONLY credential; never stores that credential. */
  acceptInvitationForPerson(accountAccessToken: string, token: string): Promise<TenantInvitationResp>;
  /** 已验证的个人手机号 + 验证码登录。 */
  phoneLogin(credentials: PhoneLoginCredentials): Promise<AuthTokenSession>;
  /** 已验证的个人邮箱 + 验证码登录。 */
  emailLogin(credentials: EmailLoginCredentials): Promise<AuthTokenSession>;
  /** 发送手机验证码。 */
  sendPhoneCode(phone: string, tenantCode?: string): Promise<void>;
  /** 发送邮箱验证码。 */
  sendEmailCode(email: string, tenantCode?: string): Promise<void>;
  /** 创建全局个人账号并加入当前企业；返回服务端创建的用户 ID。 */
  register(credentials: RegisterCredentials): Promise<string>;
  /** 登出：服务端失效尽力而为，本地会话必清。 */
  logout(): Promise<void>;
  /** 拉取权威登录开关（含验证码/OAuth2 等）。 */
  fetchAuthConfig(tenantCode?: string): Promise<MobileLoginConfig | null>;
}

/** Safe, non-secret display information returned by a multi-tenant login. */
export interface TenantSelectionChallenge {
  readonly selectionTicket: string;
  readonly expiresIn: number;
  readonly tenants: readonly UnifiedLoginTenant[];
}

/** Short-lived account-only token kept in UI memory solely for invitation acceptance. */
export interface AccountOnlyCredential {
  readonly accessToken: string;
  readonly expiresAt: number;
}

/** Carries candidate metadata only; never includes an access/refresh token pair. */
export class TenantSelectionRequiredError extends Error {
  readonly selection: TenantSelectionChallenge;

  constructor(selection: TenantSelectionChallenge) {
    super(translate('mobile.auth.tenantSelectionRequired'));
    this.name = 'TenantSelectionRequiredError';
    this.selection = selection;
  }
}

/** 登录/注册表单本地校验结果。 */
export interface LoginInputValidation {
  ok: boolean;
  message?: string;
}

/**
 * 本地校验用户名密码登录：只拦「空」。
 * 长度/复杂度由服务端判定，客户端不重复实现，避免与服务端口径漂移。
 */
export function validateLoginInput(credentials: Partial<LoginCredentials>): LoginInputValidation {
  const username = credentials.username?.trim() ?? '';
  const password = credentials.password ?? '';
  if (!username) return { ok: false, message: translate('mobile.auth.errors.usernameRequired') };
  if (!password) return { ok: false, message: translate('mobile.auth.errors.passwordRequired') };
  return { ok: true };
}

/** 本地校验手机号验证码登录：只拦「空」，格式由服务端判定。 */
export function validatePhoneLoginInput(credentials: Partial<PhoneLoginCredentials>): LoginInputValidation {
  if (!credentials.phone?.trim()) return { ok: false, message: translate('mobile.auth.errors.phoneRequired') };
  if (!credentials.code?.trim()) return { ok: false, message: translate('mobile.auth.errors.codeRequired') };
  return { ok: true };
}

/** 本地校验邮箱验证码登录：只拦「空」，格式由服务端判定。 */
export function validateEmailLoginInput(credentials: Partial<EmailLoginCredentials>): LoginInputValidation {
  if (!credentials.email?.trim()) return { ok: false, message: translate('mobile.auth.errors.emailRequired') };
  if (!credentials.code?.trim()) return { ok: false, message: translate('mobile.auth.errors.codeRequired') };
  return { ok: true };
}

/** 发送手机验证码前的本地校验。 */
export function validateSendPhoneCodeInput(phone: string | undefined | null): LoginInputValidation {
  if (!phone?.trim()) return { ok: false, message: translate('mobile.auth.errors.phoneRequired') };
  return { ok: true };
}

/** 发送邮箱验证码前的本地校验。 */
export function validateSendEmailCodeInput(email: string | undefined | null): LoginInputValidation {
  if (!email?.trim()) return { ok: false, message: translate('mobile.auth.errors.emailRequired') };
  return { ok: true };
}

/**
 * 本地校验注册输入。
 *
 * <p>用户名格式由服务端判定；展示名必填；密码长度使用服务端下发的注册口径，
 * 避免用户在提交后才看到长度错误。</p>
 */
export function validateRegisterInput(
  input: RegisterFormInput,
  config?: FrontendLoginConfigResp | null,
): LoginInputValidation {
  const username = input.platformUsername?.trim() ?? '';
  const displayName = input.platformDisplayName?.trim() ?? '';
  const password = input.platformPassword ?? '';
  if (!username) return { ok: false, message: translate('mobile.auth.errors.usernameRequired') };
  if (!displayName) return { ok: false, message: translate('mobile.auth.errors.displayNameRequired') };
  if (!password) return { ok: false, message: translate('mobile.auth.errors.passwordRequired') };
  if (input.confirmPassword !== undefined && password !== input.confirmPassword) {
    return { ok: false, message: translate('mobile.auth.errors.passwordMismatch') };
  }

  const min = config?.usernamePasswordMinLength;
  if (typeof min === 'number' && min > 0 && password.length < min) {
    return { ok: false, message: translate('mobile.auth.errors.passwordTooShort', { min }) };
  }
  const max = config?.usernamePasswordMaxLength;
  if (typeof max === 'number' && max > 0 && password.length > max) {
    return { ok: false, message: translate('mobile.auth.errors.passwordTooLong', { max }) };
  }
  return { ok: true };
}

/** 该端是否开放用户名密码登录（缺失配置按开放处理，服务端仍会把关）。 */
export function isUsernameLoginEnabled(config: FrontendLoginConfigResp | null | undefined): boolean {
  return config?.usernameEnabled !== false;
}

/** 该端是否开放手机号验证码登录（缺失配置按关闭处理）。 */
export function isPhoneLoginEnabled(config: FrontendLoginConfigResp | null | undefined): boolean {
  return config?.phoneEnabled === true;
}

/** 该端是否开放邮箱验证码登录（缺失配置按关闭处理）。 */
export function isEmailLoginEnabled(config: FrontendLoginConfigResp | null | undefined): boolean {
  return config?.emailEnabled === true;
}

/** 手机号首次验证码登录是否会自动建号。 */
export function isPhoneRegisterAllowed(config: FrontendLoginConfigResp | null | undefined): boolean {
  return config?.phoneRegisterAllowed === true;
}

/** 邮箱首次验证码登录是否会自动建号。 */
export function isEmailRegisterAllowed(config: FrontendLoginConfigResp | null | undefined): boolean {
  return config?.emailRegisterAllowed === true;
}

/** 是否允许用户名密码自助注册。 */
export function isUsernameRegisterAllowed(config: FrontendLoginConfigResp | null | undefined): boolean {
  return config?.usernameRegisterAllowed === true;
}

/**
 * 登录页是否显示企业代码输入框。
 *
 * <p>只有后端<b>明确</b>下发 `tenantEnabled === false` 才隐藏。`true` / `undefined` /
 * `null` / `loginConfig` 整个缺失时一律显示：多租户首启未带企业代码时
 * `init` 会被 `auth.19001` 拦截，配置必然缺失，此时隐藏输入框会让用户无路可走。</p>
 *
 * <p>禁止用 `init.tenant === null` 判断：单租户、平台入口、init 失败都会导致
 * tenant 节点缺失，与是否多租户无关。</p>
 *
 * <p>`tenantEnabled` 是后端多租户总开关（`tenantProperties.isEnabled()` 的唯一投影），
 * Web 与 Mobile 使用同一解释；本函数只决定移动端这一层的 UI 表现。</p>
 */
export function shouldShowTenantCodeInput(
  loginConfig?: FrontendLoginConfigResp | null,
): boolean {
  return loginConfig?.tenantEnabled !== false;
}

/** 登录页表单类登录方式。 */
export type FormLoginMethod = 'phone' | 'username' | 'email';

/**
 * 按服务端开关计算可用表单登录方式。
 *
 * <p>顺序即优先级：手机号 → 账号密码 → 邮箱。配置缺失时只保留用户名密码，
 * 与 `createFallbackLoginConfig()` 的保守兜底一致。</p>
 */
export function getEnabledFormLoginMethods(
  config: FrontendLoginConfigResp | null | undefined,
): FormLoginMethod[] {
  const methods: FormLoginMethod[] = [];
  if (isPhoneLoginEnabled(config)) methods.push('phone');
  if (isUsernameLoginEnabled(config)) methods.push('username');
  if (isEmailLoginEnabled(config)) methods.push('email');
  return methods;
}

/** 租户登录通过但尚未关联平台账号；调用方应进入绑定页而不是保存会话。 */
export class BindingRequiredError extends Error {
  readonly challenge: BindingChallenge;

  constructor(challenge: BindingChallenge) {
    // 绑定/需要审批是「信号异常」而不是界面文案：这里给当前语言的兜底文本，
    // 页面按 `challenge` 渲染专门的绑定页（见 BindingScreen），不直接展示这条 message。
    super(translate('mobile.auth.errors.bindingRequired'));
    this.name = 'BindingRequiredError';
    this.challenge = challenge;
  }
}

/** The credentials authenticate a person account but do not grant tenant business access. */
export class AccountOnlyLoginError extends Error {
  readonly credential: AccountOnlyCredential | null;

  constructor(credential: AccountOnlyCredential | null = null) {
    super(translate('mobile.auth.accountOnly'));
    this.name = 'AccountOnlyLoginError';
    this.credential = credential;
  }
}

function toBindingChallenge(response: LoginResp): BindingChallenge | null {
  if (!response.bindingRequired || !response.bindingReason) return null;
  return {
    bindingTicket: response.bindingTicket,
    bindingReason: response.bindingReason,
    ...(response.linkStatus ? { linkStatus: response.linkStatus } : {}),
    ...(response.pendingApproval !== undefined ? { pendingApproval: response.pendingApproval } : {}),
    ...(response.tenantCode ? { tenantCode: response.tenantCode } : {}),
    ...(response.proposedUsername ? { proposedUsername: response.proposedUsername } : {}),
    ...(response.proposedDisplayName ? { proposedDisplayName: response.proposedDisplayName } : {}),
  };
}

export function createLoginService(deps: LoginServiceDeps): LoginService {
  let authGeneration = 0;
  let activeSelection: TenantSelectionChallenge | undefined;
  let sessionCommitQueue: Promise<void> = Promise.resolve();
  const usedSelections = new WeakSet<TenantSelectionChallenge>();

  function postPublicAuth<T>(url: string, data: unknown): Promise<T> {
    return deps.request<T>({
      method: 'POST', url, data, skipAuthRefresh: true, skipAuthorization: true, skipTenantHeader: true,
    });
  }

  function beginLoginAttempt(): number {
    activeSelection = undefined;
    return ++authGeneration;
  }

  function assertCurrentAttempt(generation: number): void {
    if (generation !== authGeneration) throw new Error(translate('mobile.auth.loginFailed'));
  }

  function commitSession<T>(generation: number, commit: () => Promise<T>): Promise<T> {
    const result = sessionCommitQueue.then(async () => {
      assertCurrentAttempt(generation);
      const saved = await commit();
      if (generation !== authGeneration) {
        if (saved && typeof saved === 'object' && 'accessToken' in saved && typeof saved.accessToken === 'string') {
          await deps.session.clearIfAccessToken(saved.accessToken);
        }
        throw new Error(translate('mobile.auth.loginFailed'));
      }
      return saved;
    });
    sessionCommitQueue = result.then(() => undefined, () => undefined);
    return result;
  }

  function clearSessionForAttempt(generation: number): Promise<void> {
    const result = sessionCommitQueue.then(async () => {
      if (generation === authGeneration) await deps.session.clear();
    });
    sessionCommitQueue = result.then(() => undefined, () => undefined);
    return result;
  }

  function parseSelection(response: LoginResp): TenantSelectionChallenge | null {
    if (response.flowStatus !== 'TENANT_SELECTION') return null;
    const ticket = typeof response.selectionTicket === 'string' ? response.selectionTicket.trim() : '';
    const expiresIn = Number(response.expiresIn);
    const tenants = response.tenants;
    if (!ticket || !Number.isFinite(expiresIn) || expiresIn <= 0 || !Array.isArray(tenants) || tenants.length < 2) {
      throw new Error(translate('mobile.auth.errors.unsupportedLoginResult'));
    }
    const tenantIds = new Set<string>();
    const codes = new Set<string>();
    const safeTenants: UnifiedLoginTenant[] = [];
    for (const tenant of tenants) {
      const tenantId = typeof tenant?.tenantId === 'string' ? tenant.tenantId.trim() : '';
      const code = typeof tenant?.code === 'string' ? tenant.code.trim().toLowerCase() : '';
      const name = typeof tenant?.name === 'string' ? tenant.name.trim() : '';
      if (!tenantId || !code || !name || tenantIds.has(tenantId) || codes.has(code)) {
        throw new Error(translate('mobile.auth.errors.unsupportedLoginResult'));
      }
      tenantIds.add(tenantId);
      codes.add(code);
      safeTenants.push(Object.freeze({
        tenantId,
        code,
        name,
        ...(typeof tenant.primaryDomain === 'string' && tenant.primaryDomain.trim()
          ? { primaryDomain: tenant.primaryDomain.trim() }
          : {}),
      }));
    }
    return Object.freeze({ selectionTicket: ticket, expiresIn, tenants: Object.freeze(safeTenants) });
  }

  function routeLoginResponse(
    response: LoginResp,
    tenantCode: string | undefined,
    generation: number,
  ): Promise<AuthTokenSession> {
    assertCurrentAttempt(generation);
    const selection = parseSelection(response);
    if (selection) {
      if (tenantCode) throw new Error(translate('mobile.auth.errors.unsupportedLoginResult'));
      activeSelection = selection;
      throw new TenantSelectionRequiredError(selection);
    }
    return persistLogin(response, tenantCode, generation);
  }

  async function persistLogin(
    response: LoginResp,
    tenantCode: string | undefined,
    generation: number,
  ): Promise<AuthTokenSession> {
    assertCurrentAttempt(generation);
    if (response.flowStatus === 'ACCOUNT_ONLY') {
      await clearSessionForAttempt(generation);
      assertCurrentAttempt(generation);
      const accountAccessToken = typeof response.accessToken === 'string' ? response.accessToken.trim() : '';
      const accountAccessTokenExpiresAt = Number(response.accessTokenExpiresIn);
      const credential = accountAccessToken && Number.isFinite(accountAccessTokenExpiresAt)
          && accountAccessTokenExpiresAt > Date.now()
        ? Object.freeze({ accessToken: accountAccessToken, expiresAt: accountAccessTokenExpiresAt })
        : null;
      throw new AccountOnlyLoginError(credential);
    }
    const challenge = toBindingChallenge(response);
    if (challenge) throw new BindingRequiredError(challenge);
    if (response.flowStatus !== 'SESSION'
        || (tenantCode && response.tenantCode?.trim().toLowerCase() !== tenantCode)) {
      throw new Error(translate('mobile.auth.errors.unsupportedLoginResult'));
    }
    const accessToken = typeof response.accessToken === 'string' ? response.accessToken.trim() : '';
    const refreshToken = typeof response.refreshToken === 'string' ? response.refreshToken.trim() : '';
    const accessExpiry = Number(response.accessTokenExpiresIn);
    const refreshExpiry = Number(response.refreshTokenExpiresIn);
    if (!accessToken || !refreshToken || !Number.isFinite(accessExpiry) || !Number.isFinite(refreshExpiry)
        || accessExpiry <= Date.now() || refreshExpiry <= Date.now()) {
      throw new Error(translate('mobile.auth.errors.missingToken'));
    }
    const session = await commitSession(generation, () => deps.session.save({
      ...response,
      accessToken,
      refreshToken,
      ...(response.tenantCode ? { tenantCode: response.tenantCode.trim().toLowerCase() } : {}),
    }));
    if (!session || session.accessToken !== accessToken || session.refreshToken !== refreshToken
        || session.accessTokenExpiresIn <= Date.now() || session.refreshTokenExpiresIn <= Date.now()) {
      throw new Error(translate('mobile.auth.errors.missingToken'));
    }
    return session;
  }

  return {
    acceptInvitationForPerson(accountAccessToken, token) {
      return acceptInvitationForPerson(deps.request, accountAccessToken, token);
    },
    async login(credentials) {
      const generation = beginLoginAttempt();
      const validation = validateLoginInput(credentials);
      if (!validation.ok) {
        throw new Error(validation.message ?? translate('mobile.auth.errors.loginIncomplete'));
      }

      const body: LoginReq = {
        username: credentials.username.trim(),
        password: credentials.password,
      };
      const tenantCode = credentials.tenantCode?.trim().toLowerCase();
      if (tenantCode) body.tenantCode = tenantCode;
      if (credentials.captcha !== undefined) body.captcha = credentials.captcha;
      if (credentials.captchaKey !== undefined) body.captchaKey = credentials.captchaKey;

      const response = await postPublicAuth<LoginResp>(AUTH_ENDPOINTS.login, body);
      return routeLoginResponse(response, tenantCode, generation);
    },

    async phoneLogin(credentials) {
      const generation = beginLoginAttempt();
      const validation = validatePhoneLoginInput(credentials);
      if (!validation.ok) {
        throw new Error(validation.message ?? translate('mobile.auth.errors.loginIncomplete'));
      }

      const body: PhoneLoginReq = {
        phone: credentials.phone.trim(),
        code: credentials.code.trim(),
      };
      const tenantCode = credentials.tenantCode?.trim().toLowerCase();
      if (tenantCode) body.tenantCode = tenantCode;
      const response = await postPublicAuth<LoginResp>(AUTH_ENDPOINTS.phoneLogin, body);
      return routeLoginResponse(response, tenantCode, generation);
    },

    async emailLogin(credentials) {
      const generation = beginLoginAttempt();
      const validation = validateEmailLoginInput(credentials);
      if (!validation.ok) {
        throw new Error(validation.message ?? translate('mobile.auth.errors.loginIncomplete'));
      }

      const body: EmailLoginReq = {
        email: credentials.email.trim(),
        code: credentials.code.trim(),
      };
      const tenantCode = credentials.tenantCode?.trim().toLowerCase();
      if (tenantCode) body.tenantCode = tenantCode;
      const response = await postPublicAuth<LoginResp>(AUTH_ENDPOINTS.emailLogin, body);
      return routeLoginResponse(response, tenantCode, generation);
    },

    async continueTenantSelection(challenge, tenantId) {
      if (challenge !== activeSelection || usedSelections.has(challenge)) {
        throw new Error(translate('mobile.auth.errors.unsupportedLoginResult'));
      }
      const selectedTenant = challenge.tenants.find((tenant) => tenant.tenantId === tenantId);
      if (!selectedTenant) throw new Error(translate('mobile.auth.errors.unsupportedLoginResult'));
      usedSelections.add(challenge);
      const generation = authGeneration;
      const body: ContinueTenantSelectionReq = { selectionTicket: challenge.selectionTicket, tenantId };
      try {
        const response = await postPublicAuth<LoginResp>(AUTH_ENDPOINTS.continueTenantSelection, body);
        assertCurrentAttempt(generation);
        activeSelection = undefined;
        if (response.flowStatus !== 'SESSION'
            || response.tenantId !== selectedTenant.tenantId
            || response.tenantCode?.trim().toLowerCase() !== selectedTenant.code) {
          throw new Error(translate('mobile.auth.errors.unsupportedLoginResult'));
        }
        const accessToken = typeof response.accessToken === 'string' ? response.accessToken.trim() : '';
        const refreshToken = typeof response.refreshToken === 'string' ? response.refreshToken.trim() : '';
        const accessExpiry = Number(response.accessTokenExpiresIn);
        const refreshExpiry = Number(response.refreshTokenExpiresIn);
        if (!accessToken || !refreshToken || !Number.isFinite(accessExpiry) || !Number.isFinite(refreshExpiry)
            || accessExpiry <= Date.now() || refreshExpiry <= Date.now()) {
          throw new Error(translate('mobile.auth.errors.missingToken'));
        }
        const session = await commitSession(generation, () => deps.session.save({
            ...response,
            accessToken,
            refreshToken,
            tenantId: selectedTenant.tenantId,
            tenantCode: selectedTenant.code,
        }));
        if (!session || session.tenantId !== selectedTenant.tenantId || session.tenantCode !== selectedTenant.code) {
          throw new Error(translate('mobile.auth.errors.missingToken'));
        }
        return session;
      } catch (error) {
        if (generation === authGeneration) {
          activeSelection = undefined;
          await clearSessionForAttempt(generation);
        }
        throw error;
      }
    },

    cancelTenantSelection(challenge) {
      if (challenge === undefined || challenge === activeSelection) {
        activeSelection = undefined;
        authGeneration++;
      }
    },

    async sendPhoneCode(phone, tenantCode) {
      const validation = validateSendPhoneCodeInput(phone);
      if (!validation.ok) {
        throw new Error(validation.message ?? translate('mobile.auth.errors.phoneRequired'));
      }

      const body: SendPhoneCodeReq = { phone: phone.trim(), purpose: 'PERSON_LOGIN' };
      const target = tenantCode?.trim().toLowerCase();
      if (target) body.tenantCode = target;
      await postPublicAuth<void>(AUTH_ENDPOINTS.sendPhoneCode, body);
    },

    async sendEmailCode(email, tenantCode) {
      const validation = validateSendEmailCodeInput(email);
      if (!validation.ok) {
        throw new Error(validation.message ?? translate('mobile.auth.errors.emailRequired'));
      }

      const body: SendEmailCodeReq = { email: email.trim(), purpose: 'PERSON_LOGIN' };
      const target = tenantCode?.trim().toLowerCase();
      if (target) body.tenantCode = target;
      await postPublicAuth<void>(AUTH_ENDPOINTS.sendEmailCode, body);
    },

    async register(credentials) {
      const validation = validateRegisterInput(credentials);
      if (!validation.ok) {
        throw new Error(validation.message ?? translate('mobile.auth.errors.registerIncomplete'));
      }

      const body: RegisterReq = {
        platformUsername: credentials.platformUsername.trim(),
        platformDisplayName: credentials.platformDisplayName.trim(),
        platformPassword: credentials.platformPassword,
      };
      const tenantCode = credentials.tenantCode?.trim().toLowerCase();
      if (tenantCode) body.tenantCode = tenantCode;
      return postPublicAuth<string>(AUTH_ENDPOINTS.register, body);
    },

    async logout() {
      beginLoginAttempt();
      const accessToken = deps.session.getAccessToken();
      try {
        await deps.request<void>({
          method: 'POST',
          url: AUTH_ENDPOINTS.logout,
          ...(accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : {}),
          skipAuthRefresh: true,
          skipAuthorization: true,
          skipTenantHeader: true,
        });
      } catch {
        // 服务端登出失败不阻塞本地登出：token 过期/网络异常时用户仍必须能退出。
      } finally {
        if (accessToken) await deps.session.clearIfAccessToken(accessToken);
      }
    },

    fetchAuthConfig(tenantCode) {
      const normalizedTenantCode = tenantCode?.trim().toLowerCase();
      return deps.request<MobileLoginConfig>({
        method: 'GET',
        url: AUTH_ENDPOINTS.getAuthConfig,
        ...(normalizedTenantCode ? { headers: { 'X-Tenant-Code': normalizedTenantCode } } : {}),
        skipAuthRefresh: true,
        skipAuthorization: true,
        skipTenantHeader: true,
      });
    },
  };
}
