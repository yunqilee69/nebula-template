import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AccountOnlyLoginError,
  BindingRequiredError,
  createLoginService,
  createTargetedAuthConfigLoader,
  getEffectiveAuthTenantCode,
  getEnabledFormLoginMethods,
  isEmailLoginEnabled,
  isEmailRegisterAllowed,
  isPhoneLoginEnabled,
  isPhoneRegisterAllowed,
  isUsernameLoginEnabled,
  isUsernameRegisterAllowed,
  validateEmailLoginInput,
  validateLoginInput,
  validatePhoneLoginInput,
  validateRegisterInput,
  validateSendEmailCodeInput,
  validateSendPhoneCodeInput,
  type LoginSessionStore,
} from '../src/auth/login-service.ts';
import { setMobileLocale, t } from '../src/i18n/index.ts';
import { createSessionManager } from '../src/session/session-manager.ts';
import { createInMemoryTokenStorage } from '../src/session/secure-storage.ts';
import type { AuthTokenSession, LoginResp } from '../../packages/client-sdk/index.ts';
import { createRequestClient } from '../src/request/client.ts';
import { createHttpError } from '../src/request/errors.ts';
import type { RequestConfig, TransportRequest } from '../src/request/types.ts';

const LOGIN_RESP: LoginResp = {
  flowStatus: 'SESSION',
  accessToken: 'at-1',
  refreshToken: 'rt-1',
  accessTokenExpiresIn: Date.now() + 60_000,
  refreshTokenExpiresIn: Date.now() + 600_000,
};

/** 记录调用并返回预设结果的假 request。 */
function fakeRequest(handler: (config: RequestConfig) => unknown) {
  const calls: RequestConfig[] = [];
  const request = async <T>(config: RequestConfig): Promise<T> => {
    calls.push(config);
    return handler(config) as T;
  };
  return { request, calls };
}

test('LoginServiceTest.testLoginSavesSessionAndTrimsUsername', async () => {
  const storage = createInMemoryTokenStorage();
  const session = createSessionManager(storage);
  const { request, calls } = fakeRequest(() => LOGIN_RESP);

  const service = createLoginService({ request, session });
  const saved = await service.login({ username: '  admin  ', password: '123456' });

  assert.equal(saved.accessToken, 'at-1');
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.method, 'POST');
  assert.equal(calls[0]!.url, '/api/auth/login');
  assert.deepEqual(calls[0]!.data, { username: 'admin', password: '123456' });
  // 必须落盘：重启后仍可恢复
  assert.equal(session.getAccessToken(), 'at-1');
  assert.ok(await storage.getItem('nebula.mobile.token-session'));
});

test('CLIENT-01: mobile password login sends only the explicit target without stored auth headers', async () => {
  const session = createSessionManager(createInMemoryTokenStorage());
  const requests: TransportRequest[] = [];
  const { request } = createRequestClient({
    transport: {
      async request(config) {
        requests.push(config);
        const response = { ...LOGIN_RESP, tenantCode: (config.body as { tenantCode?: string }).tenantCode };
        return { status: 200, headers: {}, data: { code: '0', data: response } };
      },
    },
    getAccessToken: () => 'previous-session',
    getTenantCode: () => 'previous-tenant',
  });
  const service = createLoginService({ request, session });

  await service.login({ username: 'alice', password: '123456', tenantCode: ' Acme ' });
  await service.login({ username: 'alice', password: '123456' });

  assert.deepEqual(requests.map(({ body }) => body), [
    { username: 'alice', password: '123456', tenantCode: 'acme' },
    { username: 'alice', password: '123456' },
  ]);
  for (const { headers } of requests) {
    assert.equal(headers['X-Tenant-Code'], undefined);
    assert.equal(headers.Authorization, undefined);
  }
});

test('CLIENT-01: mobile password login rejects a session for a different explicit tenant', async () => {
  const session = createSessionManager(createInMemoryTokenStorage());
  const { request } = fakeRequest(() => ({ ...LOGIN_RESP, flowStatus: 'SESSION', tenantCode: 'other' }));

  const service = createLoginService({ request, session });
  await assert.rejects(() => service.login({ username: 'alice', password: '123456', tenantCode: 'acme' }));
  assert.equal(session.get(), null);
});

test('CLIENT-02: mobile password login rejects an unclassified or expired direct session', async () => {
  const invalidResponses: LoginResp[] = [
    { ...LOGIN_RESP, flowStatus: undefined },
    { ...LOGIN_RESP, accessTokenExpiresIn: Date.now() - 1 },
    { ...LOGIN_RESP, refreshTokenExpiresIn: Date.now() - 1 },
  ];
  for (const response of invalidResponses) {
    const session = createSessionManager(createInMemoryTokenStorage());
    const { request } = fakeRequest(() => response);
    const service = createLoginService({ request, session });

    await assert.rejects(() => service.login({ username: 'alice', password: '123456' }));
    assert.equal(session.get(), null);
  }
});

