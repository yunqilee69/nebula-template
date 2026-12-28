import {
  ApartmentOutlined,
  ArrowLeftOutlined,
  GithubOutlined,
  LockOutlined,
  LoginOutlined,
  MailOutlined,
  MobileOutlined,
  SafetyCertificateOutlined,
  UserOutlined,
  WechatFilled,
} from '@ant-design/icons';
import { Alert, Button, Checkbox, Divider, Flex, Form, Input, Tabs, Tooltip, Typography, theme } from 'antd';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AccountInvitation } from '@/components/account-invitation';
import { AccountOnlyPanel } from './account-only-panel';
import { toCurrentUser } from '@/utils/auth/current-user';
import { useNebulaLoginBadge } from '@/providers/login-badge-provider';
import { captureAuthTokenSnapshot, clearAuthTokens, clearAuthTokensIfCurrent, saveAuthTokens, type AuthTokenSnapshot } from '@/utils/auth/token-session';
import { beginTenantSelection } from '@/utils/auth/tenant-selection';
import { hasLoginTokenPair, isBusinessLoginResult } from '@/utils/auth/login-result';
import { getBuiltInLoginMethods, mergeLoginBadges } from '@/utils/auth/auth-methods';
import type {
  AuthInitResp,
  BuiltInLoginMethodKey,
  FrontendTenantResp,
  LoginReq,
  LoginResp,
  NebulaExtraLoginBadge,
  GitHubLoginStatusResp,
  WechatWebStatusResp,
} from '@/types/auth';
import type { AuthService } from '@/api/auth';
import { AuthShell } from '@/layouts/auth-shell';
import { useAuthStore } from '@/stores/auth-store';
import { prepareOAuthRedirect } from './oauth-redirect';
import { OAuthRedirectPanel } from './oauth-redirect-panel';
import { WechatWebPanel } from './wechat-web-panel';
import { TenantLoginEntryPanel } from './tenant-login-entry';
import { AuthLoadingState } from './auth-loading-state';
import { normalizeAuthReturnPath } from './auth-return-path';
import { redirectToAuthorizeUrl } from './wechat-redirect-navigation';
import { isBindingChallenge, saveBindingChallenge } from './binding-challenge';
import { TenantCodeGate } from '@/components/tenant-code-gate';
import { isTenantResolutionError } from '@/utils/tenant/tenant-error';
import { saveTenantCode } from '@/utils/tenant/tenant-host';
import { useTenantBrandStore } from '@/stores/tenant-brand-store';
import { getLoginTenantSelection, setLoginTenantSelection } from './tenant-login-selection';

const builtInLabels: Record<BuiltInLoginMethodKey, string> = {
  password: '用户名',
  phone: '手机号',
  email: '邮箱',
  github: 'GitHub',
  wechat: '微信扫码',
  oidc: '企业 OIDC',
  'enterprise-github': '企业 GitHub',
  'enterprise-wechat': '企业微信扫码',
};

type LoginResult = LoginResp;
type ExtraLoginResult = LoginResp | GitHubLoginStatusResp;
/** 页签里的账号类登录方式。 */
type PrimaryFormLoginMethodKey = Extract<BuiltInLoginMethodKey, 'password' | 'phone' | 'email'>;

type LoginMethodDescriptor =
  | { key: BuiltInLoginMethodKey; label: string; kind: 'built-in'; method: BuiltInLoginMethodKey }
  | { key: string; label: string; kind: 'extra'; badge: NebulaExtraLoginBadge };

type LoginResultSource = 'person-otp' | 'wechat';
type LoginSuccessHandler = (result: LoginResult, source?: LoginResultSource) => boolean | Promise<boolean>;
type WechatWebSuccessHandler = (result: WechatWebStatusResp) => void | Promise<void>;
type ExtraSuccessHandler = (result?: ExtraLoginResult) => void | Promise<void>;

const primaryFormLoginMethodKeys = new Set<BuiltInLoginMethodKey>(['password', 'phone', 'email']);

function isPrimaryFormDescriptor(
  method: LoginMethodDescriptor,
): method is Extract<LoginMethodDescriptor, { kind: 'built-in' }> & { method: PrimaryFormLoginMethodKey } {
  return method.kind === 'built-in' && primaryFormLoginMethodKeys.has(method.method);
}

function isDirectRedirectOAuthDescriptor(
  method: LoginMethodDescriptor,
): method is Extract<LoginMethodDescriptor, { kind: 'built-in' }> & {
  method: 'github' | 'enterprise-github' | 'oidc';
} {
  return method.kind === 'built-in'
    && (method.method === 'github' || method.method === 'enterprise-github' || method.method === 'oidc');
}

function clearOwnedBusinessSession(
  owner: { current: number | undefined },
  handedOff: { current: boolean },
  operationGeneration?: number,
  snapshot?: { current: AuthTokenSnapshot | undefined },
): void {
  if (owner.current === undefined || (operationGeneration !== undefined && owner.current !== operationGeneration)) return;
  if (snapshot?.current) clearAuthTokensIfCurrent(snapshot.current);
  owner.current = undefined;
  handedOff.current = false;
  if (snapshot) snapshot.current = undefined;
}

function saveOwnedBusinessSession(
  result: unknown,
  persist: boolean,
  snapshot: { current: AuthTokenSnapshot | undefined },
): void {
  const previous = captureAuthTokenSnapshot();
  saveAuthTokens(result, { persist });
  const current = captureAuthTokenSnapshot();
  snapshot.current = current.sessionId !== previous.sessionId ? current : undefined;
}

