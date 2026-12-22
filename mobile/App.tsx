/**
 * 应用入口（组合根）。
 *
 * <p>本文件是**应用壳**：把运行时配置、传输层、会话、请求客户端、登录服务、
 * 启动引导与导航组装起来。业务页面在 `src/screens/` 下按 `component` 字符串注册。</p>
 *
 * <p>状态机：`loading → anonymous(登录页) → ready(主界面) → error(可重试)`。
 * 权限码与角色码来自 `current-user`，通过 `PermissionProvider` 下发给
 * `<Access>` / `usePermission()`；菜单按 `MENU:{code}:Allow` 逐项守卫。</p>
 *
 * <p>依赖 React Native / React Navigation 运行时，未纳入 `tsc` 编译图
 * （见基座交付边界）；被它组装的纯逻辑模块均有单测覆盖。</p>
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Button, Linking, Platform, Text, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  AUTH_ENDPOINTS,
  FRONTEND_ENDPOINTS,
  type BindingChallenge,
  type CompleteBindingReq,
  type CurrentUserResp,
  type FrontendInitResp,
  type LoginResp,
} from '../packages/client-sdk/index.ts';
import { applyInitI18n, runBootstrap, type BootstrapResult } from './src/bootstrap/index.ts';
import { createAppRuntimeConfig } from './src/config/app-config.ts';
import {
  AccountOnlyLoginError,
  BindingRequiredError,
  createLoginService,
  createTargetedAuthConfigLoader,
  getEffectiveAuthTenantCode,
  isUsernameRegisterAllowed,
  shouldShowTenantCodeInput,
  TenantSelectionRequiredError,
  type TenantSelectionChallenge,
  type MobileLoginConfig,
  type AccountOnlyCredential,
} from './src/auth/login-service.ts';
import { createAccountOnlyInvitationFlow } from './src/auth/account-only-credential.ts';
import { extractTenantCode } from './src/auth/tenant-code.ts';
import { createProfileService } from './src/auth/profile-service.ts';
import { createPushService } from './src/push/push-service.ts';
import { createNativePushTokenProvider } from './src/push/native-push-token.ts';
import { createTenantPushCoordinator } from './src/push/tenant-push-coordinator.ts';
import { PermissionProvider } from './src/auth/usePermission.tsx';
import { mapMenuToNavigation } from './src/navigation/menu-to-nav.ts';
import { AccountSecurityScreen } from './src/screens/AccountSecurityScreen.tsx';
import { AccountOnlyScreen } from './src/screens/AccountOnlyScreen.tsx';
import { BindingScreen } from './src/screens/BindingScreen.tsx';
import { LoginScreen } from './src/screens/LoginScreen.tsx';
import { ProfileScreen } from './src/screens/ProfileScreen.tsx';
import { LanguageSettingsScreen } from './src/settings/LanguageSettingsScreen.tsx';
import { RegisterScreen } from './src/screens/RegisterScreen.tsx';
import { TabRoutesScreen } from './src/screens/TabRoutesScreen.tsx';
import { TenantSwitchScreen } from './src/screens/TenantSwitchScreen.tsx';
import { TenantSelectionScreen } from './src/screens/TenantSelectionScreen.tsx';
import { createRequestClient } from './src/request/client.ts';
import { createFetchTransport } from './src/request/transport.ts';
import { createNativeSecureTokenStorage } from './src/session/secure-storage-rn.ts';
import { createSessionManager } from './src/session/session-manager.ts';
import { useI18n } from './src/i18n/use-i18n.ts';

/**
 * 运行时配置：baseURL 按平台推导（Android 模拟器走 10.0.2.2），
 * 真机/生产由构建时注入覆盖，禁止把凭据写死入库。
 */
const appConfig = createAppRuntimeConfig({ os: Platform.OS });

const sessionManager = createSessionManager(createNativeSecureTokenStorage());

/** 手工输入的企业代码；未通过子域名/深链解析租户时，匿名请求用它定位租户。 */
let activeTenantCode: string | undefined;