test('CLIENT-02: direct SESSION must identify the explicitly requested tenant', async () => {
  const session = createSessionManager(createInMemoryTokenStorage());
  const { request } = fakeRequest(() => ({ ...LOGIN_RESP, tenantCode: undefined }));
  const service = createLoginService({ request, session });

  await assert.rejects(() => service.login({ username: 'alice', password: '123456', tenantCode: 'acme' }));
  assert.equal(session.get(), null);
});

test('CLIENT-02: ACCOUNT_ONLY produces an explicit non-business result without saving a session', async () => {
  const storage = createInMemoryTokenStorage();
  const session = createSessionManager(storage);
  await session.save(LOGIN_RESP);
  const { request } = fakeRequest(() => ({ ...LOGIN_RESP, flowStatus: 'ACCOUNT_ONLY' }));
  const service = createLoginService({ request, session });

  await assert.rejects(
    () => service.login({ username: 'alice', password: '123456' }),
    (error: unknown) => error instanceof Error && error.name === 'AccountOnlyLoginError',
  );
  assert.equal(session.get(), null);
  assert.equal(await storage.getItem('nebula.mobile.token-session'), null);
});

test('CLIENT-02: ACCOUNT_ONLY exposes only a valid in-memory invitation credential', async () => {
  const storage = createInMemoryTokenStorage();
  const session = createSessionManager(storage);
  const accountOnlyResponse: LoginResp = {
    flowStatus: 'ACCOUNT_ONLY',
    accessToken: ' person-access ',
    refreshToken: 'must-not-be-exposed-or-stored',
    accessTokenExpiresIn: Date.now() + 60_000,
    refreshTokenExpiresIn: Date.now() + 600_000,
  };
  const { request } = fakeRequest(() => accountOnlyResponse);
  const service = createLoginService({ request, session });

  await assert.rejects(
    () => service.login({ username: 'alice', password: '123456' }),
    (error: unknown) => {
      assert.equal(error instanceof Error ? error.name : '', 'AccountOnlyLoginError');
      const credential = (error as { credential?: { accessToken: string; expiresAt: number } | null }).credential;
      assert.ok(credential);
      assert.equal(credential.accessToken, 'person-access');
      assert.ok(credential.expiresAt > Date.now());
      assert.equal('refreshToken' in credential, false);
      return true;
    },
  );
  assert.equal(session.get(), null);
  assert.equal(await storage.getItem('nebula.mobile.token-session'), null);
});

test('CLIENT-02: ACCOUNT_ONLY discards an expired credential instead of exposing it', async () => {
  const storage = createInMemoryTokenStorage();
  const session = createSessionManager(storage);
  const { request } = fakeRequest(() => ({
    flowStatus: 'ACCOUNT_ONLY',
    accessToken: 'already-expired',
    refreshToken: 'never-expose-refresh-token',
    accessTokenExpiresIn: Date.now() - 1,
    refreshTokenExpiresIn: Date.now() + 600_000,
  } satisfies LoginResp));
  const service = createLoginService({ request, session });

  await assert.rejects(
    () => service.login({ username: 'alice', password: '123456' }),
    (error: unknown) => {
      assert.equal(error instanceof Error ? error.name : '', 'AccountOnlyLoginError');
      assert.equal((error as { credential?: unknown }).credential, null);
      return true;
    },
  );
  assert.equal(session.get(), null);
  assert.equal(await storage.getItem('nebula.mobile.token-session'), null);
});

test('CLIENT-02: ACCOUNT_ONLY invitation acceptance uses its restricted token without creating a business session', async () => {
  const storage = createInMemoryTokenStorage();
  const session = createSessionManager(storage);
  const calls: RequestConfig[] = [];
  const request = async <T>(config: RequestConfig): Promise<T> => {
    calls.push(config);
    if (config.url === '/api/auth/login') {
      return {
        flowStatus: 'ACCOUNT_ONLY',
        accessToken: 'account-only-access',
        refreshToken: 'must-not-be-used',
        accessTokenExpiresIn: Date.now() + 60_000,
        refreshTokenExpiresIn: Date.now() + 600_000,
      } as T;
    }
    return { status: 'ACCEPTED' } as T;
  };
  const service = createLoginService({ request, session });
  let accountAccessToken = '';
  await assert.rejects(() => service.login({ username: 'alice', password: '123456' }), (error: unknown) => {
    assert.ok(error instanceof AccountOnlyLoginError);
    assert.ok(error.credential);
    accountAccessToken = error.credential.accessToken;
    return true;
  });

  const result = await service.acceptInvitationForPerson(accountAccessToken, 'invitation-1');

  assert.equal(result.status, 'ACCEPTED');
  assert.equal(calls[0]!.url, '/api/auth/login');
  assert.equal(calls[1]!.url, '/api/auth/invitations/accept-for-person');
  assert.equal(calls[1]!.headers?.Authorization, 'Bearer account-only-access');
  assert.equal(calls[1]!.skipAuthorization, true);
  assert.equal(calls[1]!.skipAuthRefresh, true);
  assert.equal(calls[1]!.skipTenantHeader, true);
  assert.equal(session.get(), null);
  assert.equal(await storage.getItem('nebula.mobile.token-session'), null);
});