function buildLoginMethodDescriptors(
  keys: string[],
  builtInMethods: BuiltInLoginMethodKey[],
  extraBadges: NebulaExtraLoginBadge[],
): LoginMethodDescriptor[] {
  return keys
    .map((key): LoginMethodDescriptor | null => {
      const isBuiltIn = builtInMethods.includes(key as BuiltInLoginMethodKey);

      if (isBuiltIn) {
        const method = key as BuiltInLoginMethodKey;
        return { key: method, label: builtInLabels[method], kind: 'built-in', method };
      }

      const badge = extraBadges.find((item) => item.key === key);
      if (!badge) return null;

      return { key: badge.key, label: badge.label, kind: 'extra', badge };
    })
    .filter((item): item is LoginMethodDescriptor => item !== null);
}

/** 「其他登录方式」里的图标：账号类用输入框同款图标，OAuth 用品牌图标。 */
function getLoginMethodIcon(method: LoginMethodDescriptor): ReactNode {
  if (method.kind === 'extra') return <LoginOutlined aria-hidden />;

  switch (method.method) {
    case 'password':
      return <UserOutlined aria-hidden />;
    case 'phone':
      return <MobileOutlined aria-hidden />;
    case 'email':
      return <MailOutlined aria-hidden />;
    case 'github':
    case 'enterprise-github':
      return <GithubOutlined aria-hidden />;
    case 'wechat':
    case 'enterprise-wechat':
      return <WechatFilled aria-hidden />;
    case 'oidc':
      return <SafetyCertificateOutlined aria-hidden />;
  }
}