const request = createRequestClient({
  transport: createFetchTransport({ baseURL: appConfig.baseURL }),
  clientType: appConfig.clientType,
  getAccessToken: () => sessionManager.getAccessToken(),
  getTenantCode: () => activeTenantCode,
  onUnauthorized: (_error, rejectedAccessToken) => {
    if (rejectedAccessToken) void sessionManager.clearIfAccessToken(rejectedAccessToken);
  },
  refreshAccessToken: async (rejectedAccessToken) => {
    if (!rejectedAccessToken || sessionManager.getAccessToken() !== rejectedAccessToken) return null;
    const refreshToken = sessionManager.getRefreshToken();
    if (!refreshToken) return null;
    try {
      const response = await request.request<LoginResp>({
        method: 'POST',
        url: AUTH_ENDPOINTS.refresh,
        data: { refreshToken },
        skipAuthRefresh: true,
        skipAuthorization: true,
      });
      const saved = await sessionManager.saveIfRefreshToken(response, refreshToken);
      return saved?.accessToken ?? null;
    } catch {
      return null;
    }
  },
});

const loginService = createLoginService({ request: request.request, session: sessionManager });
const profileService = createProfileService({ request: request.request });
const pushService = createPushService({ request: request.request });
const pushCoordinator = createTenantPushCoordinator({
  pushService,
  tokenProvider: createNativePushTokenProvider(),
});

type BootState =
  | { status: 'loading' }
  | {
      status: 'anonymous';
      loginConfig: MobileLoginConfig | null;
      configTenantCode?: string;
      configLoading?: boolean;
    }
  | { status: 'binding'; challenge: BindingChallenge }
  | { status: 'tenant-selection'; challenge: TenantSelectionChallenge }
  | { status: 'account-only'; message: string; credential: AccountOnlyCredential | null }
  | { status: 'ready'; bootstrap: BootstrapResult }
  | { status: 'error'; message: string };

const Tab = createBottomTabNavigator();
const ProfileStack = createNativeStackNavigator();

/** 「我的」Tab 内部栈：个人中心 → 账号安全。 */
interface ProfileTabProps {
  bootstrap: BootstrapResult;
  onLogout: () => Promise<void>;
  onSwitchTenant: (tenantCode: string) => Promise<void>;
}

/** 「我的」Tab 内部栈：个人中心 → 账号安全 / 平台账号 / 切换企业。 */
function ProfileTab({ bootstrap, onLogout, onSwitchTenant }: ProfileTabProps) {
  const { t } = useI18n();
  const tenantCode = sessionManager.get()?.tenantCode;
  return (
    <ProfileStack.Navigator>
      <ProfileStack.Screen name="ProfileOverview" options={{ title: '我的' }}>
        {({ navigation }) => (
          <ProfileScreen
            user={bootstrap.currentUser}
            tenant={bootstrap.init.tenant}
            permissionCodes={bootstrap.permissionCodes}
            roleCodes={bootstrap.roleCodes}
            request={request.request}
            onLogout={onLogout}
            onSwitchTenant={onSwitchTenant}
            onOpenAccountSecurity={() => navigation.navigate('AccountSecurity')}
            onOpenTenantSwitch={() => navigation.navigate('TenantSwitch')}
            onOpenLanguageSettings={() => navigation.navigate('LanguageSettings')}
          />
        )}
      </ProfileStack.Screen>
      <ProfileStack.Screen name="AccountSecurity" options={{ title: '账号安全' }}>
        {() => <AccountSecurityScreen profileService={profileService} />}
      </ProfileStack.Screen>
      <ProfileStack.Screen name="LanguageSettings" options={{ title: t('mobile.settings.languageTitle') }}>
        {() => <LanguageSettingsScreen init={bootstrap.init} request={request.request} />}
      </ProfileStack.Screen>
      <ProfileStack.Screen name="TenantSwitch" options={{ title: '切换企业' }}>
        {() => (
          <TenantSwitchScreen currentTenantCode={tenantCode} onSwitch={onSwitchTenant} />
        )}
      </ProfileStack.Screen>
    </ProfileStack.Navigator>
  );
}