test('LoginServiceTest.testLoginRejectsEmptyInputWithoutRequest', async () => {
  const session = createSessionManager(createInMemoryTokenStorage());
  const { request, calls } = fakeRequest(() => LOGIN_RESP);
  const service = createLoginService({ request, session });

  await assert.rejects(() => service.login({ username: '', password: 'x' }), /请输入用户名/);
  await assert.rejects(() => service.login({ username: 'admin', password: '' }), /请输入密码/);
  // 断言与词表对齐（上面两句用正则匹配中文词条，切语言后仍等价）
  assert.equal(calls.length, 0, '本地校验失败不应发起请求');
});

test('LoginServiceTest.testLoginWithoutTokenFailsClosed', async () => {
  const session = createSessionManager(createInMemoryTokenStorage());
  // 服务端返回缺 token 的响应：不得留下半份会话
  const { request } = fakeRequest(() => ({ ...LOGIN_RESP, accessToken: '', refreshToken: '' }) as LoginResp);
  const service = createLoginService({ request, session });

  await assert.rejects(
    () => service.login({ username: 'admin', password: '123456' }),
    new RegExp(t('mobile.auth.errors.missingToken')),
  );
  assert.equal(session.get(), null);
});

  test('CLIENT-02: mobile cannot start a business session from a non-tenant login result', async () => {
  for (const flowStatus of ['ACCOUNT_ONLY', 'PLATFORM_SESSION']) {
    const storage = createInMemoryTokenStorage();
    const session = createSessionManager(storage);
    const { request } = fakeRequest(() => ({ ...LOGIN_RESP, flowStatus }));
    const service = createLoginService({ request, session });

    if (flowStatus === 'ACCOUNT_ONLY') {
      await assert.rejects(() => service.login({ username: 'alice', password: '123456' }), /尚未加入可访问的企业/);
    } else {
      await assert.rejects(() => service.login({ username: 'alice', password: '123456' }), /不支持此登录结果/);
    }
    assert.equal(session.get(), null);
    assert.equal(await storage.getItem('nebula.mobile.token-session'), null);
  }
});

test('CLIENT-02: tenant selection keeps only candidates and sends one anonymous continuation', async () => {
  const storage = createInMemoryTokenStorage();
  const session = createSessionManager(storage);
  const requests: TransportRequest[] = [];
  const selection = {
    flowStatus: 'TENANT_SELECTION',
    selectionTicket: 'one-use-selection-ticket',
    expiresIn: 300,
    tenants: [
      { tenantId: 'tenant-acme', code: 'acme', name: 'Acme', primaryDomain: 'acme.example.test' },
      { tenantId: 'tenant-beta', code: 'beta', name: 'Beta' },
    ],
  };
  const { request } = createRequestClient({
    transport: {
      async request(config) {
        requests.push(config);
        const data = config.url.endsWith('/continue')
          ? { ...LOGIN_RESP, flowStatus: 'SESSION', tenantId: 'tenant-beta', tenantCode: 'beta' }
          : selection;
        return { status: 200, headers: {}, data: { code: '0', data } };
      },
    },
    getAccessToken: () => 'stale-access-token',
    getTenantCode: () => 'stale-tenant',
  });
  const service = createLoginService({ request, session });

  const challenge = await service.login({ username: 'alice', password: 'secret' }).catch((error: unknown) => {
    assert.equal((error as { name?: string }).name, 'TenantSelectionRequiredError');
    return (error as { selection: unknown }).selection;
  });

  assert.deepEqual(challenge, {
    selectionTicket: 'one-use-selection-ticket',
    expiresIn: 300,
    tenants: selection.tenants,
  });
  assert.equal(session.get(), null);
  assert.equal(await storage.getItem('nebula.mobile.token-session'), null);

  const redeemed = await service.continueTenantSelection(challenge, 'tenant-beta');
  assert.equal(redeemed.tenantId, 'tenant-beta');
  assert.equal(redeemed.tenantCode, 'beta');
  assert.deepEqual(requests.map(({ method, url, body, headers }) => ({ method, url, body, headers })), [
    {
      method: 'POST',
      url: '/api/auth/login',
      body: { username: 'alice', password: 'secret' },
      headers: {
        Accept: 'application/json',
        'X-Client-Type': 'APP',
        'Accept-Language': 'zh-CN,zh',
      },
    },
    {
      method: 'POST',
      url: '/api/auth/tenant-selection/continue',
      body: { selectionTicket: 'one-use-selection-ticket', tenantId: 'tenant-beta' },
      headers: {
        Accept: 'application/json',
        'X-Client-Type': 'APP',
        'Accept-Language': 'zh-CN,zh',
      },
    },
  ]);
  assert.equal(session.get()?.tenantId, 'tenant-beta');
  assert.ok(await storage.getItem('nebula.mobile.token-session'));
  await assert.rejects(() => service.continueTenantSelection(challenge, 'tenant-beta'));
  assert.equal(requests.length, 2, 'a consumed ticket must never be submitted again');
});