export function LoginPage() {
  const loginBadge = useNebulaLoginBadge();
  const authScope = useMemo(() => ({ authService: loginBadge.authService }), [loginBadge.authService]);
  const activeAuthScope = useRef(authScope);
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const loginRedirectPath = normalizeAuthReturnPath(searchParams.get('redirect') ?? undefined);
  const [pendingInvitationToken, setPendingInvitationToken] = useState<string | undefined>(() => {
    const state = location.state as { invitationToken?: unknown } | null;
    return typeof state?.invitationToken === 'string' && state.invitationToken.trim() ? state.invitationToken : undefined;
  });
  const setUser = useAuthStore((state) => state.setUser);
  const unifiedCredentials = loginBadge.authService?.unifiedCredentials === true;
  const loginGeneration = useRef(0);
  const [loginError, setLoginError] = useState<string>();
  const [tenantEntryOpen, setTenantEntryOpen] = useState(false);
  const [accountOnly, setAccountOnly] = useState(false);
  const accountAccessToken = useRef<string | undefined>(undefined);
  const accountAuthService = useRef<AuthService | undefined>(undefined);
  const finishingOwner = useRef<number | undefined>(undefined);
  const businessSessionGeneration = useRef<number | undefined>(undefined);
  const businessSessionHandedOff = useRef(false);
  const businessSessionSnapshot = useRef<AuthTokenSnapshot>();
  const pendingHostHandoff = useRef<number | undefined>(undefined);
  const [finishingLogin, setFinishingLogin] = useState(false);
  // 自动登录：勾选时令牌写入 localStorage，取消时写入 sessionStorage（关闭浏览器即失效）。
  const [autoLogin, setAutoLogin] = useState(true);

  const [config, setConfig] = useState<AuthInitResp | null>(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [configLoadFailed, setConfigLoadFailed] = useState(false);
  const [tenantError, setTenantError] = useState<string | null>(null);
  const [configReloadKey, setConfigReloadKey] = useState(0);
  const [selectedTenantCode, setSelectedTenantCode] = useState<string>();
  const legacyGateCode = useRef<string>();

  useEffect(() => () => {
    accountAccessToken.current = undefined;
    accountAuthService.current = undefined;
    loginGeneration.current += 1;
    if (!businessSessionHandedOff.current) {
      clearOwnedBusinessSession(businessSessionGeneration, businessSessionHandedOff, undefined, businessSessionSnapshot);
    }
  }, []);

  useEffect(() => {
    const state: unknown = location.state;
    if (!state || typeof state !== 'object' || !('invitationToken' in state)) return;
    const remainingState = { ...(state as Record<string, unknown>) };
    delete remainingState.invitationToken;
    const hasRemainingState = Object.keys(remainingState).length > 0;
    navigate(`${location.pathname}${location.search}${location.hash}`, {
      replace: true,
      state: hasRemainingState ? remainingState : null,
    });
  }, [location, navigate]);

  useLayoutEffect(() => {
    if (activeAuthScope.current !== authScope) {
      activeAuthScope.current = authScope;
      loginGeneration.current += 1;
      setPendingInvitationToken(undefined);
      accountAccessToken.current = undefined;
      accountAuthService.current = undefined;
      setAccountOnly(false);
      setTenantEntryOpen(false);
      setLoginError(undefined);
      finishingOwner.current = undefined;
      setFinishingLogin(false);
      if (pendingHostHandoff.current !== undefined || !businessSessionHandedOff.current) {
        clearOwnedBusinessSession(businessSessionGeneration, businessSessionHandedOff, undefined, businessSessionSnapshot);
        pendingHostHandoff.current = undefined;
      }
      setConfig(null);
      setConfigLoading(true);
      setConfigLoadFailed(false);
      setTenantError(null);
      setSelectedTenantCode(undefined);
      legacyGateCode.current = undefined;
    }
  }, [authScope]);

  const applyTenantSelection = useCallback((tenantCode: string, nextConfig: AuthInitResp, tenant?: FrontendTenantResp) => {
    saveTenantCode(tenantCode);
    setLoginTenantSelection(tenantCode);
    if (tenant) {
      useTenantBrandStore.getState().setTenant({
        ...tenant,
        logo: undefined,
        branding: tenant.branding
          ? { ...tenant.branding, favicon: undefined, loginBackground: undefined }
          : tenant.branding,
      });
    }
    setSelectedTenantCode(tenantCode);
    setConfig(nextConfig);
    setConfigLoadFailed(false);
    setTenantError(null);
  }, []);

  useEffect(() => {
    const authService = loginBadge.authService;
    if (!authService) {
      setConfigLoading(false);
      return;
    }

    const gateCode = unifiedCredentials ? undefined : legacyGateCode.current;
    const previousSelection = unifiedCredentials ? getLoginTenantSelection() : undefined;
    let cancelled = false;
    setTenantError(null);
    const loadConfig = async () => {
      let bareConfig: AuthInitResp | undefined;
      try {
        const initialInit = await authService.getInit(gateCode);
        const initial = initialInit.loginConfig ?? {};
        if (cancelled) return;
        // 先由服务端判定 Host；只有未锁定的多租户登录页才恢复本标签页的选择。
        if (previousSelection && initial.tenantEnabled && !initial.lockedTenantCode) {
          bareConfig = initial;
          const init = await authService.getInit(previousSelection);
          if (cancelled) return;
          const restored = init.loginConfig ?? {};
          if (cancelled) return;
          applyTenantSelection(previousSelection, restored, init?.tenant);
        } else {
          if (gateCode) saveTenantCode(gateCode);
          setConfig(initial);
          setSelectedTenantCode(gateCode);
          setConfigLoadFailed(false);
        }
      } catch (caught: unknown) {
        if (!cancelled) {
          setConfig(null);
          setSelectedTenantCode(undefined);
          if (isTenantResolutionError(caught)) {
            if (bareConfig) {
              // 已失效的旧选择不能继续作为本次登录目标；回到未锁定的统一登录。
              setLoginTenantSelection();
              setConfig(bareConfig);
            } else {
              setTenantError(caught instanceof Error ? caught.message : '当前访问地址未绑定企业');
            }
            setConfigLoadFailed(false);
          } else {
            setConfigLoadFailed(true);
          }
        }
      } finally {
        if (!cancelled) setConfigLoading(false);
      }
    };
    void loadConfig();
    return () => {
      cancelled = true;
    };
  }, [loginBadge.authService, authScope, configReloadKey, unifiedCredentials, applyTenantSelection]);

  const builtInMethods = useMemo(
    () => {
      if (config) return getBuiltInLoginMethods(config);
      if (!configLoadFailed) return [];
      return loginBadge.defaultLoginMethods.filter((method) => Object.hasOwn(builtInLabels, method));
    },
    [config, configLoadFailed, loginBadge.defaultLoginMethods],
  );

  const mergedKeys = useMemo(
    () => mergeLoginBadges(builtInMethods, loginBadge.extraLoginBadges),
    [builtInMethods, loginBadge.extraLoginBadges],
  );

  // 方法列表决定初始选中的登录方式，必须保持引用稳定，否则登录页重渲染会把视图重置回账号密码。
  const methods = useMemo(
    () => buildLoginMethodDescriptors(mergedKeys, builtInMethods, loginBadge.extraLoginBadges),
    [mergedKeys, builtInMethods, loginBadge.extraLoginBadges],
  );

  const targetTenantCode = config?.lockedTenantCode ?? selectedTenantCode;
  const currentGeneration = loginGeneration.current;
  const isCurrentLogin = useCallback(
    () => activeAuthScope.current === authScope && loginGeneration.current === currentGeneration,
    [authScope, currentGeneration],
  );
  const handleExtraSuccess = useCallback(
    async (result?: ExtraLoginResult) => {
      if (result && isCurrentLogin()) {
        const payload = 'status' in result ? result.loginResult : result;
        if (!payload || ('status' in result && result.status !== 'SUCCESS') || !isBusinessLoginResult(payload, false)
          || (targetTenantCode && payload.tenantCode && payload.tenantCode !== targetTenantCode)
          || (unifiedCredentials && !hasLoginTokenPair(payload))) {
          setLoginError('登录结果无效，请重新开始登录。');
          return;
        }
        if (isBindingChallenge(result as LoginResult)) {
          saveBindingChallenge(result as LoginResult);
          navigate('/login/binding', { replace: true });
          return;
        }
        saveOwnedBusinessSession(result, autoLogin, businessSessionSnapshot);
        const operationGeneration = currentGeneration;
        businessSessionGeneration.current = operationGeneration;
        businessSessionHandedOff.current = false;
        try {
          if (loginBadge.onLoginSuccess) {
            pendingHostHandoff.current = operationGeneration;
            businessSessionHandedOff.current = true;
            const pendingHandoff = loginBadge.onLoginSuccess(result);
            await pendingHandoff;
            if (pendingHostHandoff.current === operationGeneration) pendingHostHandoff.current = undefined;
            if (!isCurrentLogin()) {
              return;
            }
          } else {
            if (loginBadge.authService) {
              const currentUser = await loginBadge.authService.getCurrentUser();
              if (!isCurrentLogin()) {
                clearOwnedBusinessSession(businessSessionGeneration, businessSessionHandedOff, operationGeneration, businessSessionSnapshot);
                return;
              }
              setUser(toCurrentUser(currentUser));
            }
            if (!isCurrentLogin()) {
              clearOwnedBusinessSession(businessSessionGeneration, businessSessionHandedOff, operationGeneration, businessSessionSnapshot);
              return;
            }
            businessSessionGeneration.current = undefined;
            navigate(loginRedirectPath, { replace: true });
          }
        } catch {
          if (pendingHostHandoff.current === operationGeneration) pendingHostHandoff.current = undefined;
          clearOwnedBusinessSession(businessSessionGeneration, businessSessionHandedOff, operationGeneration, businessSessionSnapshot);
          if (!isCurrentLogin()) return;
          useAuthStore.getState().clearUser();
          setLoginError('无法初始化登录会话，请重新登录。');
        }
        if (isCurrentLogin()) {
          businessSessionGeneration.current = undefined;
          businessSessionHandedOff.current = false;
        }
      } else if (result) {
        return;
      }
    },
    [autoLogin, currentGeneration, isCurrentLogin, loginBadge, loginRedirectPath, navigate, setUser, targetTenantCode, unifiedCredentials],
  );

  const handleLoginSuccess = useCallback(
    async (result: LoginResult, source?: LoginResultSource) => {
      if (!isCurrentLogin() || finishingOwner.current !== undefined) return false;
      setLoginError(undefined);
      if (result.flowStatus === 'ACCOUNT_ONLY' && hasLoginTokenPair(result)
        && (!targetTenantCode || source === 'wechat' || Boolean(pendingInvitationToken))) {
        loginGeneration.current += 1;
        accountAuthService.current = loginBadge.authService?.acceptInvitationForPerson
          || loginBadge.authService?.getAccountOnlyPerson
          || loginBadge.authService?.setAccountOnlyPassword
          ? loginBadge.authService
          : undefined;
        accountAccessToken.current = accountAuthService.current ? result.accessToken : undefined;
        setAccountOnly(true);
        return true;
      }
      if (result.flowStatus === 'TENANT_SELECTION' && !targetTenantCode) {
        const selection = beginTenantSelection(result, loginRedirectPath, autoLogin);
        if (selection) {
          navigate('/login/tenant-selection', { replace: true, state: { key: selection } });
          return true;
        }
      }
      if (!isBusinessLoginResult(result, unifiedCredentials || source === 'person-otp')
        || (targetTenantCode && result.tenantCode && result.tenantCode !== targetTenantCode)) {
        setLoginError(result.flowStatus === 'LOGIN_CLIENT_UPGRADE_REQUIRED' ? '请更新登录客户端后重试。' : '登录结果无效，请重新开始登录。');
        return false;
      }
      if (isBindingChallenge(result)) {
        saveBindingChallenge(result);
        navigate('/login/binding', { replace: true });
        return true;
      }
      const operationGeneration = currentGeneration;
      finishingOwner.current = operationGeneration;
      setFinishingLogin(true);
      try {
        saveOwnedBusinessSession(result, autoLogin, businessSessionSnapshot);
        businessSessionGeneration.current = operationGeneration;
        businessSessionHandedOff.current = false;
        if (loginBadge.onLoginSuccess) {
          pendingHostHandoff.current = operationGeneration;
          businessSessionHandedOff.current = true;
          const pendingHandoff = loginBadge.onLoginSuccess(result);
          await pendingHandoff;
          if (pendingHostHandoff.current === operationGeneration) pendingHostHandoff.current = undefined;
          if (!isCurrentLogin()) {
            return false;
          }
        } else {
          if (loginBadge.authService) {
            const currentUser = await loginBadge.authService.getCurrentUser();
            if (!isCurrentLogin()) {
              clearOwnedBusinessSession(businessSessionGeneration, businessSessionHandedOff, operationGeneration, businessSessionSnapshot);
              return false;
            }
            setUser(toCurrentUser(currentUser));
          }
          if (!isCurrentLogin()) {
            clearOwnedBusinessSession(businessSessionGeneration, businessSessionHandedOff, operationGeneration, businessSessionSnapshot);
            return false;
          }
          businessSessionGeneration.current = undefined;
          navigate(loginRedirectPath, { replace: true });
        }
        if (!isCurrentLogin()) {
          if (!businessSessionHandedOff.current) {
            clearOwnedBusinessSession(businessSessionGeneration, businessSessionHandedOff, operationGeneration, businessSessionSnapshot);
          }
          return false;
        }
        businessSessionGeneration.current = undefined;
        businessSessionHandedOff.current = false;
        return true;
      } catch {
        if (pendingHostHandoff.current === operationGeneration) pendingHostHandoff.current = undefined;
        clearOwnedBusinessSession(businessSessionGeneration, businessSessionHandedOff, operationGeneration, businessSessionSnapshot);
        if (isCurrentLogin()) {
          useAuthStore.getState().clearUser();
          setLoginError('无法初始化登录会话，请重新登录。');
        }
        return false;
      } finally {
        if (finishingOwner.current === operationGeneration) {
          finishingOwner.current = undefined;
          setFinishingLogin(false);
        }
      }
    },
    [autoLogin, currentGeneration, isCurrentLogin, loginBadge, loginRedirectPath, navigate, pendingInvitationToken, setUser, targetTenantCode, unifiedCredentials],
  );

  const reloadConfig = () => {
    loginGeneration.current += 1;
    if (!businessSessionHandedOff.current) {
      clearOwnedBusinessSession(businessSessionGeneration, businessSessionHandedOff, undefined, businessSessionSnapshot);
    }
    finishingOwner.current = undefined;
    setFinishingLogin(false);
    setLoginError(undefined);
    setConfigLoading(true);
    setConfigReloadKey((key) => key + 1);
  };

  if (accountOnly && authScope === activeAuthScope.current) {
    const authService = loginBadge.authService;
    const returnToLogin = () => {
      accountAccessToken.current = undefined;
      accountAuthService.current = undefined;
      setPendingInvitationToken(undefined);
      loginGeneration.current += 1;
      setAccountOnly(false);
    };
    const acceptInvitation = async (token: string) => {
      if (isCurrentLogin() && accountAuthService.current === authService && accountAccessToken.current) {
        return authService?.acceptInvitationForPerson?.(accountAccessToken.current, token);
      }
    };

    return (
      <AuthShell>
        <AccountOnlyPanel
          accessToken={accountAccessToken.current ?? ''}
          authService={accountAuthService.current}
          initialInvitationToken={pendingInvitationToken}
          onAcceptInvitation={authService?.acceptInvitationForPerson ? acceptInvitation : undefined}
          onInvitationAccepted={() => { accountAccessToken.current = undefined; setPendingInvitationToken(undefined); }}
          onCredentialChanged={returnToLogin}
          onReturn={returnToLogin}
        />
      </AuthShell>
    );
  }

  const tenantTarget = unifiedCredentials && config?.tenantEnabled && config.lockedTenantCode ? (
    <Typography.Text>登录企业：{config.lockedTenantCode}</Typography.Text>
  ) : null;

  if (configLoading) {
    return (
      <AuthShell>
        <AuthLoadingState />
      </AuthShell>
    );
  }

  if (unifiedCredentials && tenantError) {
    return (
      <AuthShell>
        <Flex vertical gap={16}>
          {tenantTarget}
          <Alert type="error" showIcon title="当前企业不可用，请检查访问地址或企业代码。" />
          <Button onClick={reloadConfig}>重试</Button>
        </Flex>
      </AuthShell>
    );
  }

  if (tenantError) {
    return (
      <AuthShell>
        <TenantCodeGate
          errorMessage={tenantError}
          onSubmit={(tenantCode) => {
            legacyGateCode.current = tenantCode;
            setConfigLoading(true);
            setConfigReloadKey((key) => key + 1);
          }}
        />
      </AuthShell>
    );
  }

  if (!loginBadge.authService) {
    const extraMethods = loginBadge.extraLoginBadges.map(
      (badge): LoginMethodDescriptor => ({ key: badge.key, label: badge.label, kind: 'extra', badge }),
    );

    return (
      <AuthShell>
        {extraMethods.length > 0 ? (
          <LoginMethodSwitcher
            methods={extraMethods}
            authService={null}
            config={null}
            loginBadgeContext={loginBadge}
            registerPath={loginBadge.registerPath}
            autoLogin={autoLogin}
            onAutoLoginChange={setAutoLogin}
            onLoginSuccess={handleLoginSuccess}
            onExtraSuccess={handleExtraSuccess}
            isCurrentAuthScope={() => activeAuthScope.current === authScope}
          />
        ) : (
          <Alert type="info" title="暂无可用登录方式" description="当前认证服务未返回可用登录方式，请联系系统管理员检查登录管理配置。" showIcon />
        )}
      </AuthShell>
    );
  }

  const authService = loginBadge.authService;

  if (tenantEntryOpen) {
    return (
      <AuthShell>
        <TenantLoginEntryPanel
          authService={authService}
          returnPath={loginRedirectPath}
          onBack={() => setTenantEntryOpen(false)}
          isCurrentAuthScope={() => activeAuthScope.current === authScope}
          onTenantResolved={applyTenantSelection}
        />
      </AuthShell>
    );
  }

  const showTenantLoginEntry = unifiedCredentials && config?.tenantEnabled && !config.lockedTenantCode && !selectedTenantCode
    && (typeof authService.resolveTenantLoginEntry === 'function' || typeof authService.getInit === 'function');

  return (
    <AuthShell>
      <Flex vertical gap={16}>
        {unifiedCredentials && config?.tenantEnabled && targetTenantCode && (
          <Typography.Text>登录企业：{targetTenantCode}</Typography.Text>
        )}
        {unifiedCredentials && configLoadFailed && (
          <Alert type="warning" title="无法加载登录配置。" showIcon
            action={<Button onClick={reloadConfig}>重试</Button>} />
        )}
        {loginError && <Alert type="error" title={loginError} showIcon />}
        <LoginMethodSwitcher
          methods={methods}
          authService={authService}
          config={config}
          loginBadgeContext={loginBadge}
          registerPath={loginBadge.registerPath}
          autoLogin={autoLogin}
          onAutoLoginChange={setAutoLogin}
          onLoginSuccess={handleLoginSuccess}
          onExtraSuccess={handleExtraSuccess}
          tenantCode={targetTenantCode}
          returnPath={loginRedirectPath}
          isCurrentAuthScope={() => activeAuthScope.current === authScope}
        />
        {showTenantLoginEntry && (
          <Flex vertical gap={8}>
            <Divider plain style={{ margin: '4px 0' }}>或</Divider>
            <Button block size="large" icon={<ApartmentOutlined aria-hidden />} onClick={() => setTenantEntryOpen(true)}>
              企业登录
            </Button>
          </Flex>
        )}
      </Flex>
    </AuthShell>
  );
}

interface LoginMethodSwitcherProps {
  methods: LoginMethodDescriptor[];
  authService: AuthService | null;
  config: AuthInitResp | null;
  loginBadgeContext: ReturnType<typeof useNebulaLoginBadge>;
  registerPath: string | undefined;
  autoLogin: boolean;
  onAutoLoginChange: (value: boolean) => void;
  onLoginSuccess: LoginSuccessHandler;
  onExtraSuccess: ExtraSuccessHandler;
  tenantCode?: string;
  returnPath?: string;
  isCurrentAuthScope: () => boolean;
}

function LoginMethodSwitcher({
  methods,
  authService,
  config,
  loginBadgeContext,
  registerPath,
  autoLogin,
  onAutoLoginChange,
  onLoginSuccess,
  onExtraSuccess,
  tenantCode,
  returnPath,
  isCurrentAuthScope,
}: LoginMethodSwitcherProps) {
  const { token } = theme.useToken();
  // 用户名、手机号、邮箱使用表单页签；OAuth 与扩展登录保留在「其他登录方式」。
  const primaryMethods = useMemo(() => methods.filter(isPrimaryFormDescriptor), [methods]);
  const otherMethods = useMemo(() => methods.filter((method) => !isPrimaryFormDescriptor(method)), [methods]);
  const primaryDefaultKey = useMemo(
    () => primaryMethods.find((method) => method.method === 'password')?.key ?? primaryMethods[0]?.key ?? null,
    [primaryMethods],
  );
  const initialKey = useMemo(() => {
    if (primaryDefaultKey) return primaryDefaultKey;
    return otherMethods.find((method) => method.kind === 'extra')?.key ?? null;
  }, [otherMethods, primaryDefaultKey]);

  const [activeKey, setActiveKey] = useState<string | null>(initialKey);
  const [directRedirectLoadingKey, setDirectRedirectLoadingKey] = useState<string | null>(null);
  const [directRedirectError, setDirectRedirectError] = useState<string | null>(null);
  const mounted = useRef(false);
  const previousAuthService = useRef(authService);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (previousAuthService.current !== authService) {
      previousAuthService.current = authService;
      setDirectRedirectLoadingKey(null);
      setDirectRedirectError(null);
    }
  }, [authService]);

  // 微信扫码轮询返回的会话里包着 loginResult，拆包后走统一登录成功处理
  const onWechatWebLoginSuccess = useCallback(
    async (result: WechatWebStatusResp) => {
      if (!result.loginResult || !await onLoginSuccess(result.loginResult, 'wechat')) throw new Error('Invalid WeChat login result');
    },
    [onLoginSuccess],
  );

  useEffect(() => {
    setActiveKey(initialKey);
  }, [initialKey]);

  const activePrimary = primaryMethods.find((method) => method.key === activeKey);
  const activeOther = activePrimary ? undefined : methods.find((method) => method.key === activeKey);
  const canGoBack = Boolean(activeOther) && primaryMethods.length > 0;
  // 注册与租户账号找回只适用于租户账号登录，平台账号登录不展示这两个入口。
  const showsTenantAccountLinks = activePrimary?.method === 'password';
  const showsRegistration = config?.usernameRegisterAllowed === true;

  const tabItems = useMemo(
    () => primaryMethods.map((method) => ({ key: method.key, label: method.label, children: null })),
    [primaryMethods],
  );

  if (methods.length === 0) {
    return <Alert type="info" title="暂无可用登录方式" description="当前认证服务未返回可用登录方式，请联系系统管理员检查登录管理配置。" showIcon />;
  }

  const handlePrimaryMethodChange = (key: string) => {
    setActiveKey(key);
    setDirectRedirectError(null);
  };

  const handleOtherMethodClick = async (method: LoginMethodDescriptor) => {
    if (authService && isDirectRedirectOAuthDescriptor(method)) {
      setDirectRedirectLoadingKey(method.key);
      setDirectRedirectError(null);
      const provider = method.method;

      try {
        const authorizeUrl = await prepareOAuthRedirect(
          provider === 'enterprise-github' ? 'github' : provider,
          authService,
          {
            scope: provider === 'enterprise-github' ? 'ENTERPRISE' : 'PLATFORM',
            tenantCode,
            returnPath: authService.unifiedCredentials ? returnPath : undefined,
            persist: autoLogin,
            isCurrent: () => mounted.current && isCurrentAuthScope(),
          });
        if (mounted.current && isCurrentAuthScope()) redirectToAuthorizeUrl(authorizeUrl);
      } catch (caught: unknown) {
        if (!(caught instanceof Error)) throw caught;
        if (mounted.current && isCurrentAuthScope()) {
          setDirectRedirectError(provider === 'oidc' ? '企业 OIDC 登录发起失败，请稍后重试。' : 'GitHub 登录发起失败，请稍后重试。');
          setDirectRedirectLoadingKey(null);
        }
      }
      return;
    }

    setDirectRedirectError(null);
    setActiveKey(method.key);
  };

  const renderActivePanel = () => {
    if (!activeOther) return null;

    if (activeOther.kind === 'extra') {
      return (
        <ExtraBadgePanel
          badge={activeOther.badge}
          onSuccess={onExtraSuccess}
          loginBadgeContext={loginBadgeContext}
        />
      );
    }

    return authService ? (
      <LoginMethodPanel
        method={activeOther.method}
        authService={authService}
        onSuccess={onLoginSuccess}
        onWechatSuccess={onWechatWebLoginSuccess}
        config={config}
        autoLogin={autoLogin}
        onAutoLoginChange={onAutoLoginChange}
        tenantCode={tenantCode}
        returnPath={returnPath}
      />
    ) : null;
  };

  return (
    <Flex vertical gap={token.marginMD}>
      {canGoBack ? (
        <Button
          type="link"
          size="small"
          icon={<ArrowLeftOutlined aria-hidden />}
          onClick={() => handlePrimaryMethodChange(primaryDefaultKey ?? activeKey ?? '')}
          style={{ alignSelf: 'flex-start', paddingInline: 0 }}
        >
          返回
        </Button>
      ) : null}

      {showsTenantAccountLinks && showsRegistration && registerPath ? (
        <Flex
          justify="flex-end"
          style={{
            position: 'absolute',
            top: token.paddingSM,
            right: token.paddingSM,
            zIndex: 1,
          }}
        >
          <Link to={registerPath}>注册</Link>
        </Flex>
      ) : null}

      {primaryMethods.length > 0 && activePrimary ? (
        <Tabs
          activeKey={activePrimary.key}
          centered
          items={tabItems}
          tabBarGutter={token.marginMD}
          tabBarStyle={{ marginBottom: 0 }}
          type="line"
          onChange={handlePrimaryMethodChange}
          onTabClick={handlePrimaryMethodChange}
        />
      ) : null}

      {activeOther ? renderActivePanel() : activePrimary && authService ? (
        <LoginMethodPanel
          method={activePrimary.method}
          authService={authService}
          onSuccess={onLoginSuccess}
          onWechatSuccess={onWechatWebLoginSuccess}
          config={config}
          autoLogin={autoLogin}
          onAutoLoginChange={onAutoLoginChange}
          tenantCode={tenantCode}
          returnPath={returnPath}
        />
      ) : null}
      {otherMethods.length > 0 ? (
        <Flex align="center" justify="center" gap={token.marginXXS} wrap="wrap">
          <Typography.Text type="secondary">其他登录方式：</Typography.Text>
          {otherMethods.map((method) => {
            const active = activeOther?.key === method.key;
            return (
              <Tooltip key={method.key} title={method.label}>
                <Button
                  aria-label={method.label}
                  shape="circle"
                  size="large"
                  type="text"
                  icon={getLoginMethodIcon(method)}
                  loading={directRedirectLoadingKey === method.key}
                  disabled={directRedirectLoadingKey !== null && directRedirectLoadingKey !== method.key}
                  onClick={() => {
                    void handleOtherMethodClick(method);
                  }}
                  style={{
                    color: active ? token.colorPrimary : token.colorTextSecondary,
                    fontSize: token.fontSizeHeading4,
                    width: token.controlHeightLG,
                    height: token.controlHeightLG,
                  }}
                />
              </Tooltip>
            );
          })}
        </Flex>
      ) : null}

      {directRedirectError ? <Typography.Text type="danger" data-testid="github-direct-redirect-error">{directRedirectError}</Typography.Text> : null}
    </Flex>
  );
}