/** 主界面：权限上下文 + 菜单驱动的底部 Tab + 「我的」。 */
function MainApp({ bootstrap, onLogout, onSwitchTenant }: {
  bootstrap: BootstrapResult;
  onLogout: () => Promise<void>;
  onSwitchTenant: (tenantCode: string) => Promise<void>;
}) {
  const mapping = useMemo(() => mapMenuToNavigation(bootstrap.menuTree), [bootstrap.menuTree]);
  const permissionProps = useMemo(
    () => ({ permissions: bootstrap.permissionCodes, roles: bootstrap.roleCodes }),
    [bootstrap.permissionCodes, bootstrap.roleCodes],
  );

  return (
    <PermissionProvider {...permissionProps}>
      <NavigationContainer>
        <Tab.Navigator>
          {mapping.tabs.map((tab) => (
            <Tab.Screen key={tab.key} name={tab.key} options={{ title: tab.title }}>
              {() => <TabRoutesScreen tab={tab} />}
            </Tab.Screen>
          ))}
          <Tab.Screen name="__profile" options={{ title: '我的', headerShown: false }}>
            {() => <ProfileTab bootstrap={bootstrap} onLogout={onLogout} onSwitchTenant={onSwitchTenant} />}
          </Tab.Screen>
        </Tab.Navigator>
      </NavigationContainer>
    </PermissionProvider>
  );
}