test('CLIENT-02: tenant selection rejects unlisted candidates without spending the ticket', async () => {
  const session = createSessionManager(createInMemoryTokenStorage());
  const { request } = fakeRequest(() => ({
    flowStatus: 'TENANT_SELECTION',
    selectionTicket: 'selection-1',
    expiresIn: 300,
    tenants: [
      { tenantId: 'tenant-a', code: 'a', name: 'A' },
      { tenantId: 'tenant-b', code: 'b', name: 'B' },
    ],
  }));
  const service = createLoginService({ request, session });
  const challenge = await service.login({ username: 'alice', password: 'secret' }).catch((error: unknown) =>
    (error as { selection: unknown }).selection,
  );

  await assert.rejects(() => service.continueTenantSelection(challenge, 'tenant-c'));
  assert.equal(session.get(), null);
});

test('CLIENT-02: tenant selection refuses mismatched redemption and does not persist tokens', async () => {
  const storage = createInMemoryTokenStorage();
  const session = createSessionManager(storage);
  let calls = 0;
  const { request } = fakeRequest(() => {
    calls++;
    return calls === 1
      ? {
        flowStatus: 'TENANT_SELECTION', selectionTicket: 'selection-1', expiresIn: 300,
        tenants: [
          { tenantId: 'tenant-a', code: 'a', name: 'A' },
          { tenantId: 'tenant-b', code: 'b', name: 'B' },
        ],
      }
      : { ...LOGIN_RESP, flowStatus: 'SESSION', tenantId: 'tenant-b', tenantCode: 'other' };
  });
  const service = createLoginService({ request, session });
  const challenge = await service.login({ username: 'alice', password: 'secret' }).catch((error: unknown) =>
    (error as { selection: unknown }).selection,
  );

  await assert.rejects(() => service.continueTenantSelection(challenge, 'tenant-a'));
  assert.equal(session.get(), null);
  assert.equal(await storage.getItem('nebula.mobile.token-session'), null);
});

test('CLIENT-02: cancelled redemption cannot clear a later successful login session', async () => {
  const storage = createInMemoryTokenStorage();
  const session = createSessionManager(storage);
  let finishRedemption: ((response: LoginResp) => void) | undefined;
  let calls = 0;
  const { request } = fakeRequest((config) => {
    calls++;
    if (config.url === '/api/auth/tenant-selection/continue') {
      return new Promise<LoginResp>((resolve) => { finishRedemption = resolve; });
    }
    if (calls === 1) {
      return {
        flowStatus: 'TENANT_SELECTION',
        selectionTicket: 'selection-1',
        expiresIn: 300,
        tenants: [
          { tenantId: 'tenant-a', code: 'a', name: 'A' },
          { tenantId: 'tenant-b', code: 'b', name: 'B' },
        ],
      };
    }
    return { ...LOGIN_RESP, flowStatus: 'SESSION', tenantId: 'tenant-b', tenantCode: 'b' };
  });
  const service = createLoginService({ request, session });
  let challenge;
  try {
    await service.login({ username: 'alice', password: 'secret' });
  } catch (error) {
    challenge = (error as { selection: typeof challenge }).selection;
  }
  assert.ok(challenge);

  const staleRedemption = service.continueTenantSelection(challenge, 'tenant-a');
  await Promise.resolve();
  service.cancelTenantSelection(challenge);
  const latestLogin = await service.login({ username: 'alice', password: 'secret' });
  assert.equal(latestLogin.tenantId, 'tenant-b');
  assert.equal(session.get()?.accessToken, 'at-1');

  finishRedemption?.({
    ...LOGIN_RESP,
    flowStatus: 'SESSION',
    tenantId: 'tenant-a',
    tenantCode: 'a',
  });
  await assert.rejects(staleRedemption);
  assert.equal(session.get()?.accessToken, 'at-1');
  assert.equal(session.get()?.tenantId, 'tenant-b');
  assert.ok((await storage.getItem('nebula.mobile.token-session'))?.includes('"tenantCode":"b"'));
});