interface LoginMethodPanelProps {
  method: BuiltInLoginMethodKey;
  authService: AuthService;
  onSuccess: LoginSuccessHandler;
  onWechatSuccess: WechatWebSuccessHandler;
  config: AuthInitResp | null;
  autoLogin: boolean;
  onAutoLoginChange: (value: boolean) => void;
  tenantCode?: string;
  returnPath?: string;
}

function LoginMethodPanel({
  method,
  authService,
  onSuccess,
  onWechatSuccess,
  config,
  autoLogin,
  onAutoLoginChange,
  tenantCode,
  returnPath,
}: LoginMethodPanelProps) {
  switch (method) {
    case 'password':
      return (
        <CredentialsPanel
          accountLabel="用户名"
          accountPlaceholder="请输入用户名"
          accountPrefix={<UserOutlined aria-hidden />}
          accountRequiredMessage="请输入用户名"
          login={(values) => authService.login({ ...values, ...(tenantCode ? { tenantCode } : {}) })}
          onSuccess={onSuccess}
          autoLogin={autoLogin}
          onAutoLoginChange={onAutoLoginChange}
          showForgotPassword
        />
      );
    case 'phone':
      return (
        <PhonePanel
          authService={authService}
          onSuccess={onSuccess}
          sendInterval={config?.phoneSendIntervalSeconds ?? 60}
          tenantCode={tenantCode}
        />
      );
    case 'email':
      return (
        <EmailPanel
          authService={authService}
          onSuccess={onSuccess}
          sendInterval={config?.emailSendIntervalSeconds ?? 60}
          tenantCode={tenantCode}
        />
      );
    case 'github':
      return <OAuthRedirectPanel authService={authService} provider="github" />;
    case 'enterprise-github':
      return <OAuthRedirectPanel authService={authService} provider="github" scope="ENTERPRISE" tenantCode={tenantCode} />;
    case 'wechat':
      return <WechatWebPanel authService={authService} onSuccess={onWechatSuccess} tenantCode={tenantCode}
        returnPath={authService.unifiedCredentials ? returnPath : undefined} />;
    case 'enterprise-wechat':
      return <WechatWebPanel authService={authService} onSuccess={onWechatSuccess} tenantCode={tenantCode}
        scope="ENTERPRISE" returnPath={authService.unifiedCredentials ? returnPath : undefined} />;
    case 'oidc':
      return <OAuthRedirectPanel authService={authService} provider="oidc" tenantCode={tenantCode} />;
  }
}