export default function App() {
  const [state, setState] = useState<BootState>({ status: 'loading' });
  const { t } = useI18n();
  const [authScreen, setAuthScreen] = useState<'login' | 'register'>('login');
  const [tenantCode, setTenantCode] = useState('');
  const accountCredentialLeaseRef = useRef<ReturnType<typeof createAccountOnlyInvitationFlow> | null>(null);
  const lockedTenantCodeRef = useRef<string | undefined>(undefined);
  const bootGeneration = useRef(0);
  const authConfigLoader = useMemo(
    () => createTargetedAuthConfigLoader((target) => loginService.fetchAuthConfig(target)),
    [],
  );
  const initI18nGeneration = useRef(0);

  /** 保留 init 的语言初始化，同时从权威 auth-config 接口按业务目标取登录开关。 */
  const fetchLoginConfig = useCallback(async (target?: string) => {
    const generation = ++initI18nGeneration.current;
    const configRequest = authConfigLoader.load(target);
    try {
      const init = await request.request<FrontendInitResp>({
        method: 'GET',
        url: FRONTEND_ENDPOINTS.init,
        params: {
          platform: appConfig.platform,
          ...(appConfig.channel ? { channel: appConfig.channel } : {}),
        },
      });
      if (generation === initI18nGeneration.current) {
        await applyInitI18n(init).catch(() => undefined);
      }
    } catch {
      // Auth config remains authoritative and can still succeed when init is tenant-gated.
    }
    return configRequest;
  }, [authConfigLoader]);

  const updateTenantCode = useCallback((value: string) => {
    if (lockedTenantCodeRef.current) return;
    const normalized = value.trim().toLowerCase();
    setTenantCode(normalized);
    activeTenantCode = normalized || undefined;
  }, []);

  const clearAccountOnlyCredential = useCallback(() => {
    accountCredentialLeaseRef.current?.clear();
    accountCredentialLeaseRef.current = null;
  }, []);

  /** 启动引导：恢复会话 → 有可用会话则拉 init + current-user，否则进入登录页。 */
  const boot = useCallback(async (explicitTarget?: string) => {
    const generation = ++bootGeneration.current;
    loginService.cancelTenantSelection();
    clearAccountOnlyCredential();
    setAuthScreen('login');
    setState({ status: 'loading' });
    await sessionManager.restore();
    if (generation !== bootGeneration.current) return;

    if (!sessionManager.isUsable()) {
      const target = lockedTenantCodeRef.current ?? explicitTarget ?? tenantCode;
      const loaded = await fetchLoginConfig(target);
      if (!loaded || generation !== bootGeneration.current) return;
      const lockedTarget = getEffectiveAuthTenantCode(loaded.config, target);
      if (loaded.config?.lockedTenantCode && lockedTarget) {
        lockedTenantCodeRef.current = lockedTarget;
        setTenantCode(lockedTarget);
        activeTenantCode = lockedTarget;
      }
      setState({ status: 'anonymous', loginConfig: loaded.config, configTenantCode: lockedTarget });
      return;
    }

    try {
      const result = await runBootstrap({
        fetchInit: () =>
          request.request<FrontendInitResp>({
            method: 'GET',
            url: FRONTEND_ENDPOINTS.init,
            params: {
              platform: appConfig.platform,
              ...(appConfig.channel ? { channel: appConfig.channel } : {}),
            },
          }),
        fetchCurrentUser: () =>
          request.request<CurrentUserResp>({ method: 'GET', url: AUTH_ENDPOINTS.currentUser }),
      });
      if (generation !== bootGeneration.current) return;
      setState({ status: 'ready', bootstrap: result });
      // 租户会话建立后再注册：服务端按当前令牌的 tenant_id 落设备记录。
      void pushCoordinator.registerForCurrentTenant(sessionManager.get()?.tenantCode);
    } catch (error) {
      // current-user 失败但 token 未过期：视为网络问题，允许重试而不是直接登出。
      if (generation !== bootGeneration.current) return;
      setState({ status: 'error', message: (error as Error).message });
    }
  }, [clearAccountOnlyCredential, fetchLoginConfig, tenantCode]);

  const beginFreshLogin = useCallback(async () => {
    loginService.cancelTenantSelection();
    clearAccountOnlyCredential();
    await sessionManager.clear();
    await boot();
  }, [boot, clearAccountOnlyCredential]);

  const enterAccountOnly = useCallback((error: AccountOnlyLoginError) => {
    clearAccountOnlyCredential();
    accountCredentialLeaseRef.current = error.credential
      ? createAccountOnlyInvitationFlow(error.credential, (accessToken, token) =>
        loginService.acceptInvitationForPerson(accessToken, token))
      : null;
    setState({ status: 'account-only', message: error.message, credential: error.credential });
  }, [clearAccountOnlyCredential]);

  const handleAcceptPersonInvitation = useCallback(async (token: string) => {
    const lease = accountCredentialLeaseRef.current;
    const credential = lease?.getCredential();
    if (!credential) {
      clearAccountOnlyCredential();
      setState((previous) => previous.status === 'account-only' ? { ...previous, credential: null } : previous);
      throw new Error(t('mobile.auth.errors.accountCredentialRequired'));
    }
    const generation = bootGeneration.current;
    try {
      await lease.acceptInvitation(token);
      if (generation !== bootGeneration.current || accountCredentialLeaseRef.current !== lease) return;
      clearAccountOnlyCredential();
      setState({
        status: 'account-only',
        message: t('mobile.auth.invitationAcceptedRelogin'),
        credential: null,
      });
    } catch (error) {
      if (generation !== bootGeneration.current || accountCredentialLeaseRef.current !== lease) return;
      if (!lease.getCredential()) {
        clearAccountOnlyCredential();
        setState((previous) => previous.status === 'account-only' ? { ...previous, credential: null } : previous);
      }
      throw error;
    }
  }, [clearAccountOnlyCredential, t]);

  useEffect(() => {
    if (state.status !== 'account-only' || !state.credential) return;
    const expiryDelay = Math.max(0, state.credential.expiresAt - Date.now());
    const timer = setTimeout(() => {
      const lease = accountCredentialLeaseRef.current;
      if (lease && !lease.getCredential()) {
        clearAccountOnlyCredential();
        setState((previous) => previous.status === 'account-only' ? { ...previous, credential: null } : previous);
      }
    }, expiryDelay);
    return () => clearTimeout(timer);
  }, [clearAccountOnlyCredential, state]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const initialUrl = await Linking.getInitialURL().catch(() => null);
      const initialCode = extractTenantCode(initialUrl);
      if (initialCode) updateTenantCode(initialCode);
      if (!cancelled) await boot(initialCode);
    })();
    const subscription = Linking.addEventListener('url', ({ url }) => {
      const code = extractTenantCode(url);
      if (!code) return;
      updateTenantCode(code);
      void boot(code);
    });
    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, [boot, updateTenantCode]);

  useEffect(() => {
    if (state.status !== 'anonymous') return;
    const target = lockedTenantCodeRef.current ?? (tenantCode.trim().toLowerCase() || undefined);
    if (state.configTenantCode === target) return;
    let cancelled = false;
    setState((previous) => previous.status === 'anonymous'
      ? { ...previous, loginConfig: null, configLoading: true }
      : previous);
    void fetchLoginConfig(target).then((loaded) => {
      if (cancelled || !loaded) return;
      const lockedTarget = getEffectiveAuthTenantCode(loaded.config, target);
      if (loaded.config?.lockedTenantCode && lockedTarget) {
        lockedTenantCodeRef.current = lockedTarget;
        setTenantCode(lockedTarget);
        activeTenantCode = lockedTarget;
      }
      setState({ status: 'anonymous', loginConfig: loaded.config, configTenantCode: lockedTarget, configLoading: false });
    });
    return () => { cancelled = true; };
  }, [fetchLoginConfig, state.status, state.status === 'anonymous' ? state.configTenantCode : undefined, tenantCode]);

  const effectiveTenantCode = state.status === 'anonymous'
    ? (lockedTenantCodeRef.current ?? getEffectiveAuthTenantCode(state.loginConfig, tenantCode))
    : (lockedTenantCodeRef.current ?? (tenantCode.trim().toLowerCase() || undefined));

  const handleLogin = useCallback(
    async (username: string, password: string) => {
      // 登录失败（账号密码错/网络异常）向 LoginScreen 抛出，页面展示服务端文案。
      try {
        await loginService.login({ username, password, tenantCode: effectiveTenantCode });
        await boot();
      } catch (error) {
        if (error instanceof AccountOnlyLoginError) {
          enterAccountOnly(error);
          return;
        }
        if (error instanceof BindingRequiredError) {
          setState({ status: 'binding', challenge: error.challenge });
          return;
        }
        if (error instanceof TenantSelectionRequiredError) {
          setState({ status: 'tenant-selection', challenge: error.selection });
          return;
        }
        throw error;
      }
    },
    [boot, effectiveTenantCode, enterAccountOnly],
  );

  const handleTenantSelection = useCallback(async (tenantId: string) => {
    const selectionState = state;
    if (selectionState.status !== 'tenant-selection') return;
    const generation = bootGeneration.current;
    try {
      const session = await loginService.continueTenantSelection(selectionState.challenge, tenantId);
      if (generation !== bootGeneration.current) return;
      // Set the active anonymous target before bootstrap; authenticated requests use
      // the just-saved session, and later anonymous setup uses this same tenant.
      activeTenantCode = session.tenantCode;
      setTenantCode(session.tenantCode ?? '');
      await boot(session.tenantCode);
    } catch {
      if (generation !== bootGeneration.current) return;
      // A redemption ticket is one-use. Never retry it; return to a fresh login.
      loginService.cancelTenantSelection(selectionState.challenge);
      await boot();
    }
  }, [boot, state]);

  const handleCancelTenantSelection = useCallback((challenge: TenantSelectionChallenge) => {
    loginService.cancelTenantSelection(challenge);
    void beginFreshLogin();
  }, [beginFreshLogin]);

  const handlePhoneLogin = useCallback(
    async (phone: string, code: string) => {
      try {
        await loginService.phoneLogin({ phone, code, tenantCode: effectiveTenantCode });
        await boot();
      } catch (error) {
        if (error instanceof AccountOnlyLoginError) {
          enterAccountOnly(error);
          return;
        }
        if (error instanceof BindingRequiredError) {
          setState({ status: 'binding', challenge: error.challenge });
          return;
        }
        if (error instanceof TenantSelectionRequiredError) {
          setState({ status: 'tenant-selection', challenge: error.selection });
          return;
        }
        throw error;
      }
    },
    [boot, effectiveTenantCode, enterAccountOnly],
  );

  const handleEmailLogin = useCallback(
    async (email: string, code: string) => {
      try {
        await loginService.emailLogin({ email, code, tenantCode: effectiveTenantCode });
        await boot();
      } catch (error) {
        if (error instanceof AccountOnlyLoginError) {
          enterAccountOnly(error);
          return;
        }
        if (error instanceof BindingRequiredError) {
          setState({ status: 'binding', challenge: error.challenge });
          return;
        }
        if (error instanceof TenantSelectionRequiredError) {
          setState({ status: 'tenant-selection', challenge: error.selection });
          return;
        }
        throw error;
      }
    },
    [boot, effectiveTenantCode, enterAccountOnly],
  );

  const handleSendPhoneCode = useCallback(async (phone: string) => {
    await loginService.sendPhoneCode(phone, effectiveTenantCode);
  }, [effectiveTenantCode]);

  const handleSendEmailCode = useCallback(async (email: string) => {
    await loginService.sendEmailCode(email, effectiveTenantCode);
  }, [effectiveTenantCode]);

  const handleRegister = useCallback(async (
    platformUsername: string,
    platformDisplayName: string,
    platformPassword: string,
  ) => {
    await loginService.register({ platformUsername, platformDisplayName, platformPassword, tenantCode: effectiveTenantCode });
  }, [effectiveTenantCode]);

  const handleLogout = useCallback(async () => {
    // 必须先注销旧租户推送，再清会话：注销接口按令牌所属租户校验设备归属。
    await pushCoordinator.unregisterCurrentTenant();
    await loginService.logout();
    await boot();
  }, [boot]);

  const handleCompleteBinding = useCallback(async (payload: CompleteBindingReq) => {
    const response = await request.request<LoginResp>({
      method: 'POST',
      url: AUTH_ENDPOINTS.tenantBindingComplete,
      data: payload,
    });
    const session = await sessionManager.save(response);
    if (!session) throw new Error('关联仍待管理员审批，请审批通过后重新登录');
    await boot();
  }, [boot]);

  const handleSwitchTenant = useCallback(async (code: string) => {
    await pushCoordinator.unregisterCurrentTenant();
    await sessionManager.clear();
    updateTenantCode(code);
    setAuthScreen('login');
    await boot();
  }, [boot, updateTenantCode]);

  return (
    <SafeAreaProvider>
      {state.status === 'loading' && (
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <ActivityIndicator />
        </View>
      )}
      {state.status === 'binding' && (
        <BindingScreen
          challenge={state.challenge}
          onComplete={handleCompleteBinding}
          onCancel={() => { setState({ status: 'anonymous', loginConfig: null }); void boot(); }}
        />
      )}
      {state.status === 'tenant-selection' && (
        <TenantSelectionScreen
          challenge={state.challenge}
          onSelect={handleTenantSelection}
          onCancel={() => handleCancelTenantSelection(state.challenge)}
        />
      )}
      {state.status === 'account-only' && (
        <AccountOnlyScreen
          message={state.message}
          credential={state.credential}
          onAcceptInvitation={handleAcceptPersonInvitation}
          onBackToLogin={() => { void beginFreshLogin(); }}
        />
      )}
      {state.status === 'anonymous' &&
        (authScreen === 'register' ? (
          <RegisterScreen
            loginConfig={state.loginConfig}
            targetTenantCode={effectiveTenantCode}
            onRegister={handleRegister}
            onBack={() => setAuthScreen('login')}
          />
        ) : (
          <LoginScreen
            loginConfig={state.loginConfig}
            configLoading={state.configLoading}
            onLogin={handleLogin}
            onPhoneLogin={handlePhoneLogin}
            onEmailLogin={handleEmailLogin}
            onSendPhoneCode={handleSendPhoneCode}
            onSendEmailCode={handleSendEmailCode}
            tenantCode={effectiveTenantCode ?? tenantCode}
            // 单租户部署（后端明确 tenantEnabled=false）不传 callback，登录页不渲染企业代码输入框。
            // fail-open：配置未知（init 失败 / 被 auth.19001 拦截 / loginConfig 缺失）时照常传入，
            // 否则多租户首启既拿不到配置又没有手工输入入口，用户无路可走。
            onTenantCodeChange={
              !lockedTenantCodeRef.current && shouldShowTenantCodeInput(state.loginConfig)
                ? updateTenantCode
                : undefined
            }
            onRegister={
              isUsernameRegisterAllowed(state.loginConfig)
                ? () => setAuthScreen('register')
                : undefined
            }
          />
        ))}
      {state.status === 'error' && (
        <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 12 }}>
          <Text>{state.message}</Text>
          <Button title="重试" onPress={() => void boot()} />
        </View>
      )}
      {state.status === 'ready' && (
        <MainApp
          bootstrap={state.bootstrap}
          onLogout={handleLogout}
          onSwitchTenant={handleSwitchTenant}
        />
      )}
    </SafeAreaProvider>
  );
}