test('CLIENT-02: a delayed failed-redemption clear is serialized before a newer login save', async () => {
  const storage = createInMemoryTokenStorage();
  const underlyingSession = createSessionManager(storage);
  let finishClear: (() => void) | undefined;
  let notifyClearStarted: (() => void) | undefined;
  const clearStarted = new Promise<void>((resolve) => { notifyClearStarted = resolve; });
  const session: LoginSessionStore = {
    save: (response) => underlyingSession.save(response),
    getAccessToken: () => underlyingSession.getAccessToken(),
    clearIfAccessToken: (token) => underlyingSession.clearIfAccessToken(token),
    clear: async () => {
      notifyClearStarted?.();
      await new Promise<void>((resolve) => { finishClear = resolve; });
      await underlyingSession.clear();
    },
  };
  let calls = 0;
  const { request } = fakeRequest((config) => {
    calls++;
    if (config.url === '/api/auth/tenant-selection/continue') {
      return { ...LOGIN_RESP, flowStatus: 'SESSION', tenantId: 'tenant-a', tenantCode: 'wrong-code' };
    }
    if (calls === 1) {
      return {
        flowStatus: 'TENANT_SELECTION', selectionTicket: 'selection-1', expiresIn: 300,
        tenants: [
          { tenantId: 'tenant-a', code: 'a', name: 'A' },
          { tenantId: 'tenant-b', code: 'b', name: 'B' },
        ],
      };
    }
    return { ...LOGIN_RESP, flowStatus: 'SESSION', tenantId: 'tenant-b', tenantCode: 'b' };
  });
  const service = createLoginService({ request, session });
  const challenge = await service.login({ username: 'alice', password: 'secret' }).catch((error: unknown) =>
    (error as { selection: unknown }).selection,
  );

  const failedRedemption = service.continueTenantSelection(challenge, 'tenant-a');
  await clearStarted;
  const newerLogin = service.login({ username: 'alice', password: 'secret' });
  await Promise.resolve();
  finishClear?.();
  const saved = await newerLogin;
  await assert.rejects(failedRedemption);
  assert.equal(saved.tenantId, 'tenant-b');
  assert.equal(underlyingSession.get()?.tenantCode, 'b');
  assert.ok((await storage.getItem('nebula.mobile.token-session'))?.includes('"tenantCode":"b"'));
});

test('LoginServiceTest.testBindingChallengeDoesNotPersistPartialSession', async () => {
  const session = createSessionManager(createInMemoryTokenStorage());
  const { request } = fakeRequest(() => ({
    bindingRequired: true,
    bindingReason: 'NO_LINK',
    bindingTicket: 'ticket-1',
    tenantCode: 'acme',
    proposedUsername: 'alice',
  }) as LoginResp);
  const service = createLoginService({ request, session });

  await assert.rejects(
    () => service.login({ username: 'alice', password: '123456' }),
    (error: unknown) => {
      assert.ok(error instanceof BindingRequiredError);
      assert.equal(error.challenge.bindingTicket, 'ticket-1');
      assert.equal(error.challenge.tenantCode, 'acme');
      return true;
    },
  );
  assert.equal(session.get(), null, '绑定挑战不得落租户会话');
});

test('LoginServiceTest.testLogoutClearsSessionEvenWhenServerFails', async () => {
  const session = createSessionManager(createInMemoryTokenStorage());
  await session.save(LOGIN_RESP);
  assert.equal(session.getAccessToken(), 'at-1');

  const { request, calls } = fakeRequest(() => {
    throw new Error('server down');
  });
  const service = createLoginService({ request, session });

  await service.logout();

  assert.equal(calls[0]!.url, '/api/auth/logout');
  assert.equal(calls[0]!.skipAuthRefresh, true);
  assert.equal(calls[0]!.headers?.Authorization, 'Bearer at-1');
  assert.equal(session.get(), null, '服务端登出失败也必须清空本地会话');
});

test('CLIENT-02: logout invalidates an in-flight login before its response can commit', async () => {
  const session = createSessionManager(createInMemoryTokenStorage());
  let resolveLogin: ((value: LoginResp) => void) | undefined;
  const request = async <T>(config: RequestConfig): Promise<T> => {
    if (config.url === '/api/auth/logout') return undefined as T;
    return new Promise<T>((resolve) => { resolveLogin = resolve as (value: LoginResp) => void; });
  };
  const service = createLoginService({ request, session });
  const pendingLogin = service.login({ username: 'alice', password: 'secret' });
  const pendingLogout = service.logout();
  resolveLogin?.(LOGIN_RESP);

  await pendingLogout;
  await assert.rejects(pendingLogin);
  assert.equal(session.get(), null);
});