interface CredentialsPanelProps {
  accountLabel: string;
  accountPlaceholder: string;
  accountPrefix: ReactNode;
  accountRequiredMessage: string;
  login: (values: LoginReq) => Promise<LoginResp>;
  onSuccess: LoginSuccessHandler;
  autoLogin: boolean;
  onAutoLoginChange: (value: boolean) => void;
  showForgotPassword?: boolean;
}

function CredentialsPanel({
  accountLabel,
  accountPlaceholder,
  accountPrefix,
  accountRequiredMessage,
  login,
  onSuccess,
  autoLogin,
  onAutoLoginChange,
  showForgotPassword = false,
}: CredentialsPanelProps) {
  const [loading, setLoading] = useState(false);
  const [form] = Form.useForm();

  const handleSubmit = async (values: LoginReq) => {
    setLoading(true);
    try {
      const result = await login(values);
      await onSuccess(result);
    } catch {
      // Request client already surfaces API failures through the global notice path.
    } finally {
      setLoading(false);
    }
  };

  return (
    <Form form={form} onFinish={handleSubmit} layout="vertical">
      <Form.Item name="username" rules={[{ required: true, message: accountRequiredMessage }]}>
        <Input
          aria-label={accountLabel}
          autoComplete="username"
          prefix={accountPrefix}
          placeholder={accountPlaceholder}
          size="large"
        />
      </Form.Item>
      <Form.Item name="password" rules={[{ required: true, message: '请输入密码' }]}>
        <Input.Password
          aria-label="密码"
          autoComplete="current-password"
          prefix={<LockOutlined aria-hidden />}
          placeholder="请输入密码"
          size="large"
        />
      </Form.Item>
      <Form.Item style={{ marginBottom: 24 }}>
        <Flex justify="space-between" align="center" gap={8}>
          <Checkbox checked={autoLogin} onChange={(event) => onAutoLoginChange(event.target.checked)}>
            自动登录
          </Checkbox>
          {showForgotPassword ? <Link to="/forgot-password">忘记密码？</Link> : null}
        </Flex>
      </Form.Item>
      <Form.Item style={{ marginBottom: 0 }}>
        <Button type="primary" htmlType="submit" loading={loading} block size="large">
          登录
        </Button>
      </Form.Item>
    </Form>
  );
}

