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
import { useCallback, useEffect, useMemo, useState } from 'react';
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
  type FrontendLoginConfigResp,
  type LoginResp,
} from '../packages/client-sdk/index.ts';
import { applyInitI18n, runBootstrap, type BootstrapResult } from './src/bootstrap/index.ts';
import { createAppRuntimeConfig } from './src/config/app-config.ts';
import {
  BindingRequiredError,
  createLoginService,
  isUsernameRegisterAllowed,
  shouldShowTenantCodeInput,
} from './src/auth/login-service.ts';
import { extractTenantCode } from './src/auth/tenant-code.ts';
import { createProfileService } from './src/auth/profile-service.ts';
import { createPushService } from './src/push/push-service.ts';
import { createNativePushTokenProvider } from './src/push/native-push-token.ts';
import { createTenantPushCoordinator } from './src/push/tenant-push-coordinator.ts';
import { PermissionProvider } from './src/auth/usePermission.tsx';
import { mapMenuToNavigation } from './src/navigation/menu-to-nav.ts';
import { AccountSecurityScreen } from './src/screens/AccountSecurityScreen.tsx';
import { BindingScreen } from './src/screens/BindingScreen.tsx';
import { LoginScreen } from './src/screens/LoginScreen.tsx';
import { ProfileScreen } from './src/screens/ProfileScreen.tsx';
import { LanguageSettingsScreen } from './src/settings/LanguageSettingsScreen.tsx';
import { RegisterScreen } from './src/screens/RegisterScreen.tsx';
import { TabRoutesScreen } from './src/screens/TabRoutesScreen.tsx';
import { TenantSwitchScreen } from './src/screens/TenantSwitchScreen.tsx';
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
  onUnauthorized: () => {
    void sessionManager.clear();
  },
  refreshAccessToken: async () => {
    const refreshToken = sessionManager.getRefreshToken();
    if (!refreshToken) return null;
    try {
      const response = await request.request<LoginResp>({
        method: 'POST',
        url: AUTH_ENDPOINTS.refresh,
        data: { refreshToken },
        skipAuthRefresh: true,
      });
      await sessionManager.save(response);
      return response.accessToken;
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
  | { status: 'anonymous'; loginConfig: FrontendLoginConfigResp | null }
  | { status: 'binding'; challenge: BindingChallenge }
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
  const [authScreen, setAuthScreen] = useState<'login' | 'register'>('login');
  const [tenantCode, setTenantCode] = useState('');

  /** 拉取匿名 init，用于登录页拿到权威登录开关。失败则回落 init 兜底默认值。 */
  const fetchLoginConfig = useCallback(async (): Promise<FrontendLoginConfigResp | null> => {
    try {
      const init = await request.request<FrontendInitResp>({
        method: 'GET',
        url: FRONTEND_ENDPOINTS.init,
        params: {
          platform: appConfig.platform,
          ...(appConfig.channel ? { channel: appConfig.channel } : {}),
        },
      });
      // 登录页也要按 init 下发切换语言/套用覆写（不额外请求任何 i18n 接口）
      await applyInitI18n(init).catch(() => undefined);
      return init.loginConfig ?? null;
    } catch {
      return null;
    }
  }, []);

  const updateTenantCode = useCallback((value: string) => {
    setTenantCode(value);
    activeTenantCode = value.trim() || undefined;
  }, []);

  /** 启动引导：恢复会话 → 有可用会话则拉 init + current-user，否则进入登录页。 */
  const boot = useCallback(async () => {
    setAuthScreen('login');
    setState({ status: 'loading' });
    await sessionManager.restore();

    if (!sessionManager.isUsable()) {
      const loginConfig = await fetchLoginConfig();
      setState({ status: 'anonymous', loginConfig });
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
      setState({ status: 'ready', bootstrap: result });
      // 租户会话建立后再注册：服务端按当前令牌的 tenant_id 落设备记录。
      void pushCoordinator.registerForCurrentTenant(sessionManager.get()?.tenantCode);
    } catch (error) {
      // current-user 失败但 token 未过期：视为网络问题，允许重试而不是直接登出。
      setState({ status: 'error', message: (error as Error).message });
    }
  }, [fetchLoginConfig]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const initialUrl = await Linking.getInitialURL().catch(() => null);
      const initialCode = extractTenantCode(initialUrl);
      if (initialCode) updateTenantCode(initialCode);
      if (!cancelled) await boot();
    })();
    const subscription = Linking.addEventListener('url', ({ url }) => {
      const code = extractTenantCode(url);
      if (!code) return;
      updateTenantCode(code);
      void boot();
    });
    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, [boot, updateTenantCode]);

  const handleLogin = useCallback(
    async (username: string, password: string) => {
      // 登录失败（账号密码错/网络异常）向 LoginScreen 抛出，页面展示服务端文案。
      try {
        await loginService.login({ username, password });
        await boot();
      } catch (error) {
        if (error instanceof BindingRequiredError) {
          setState({ status: 'binding', challenge: error.challenge });
          return;
        }
        throw error;
      }
    },
    [boot],
  );

  const handlePhoneLogin = useCallback(
    async (phone: string, code: string) => {
      try {
        await loginService.phoneLogin({ phone, code });
        await boot();
      } catch (error) {
        if (error instanceof BindingRequiredError) {
          setState({ status: 'binding', challenge: error.challenge });
          return;
        }
        throw error;
      }
    },
    [boot],
  );

  const handleEmailLogin = useCallback(
    async (email: string, code: string) => {
      try {
        await loginService.emailLogin({ email, code });
        await boot();
      } catch (error) {
        if (error instanceof BindingRequiredError) {
          setState({ status: 'binding', challenge: error.challenge });
          return;
        }
        throw error;
      }
    },
    [boot],
  );

  const handleSendPhoneCode = useCallback(async (phone: string) => {
    await loginService.sendPhoneCode(phone);
  }, []);

  const handleSendEmailCode = useCallback(async (email: string) => {
    await loginService.sendEmailCode(email);
  }, []);

  const handleRegister = useCallback(async (username: string, password: string) => {
    await loginService.register({ username, password });
  }, []);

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
      {state.status === 'anonymous' &&
        (authScreen === 'register' ? (
          <RegisterScreen
            loginConfig={state.loginConfig}
            onRegister={handleRegister}
            onBack={() => setAuthScreen('login')}
          />
        ) : (
          <LoginScreen
            loginConfig={state.loginConfig}
            onLogin={handleLogin}
            onPhoneLogin={handlePhoneLogin}
            onEmailLogin={handleEmailLogin}
            onSendPhoneCode={handleSendPhoneCode}
            onSendEmailCode={handleSendEmailCode}
            tenantCode={tenantCode}
            // 单租户部署（后端明确 tenantEnabled=false）不传 callback，登录页不渲染企业代码输入框。
            // fail-open：配置未知（init 失败 / 被 auth.19001 拦截 / loginConfig 缺失）时照常传入，
            // 否则多租户首启既拿不到配置又没有手工输入入口，用户无路可走。
            onTenantCodeChange={
              shouldShowTenantCodeInput(state.loginConfig) ? updateTenantCode : undefined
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