test('mobile fetches auth config with a normalized explicit tenant and bypasses stale tenant headers', async () => {
  const session = createSessionManager(createInMemoryTokenStorage());
  const { request, calls } = fakeRequest(() => ({
    usernameEnabled: true,
    phoneEnabled: false,
    lockedTenantCode: 'host-tenant',
  }));
  const service = createLoginService({ request, session });

  const config = await service.fetchAuthConfig(' ACME ');
  assert.deepEqual(calls[0], {
    method: 'GET',
    url: '/api/auth/get-auth-config',
    params: { tenantCode: 'acme' },
    skipAuthRefresh: true,
    skipAuthorization: true,
    skipTenantHeader: true,
  });
  assert.equal(config?.usernameEnabled, true);
  assert.equal(config?.lockedTenantCode, 'host-tenant');
});

test('mobile ignores an auth config response for an older tenant target', async () => {
  const pending: Array<(value: { usernameEnabled: boolean; lockedTenantCode?: string }) => void> = [];
  const loader = createTargetedAuthConfigLoader(() => new Promise((resolve) => pending.push(resolve)));

  const first = loader.load('alpha');
  const second = loader.load('beta');
  pending[1]!({ usernameEnabled: false });
  assert.deepEqual(await second, { tenantCode: 'beta', config: { usernameEnabled: false } });
  pending[0]!({ usernameEnabled: true, lockedTenantCode: 'alpha' });
  assert.equal(await first, null);
});

test('mobile locked auth tenant takes precedence over an editable tenant draft', () => {
  assert.equal(getEffectiveAuthTenantCode({ lockedTenantCode: ' HOST ' }, 'stale-draft'), 'host');
  assert.equal(getEffectiveAuthTenantCode({}, ' ACME '), 'acme');
});

test('LoginServiceTest.testUsernameLoginEnabledDefaultsOpen', () => {
  // 配置缺失按开放处理：服务端仍会把关，客户端不要先把自己锁死
  assert.equal(isUsernameLoginEnabled(null), true);
  assert.equal(isUsernameLoginEnabled(undefined), true);
  assert.equal(isUsernameLoginEnabled({}), true);
  assert.equal(isUsernameLoginEnabled({ usernameEnabled: false }), false);
});

test('LoginServiceTest.testValidateLoginInputDoesNotEnforcePasswordLength', () => {
  // 密码长度是注册口径，登录侧不得拦截历史短密码（默认 admin 口令就是 6 位）
  assert.deepEqual(validateLoginInput({ username: 'admin', password: '123456' }), { ok: true });
});

const personOtpCases = [
  {
    channel: 'phone',
    send: (service: ReturnType<typeof createLoginService>, tenantCode?: string) =>
      service.sendPhoneCode(' +8613800138000 ', tenantCode),
    login: (service: ReturnType<typeof createLoginService>, tenantCode?: string) =>
      service.phoneLogin({ phone: ' +8613800138000 ', code: ' 123456 ', tenantCode }),
    contact: { phone: '+8613800138000' },
    code: '123456',
  },
  {
    channel: 'email',
    send: (service: ReturnType<typeof createLoginService>, tenantCode?: string) =>
      service.sendEmailCode(' user@example.com ', tenantCode),
    login: (service: ReturnType<typeof createLoginService>, tenantCode?: string) =>
      service.emailLogin({ email: ' user@example.com ', code: ' 654321 ', tenantCode }),
    contact: { email: 'user@example.com' },
    code: '654321',
  },
];