interface PhonePanelProps {
  authService: AuthService;
  onSuccess: LoginSuccessHandler;
  sendInterval: number;
  tenantCode?: string;
}

function PhonePanel({ authService, onSuccess, sendInterval, tenantCode }: PhonePanelProps) {
  const [loading, setLoading] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [form] = Form.useForm();
  const tenantLoginAvailable = Boolean(authService.personPhoneLogin && authService.sendPersonPhoneCode);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setTimeout(() => setCountdown((value) => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  const handleSendCode = async () => {
    const phone = form.getFieldValue('phone');
    if (!phone) return;

    if (!authService.sendPersonPhoneCode) {
      setError('手机号验证码发送暂不可用，请联系管理员。');
      return;
    }

    setSendingCode(true);
    setError(null);
    try {
      await authService.sendPersonPhoneCode({ phone, purpose: 'PERSON_LOGIN', ...(tenantCode ? { tenantCode } : {}) });
      setCountdown(sendInterval);
    } finally {
      setSendingCode(false);
    }
  };

  const handleSubmit = async (values: { phone: string; code: string }) => {
    setLoading(true);
    setError(null);
    try {
      if (!authService.personPhoneLogin) {
        setError('手机号验证码登录暂不可用，请联系管理员。');
        return;
      }
      const result = await authService.personPhoneLogin({ ...values, ...(tenantCode ? { tenantCode } : {}) });
      await onSuccess(result, 'person-otp');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Form form={form} onFinish={handleSubmit} layout="vertical">
      {!tenantLoginAvailable ? (
        <Alert type="warning" showIcon title="手机号验证码登录暂不可用，请联系管理员。" />
      ) : null}
      {error ? <Alert type="error" showIcon title={error} /> : null}
      <Form.Item name="phone" rules={[{ required: true, message: '请输入手机号' }]}>
        <Input
          aria-label="手机号"
          autoComplete="tel"
          prefix={<MobileOutlined aria-hidden />}
          placeholder="请输入手机号"
          size="large"
        />
      </Form.Item>
      <Form.Item label="验证码" name="code" rules={[{ required: true, message: '请输入验证码' }]}>
        <Flex gap={8}>
          <Input aria-label="验证码" className="flex-1" size="large" />
          <Button
            onClick={handleSendCode}
            loading={sendingCode}
            disabled={countdown > 0 || !tenantLoginAvailable}
            size="large"
          >
            {countdown > 0 ? `${countdown}s` : '发送验证码'}
          </Button>
        </Flex>
      </Form.Item>
      <Form.Item style={{ marginBottom: 0 }}>
        <Button
          type="primary"
          htmlType="submit"
          loading={loading}
          disabled={!tenantLoginAvailable}
          block
          size="large"
        >
          登录
        </Button>
      </Form.Item>
    </Form>
  );
}

interface EmailPanelProps {
  authService: AuthService;
  onSuccess: LoginSuccessHandler;
  sendInterval: number;
  tenantCode?: string;
}

function EmailPanel({ authService, onSuccess, sendInterval, tenantCode }: EmailPanelProps) {
  const [loading, setLoading] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [form] = Form.useForm();
  const tenantLoginAvailable = Boolean(authService.personEmailLogin && authService.sendPersonEmailCode);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setTimeout(() => setCountdown((value) => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  const handleSendCode = async () => {
    const email = form.getFieldValue('email');
    if (!email) return;

    if (!authService.sendPersonEmailCode) {
      setError('邮箱验证码发送暂不可用，请联系管理员。');
      return;
    }

    setSendingCode(true);
    setError(null);
    try {
      await authService.sendPersonEmailCode({ email, purpose: 'PERSON_LOGIN', ...(tenantCode ? { tenantCode } : {}) });
      setCountdown(sendInterval);
    } finally {
      setSendingCode(false);
    }
  };

  const handleSubmit = async (values: { email: string; code: string }) => {
    setLoading(true);
    setError(null);
    try {
      if (!authService.personEmailLogin) {
        setError('邮箱验证码登录暂不可用，请联系管理员。');
        return;
      }
      const result = await authService.personEmailLogin({ ...values, ...(tenantCode ? { tenantCode } : {}) });
      await onSuccess(result, 'person-otp');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Form form={form} onFinish={handleSubmit} layout="vertical">
      {!tenantLoginAvailable ? (
        <Alert type="warning" showIcon title="邮箱验证码登录暂不可用，请联系管理员。" />
      ) : null}
      {error ? <Alert type="error" showIcon title={error} /> : null}
      <Form.Item name="email" rules={[{ required: true, message: '请输入邮箱' }]}>
        <Input
          aria-label="邮箱"
          autoComplete="email"
          prefix={<MailOutlined aria-hidden />}
          placeholder="请输入邮箱"
          size="large"
        />
      </Form.Item>
      <Form.Item label="验证码" name="code" rules={[{ required: true, message: '请输入验证码' }]}>
        <Flex gap={8}>
          <Input aria-label="验证码" className="flex-1" size="large" />
          <Button
            onClick={handleSendCode}
            loading={sendingCode}
            disabled={countdown > 0 || !tenantLoginAvailable}
            size="large"
          >
            {countdown > 0 ? `${countdown}s` : '发送验证码'}
          </Button>
        </Flex>
      </Form.Item>
      <Form.Item style={{ marginBottom: 0 }}>
        <Button
          type="primary"
          htmlType="submit"
          loading={loading}
          disabled={!tenantLoginAvailable}
          block
          size="large"
        >
          登录
        </Button>
      </Form.Item>
    </Form>
  );
}

interface ExtraBadgePanelProps {
  badge: NebulaExtraLoginBadge;
  onSuccess: ExtraSuccessHandler;
  loginBadgeContext: ReturnType<typeof useNebulaLoginBadge>;
}

function ExtraBadgePanel({ badge, onSuccess, loginBadgeContext }: ExtraBadgePanelProps) {
  const handleBadgeSuccess = useCallback(
    async (response?: ExtraLoginResult) => {
      await onSuccess(response);
    },
    [onSuccess],
  );

  return <>{badge.render({ onSuccess: handleBadgeSuccess, loginBadge: loginBadgeContext })}</>;
}