for (const { channel, send, login, contact, code } of personOtpCases) {
  test(`mobile person ${channel} OTP uses the same explicit target for send and login`, async () => {
    const session = createSessionManager(createInMemoryTokenStorage());
    const requests: TransportRequest[] = [];
    const { request } = createRequestClient({
      transport: {
        async request(config) {
          requests.push(config);
          const data = config.url.endsWith('-login')
            ? { ...LOGIN_RESP, flowStatus: 'SESSION', tenantCode: 'acme' }
            : null;
          return { status: 200, headers: {}, data: { code: '0', data } };
        },
      },
      getAccessToken: () => 'previous-session',
      getTenantCode: () => 'previous-tenant',
    });
    const service = createLoginService({ request, session });

    await send(service, ' Acme ');
    const saved = await login(service, ' Acme ');
    await send(service, '   ');
    await login(service);

    const sendUrl = `/api/auth/person/send-${channel}-code`;
    const loginUrl = `/api/auth/person/${channel}-login`;
    assert.deepEqual(requests.map(({ method, url, body }) => ({ method, url, body })), [
      { method: 'POST', url: sendUrl, body: { ...contact, purpose: 'PERSON_LOGIN', tenantCode: 'acme' } },
      { method: 'POST', url: loginUrl, body: { ...contact, code, tenantCode: 'acme' } },
      { method: 'POST', url: sendUrl, body: { ...contact, purpose: 'PERSON_LOGIN' } },
      { method: 'POST', url: loginUrl, body: { ...contact, code } },
    ]);
    for (const { headers } of requests) {
      assert.equal(headers['X-Tenant-Code'], undefined);
      assert.equal(headers.Authorization, undefined);
    }
    assert.equal(saved.accessToken, 'at-1');
    assert.equal(session.getAccessToken(), 'at-1');
  });

  test(`mobile person ${channel} OTP does not refresh an unrelated session on HTTP 401`, async () => {
    const session = createSessionManager(createInMemoryTokenStorage());
    await session.save(LOGIN_RESP);
    let refreshes = 0;
    const { request } = createRequestClient({
      transport: {
        async request() {
          throw createHttpError(401, 'Rejected');
        },
      },
      getAccessToken: () => session.getAccessToken(),
      refreshAccessToken: async () => { refreshes++; return null; },
      onUnauthorized: (_error, rejectedAccessToken) => {
        if (rejectedAccessToken) void session.clearIfAccessToken(rejectedAccessToken);
      },
    });
    const service = createLoginService({ request, session });

    await assert.rejects(() => send(service, 'acme'), /Rejected/);
    await assert.rejects(() => login(service, 'acme'), /Rejected/);
    assert.equal(refreshes, 0);
    assert.equal(session.getAccessToken(), 'at-1');
  });

  test(`mobile person ${channel} OTP rejects a session for a different explicit target`, async () => {
    const session = createSessionManager(createInMemoryTokenStorage());
    const { request } = fakeRequest(() => ({ ...LOGIN_RESP, flowStatus: 'SESSION', tenantCode: 'other' }));
    const service = createLoginService({ request, session });

    await assert.rejects(() => login(service, 'acme'), /不支持此登录结果/);
    assert.equal(session.get(), null);
  });
}

test('mobile registration sends global credentials with an explicit enterprise or server-resolved target', async () => {
  const session = createSessionManager(createInMemoryTokenStorage());
  const requests: TransportRequest[] = [];
  const { request } = createRequestClient({
    transport: {
      async request(config) {
        requests.push(config);
        return { status: 200, headers: {}, data: { code: '0', data: 'user-1' } };
      },
    },
    getAccessToken: () => 'previous-session',
    getTenantCode: () => 'previous-tenant',
  });
  const service = createLoginService({ request, session });
  const credentials = {
    platformUsername: ' newuser ',
    platformDisplayName: ' New User ',
    platformPassword: ' Password123! ',
  };

  assert.equal(await service.register({ ...credentials, tenantCode: ' Acme ' }), 'user-1');
  assert.equal(await service.register(credentials), 'user-1');
  const registration = {
    platformUsername: 'newuser',
    platformDisplayName: 'New User',
    platformPassword: ' Password123! ',
  };
  assert.deepEqual(requests.map(({ method, url, body }) => ({ method, url, body })), [
    { method: 'POST', url: '/api/auth/register', body: { ...registration, tenantCode: 'acme' } },
    { method: 'POST', url: '/api/auth/register', body: registration },
  ]);
  for (const { headers } of requests) {
    assert.equal(headers['X-Tenant-Code'], undefined);
    assert.equal(headers.Authorization, undefined);
  }
  assert.equal(session.get(), null);
});

test('mobile registration requires a nonblank display name before sending', async () => {
  const session = createSessionManager(createInMemoryTokenStorage());
  const { request, calls } = fakeRequest(() => 'user-1');
  const service = createLoginService({ request, session });
  await assert.rejects(
    () => service.register({
      platformUsername: 'newuser',
      platformDisplayName: '  ',
      platformPassword: 'Password123!',
    }),
    /请输入展示名/,
  );
  assert.equal(calls.length, 0);
});

test('LoginServiceTest.testPhoneEmailValidationOnlyRejectsEmpty', () => {
  // 校验文案来自词表（服务层不写死中文）：这里断言「等于当前语言的词条」而不是字面量
  assert.deepEqual(validatePhoneLoginInput({ phone: '', code: '123456' }), {
    ok: false,
    message: t('mobile.auth.errors.phoneRequired'),
  });
  assert.deepEqual(validatePhoneLoginInput({ phone: '13800138000', code: '' }), {
    ok: false,
    message: t('mobile.auth.errors.codeRequired'),
  });
  assert.deepEqual(validatePhoneLoginInput({ phone: '13800138000', code: '123456' }), { ok: true });

  assert.deepEqual(validateEmailLoginInput({ email: '', code: '123456' }), {
    ok: false,
    message: t('mobile.auth.errors.emailRequired'),
  });
  assert.deepEqual(validateEmailLoginInput({ email: 'user@example.com', code: '' }), {
    ok: false,
    message: t('mobile.auth.errors.codeRequired'),
  });
  assert.deepEqual(validateEmailLoginInput({ email: 'user@example.com', code: '123456' }), {
    ok: true,
  });

  assert.deepEqual(validateSendPhoneCodeInput('   '), {
    ok: false,
    message: t('mobile.auth.errors.phoneRequired'),
  });
  assert.deepEqual(validateSendEmailCodeInput(null), {
    ok: false,
    message: t('mobile.auth.errors.emailRequired'),
  });
});

test('LoginServiceTest.testRegisterValidationUsesServerPasswordLength', () => {
  assert.deepEqual(
    validateRegisterInput({
      platformUsername: 'newuser',
      platformDisplayName: 'New User',
      platformPassword: '12345678',
      confirmPassword: '12345678',
    }),
    { ok: true },
  );

  assert.deepEqual(
    validateRegisterInput({
      platformUsername: 'newuser',
      platformDisplayName: 'New User',
      platformPassword: '12345678',
      confirmPassword: 'different',
    }),
    { ok: false, message: t('mobile.auth.errors.passwordMismatch') },
  );

  assert.deepEqual(
    validateRegisterInput(
      { platformUsername: 'newuser', platformDisplayName: 'New User', platformPassword: '12345678' },
      { usernamePasswordMinLength: 10, usernamePasswordMaxLength: 20 },
    ),
    { ok: false, message: t('mobile.auth.errors.passwordTooShort', { min: 10 }) },
  );

  assert.deepEqual(
    validateRegisterInput(
      { platformUsername: 'newuser', platformDisplayName: 'New User', platformPassword: '123456789012345678901' },
      { usernamePasswordMinLength: 8, usernamePasswordMaxLength: 20 },
    ),
    { ok: false, message: t('mobile.auth.errors.passwordTooLong', { max: 20 }) },
  );
});

test('LoginServiceTest.testValidationMessagesFollowCurrentLocale', async () => {
  // 兜底文案随语言切换：英文界面不会冒出中文校验提示，也不会渲染出裸 key
  await setMobileLocale('en-US');
  try {
    const en = validateLoginInput({ username: '', password: 'x' });
    assert.equal(en.ok, false);
    assert.equal(en.message, 'Enter your username');
    assert.notEqual(en.message, 'mobile.auth.errors.usernameRequired');

    const tooShort = validateRegisterInput(
      { platformUsername: 'a', platformDisplayName: 'A', platformPassword: '1' },
      { usernamePasswordMinLength: 8 },
    );
    assert.equal(tooShort.message, 'Password must be at least 8 characters');
  } finally {
    await setMobileLocale('zh-CN');
  }
});

test('LoginServiceTest.testEnabledMethodsFollowConfig', () => {
  // 配置缺失时保守回落到用户名密码，与 createFallbackLoginConfig 一致
  assert.deepEqual(getEnabledFormLoginMethods(null), ['username']);
  assert.deepEqual(getEnabledFormLoginMethods({}), ['username']);

  assert.deepEqual(
    getEnabledFormLoginMethods({
      phoneEnabled: true,
      usernameEnabled: false,
      emailEnabled: true,
    }),
    ['phone', 'email'],
  );
  assert.deepEqual(
    getEnabledFormLoginMethods({
      phoneEnabled: false,
      usernameEnabled: false,
      emailEnabled: false,
    }),
    [],
  );
});

test('LoginServiceTest.testLoginAndRegisterGuardsAreConservative', () => {
  assert.equal(isPhoneLoginEnabled({ phoneEnabled: true }), true);
  assert.equal(isPhoneLoginEnabled({}), false);
  assert.equal(isEmailLoginEnabled({ emailEnabled: true }), true);
  assert.equal(isEmailLoginEnabled({}), false);

  assert.equal(isPhoneRegisterAllowed({ phoneRegisterAllowed: true }), true);
  assert.equal(isPhoneRegisterAllowed({}), false);
  assert.equal(isEmailRegisterAllowed({ emailRegisterAllowed: true }), true);
  assert.equal(isEmailRegisterAllowed({}), false);
  assert.equal(isUsernameRegisterAllowed({ usernameRegisterAllowed: true }), true);
  assert.equal(isUsernameRegisterAllowed({}), false);
  // 用户名登录仍按「缺失即开放」处理，保持既有口径
  assert.equal(isUsernameLoginEnabled({}), true);
});

/** 便于类型检查：确保自定义 session 只需 save/clear 两个方法。 */
const _minimalSession: LoginSessionStore = {
  getAccessToken(): string | null { return null; },
  async clearIfAccessToken(): Promise<boolean> { return false; },
  async save(): Promise<AuthTokenSession | null> {
    return null;
  },
  async clear(): Promise<void> {},
};
void _minimalSession;
