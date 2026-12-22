import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequestClient } from '../src/request/client.ts';
import { createHttpError, isBusinessError } from '../src/request/errors.ts';
import type { HttpTransport, HttpResponse, TransportRequest } from '../src/request/types.ts';

function envelope<T>(data: T) {
  return { code: '0', message: 'success', data };
}

test('RequestClientTest.testClientTypeHeaderInjected', async () => {
  const requests: TransportRequest[] = [];
  const transport: HttpTransport = {
    async request(req): Promise<HttpResponse> {
      requests.push(req);
      return { status: 200, data: envelope({ ok: true }), headers: {} };
    },
  };
  const client = createRequestClient({ transport, getAccessToken: () => 'token-1' });

  await client.request({ method: 'GET', url: '/api/a' });
  await client.request({ method: 'GET', url: '/api/b' });

  assert.equal(requests.length, 2);
  assert.equal(requests[0]!.headers['X-Client-Type'], 'APP');
  assert.equal(requests[1]!.headers['X-Client-Type'], 'APP');
  assert.equal(requests[0]!.headers.Authorization, 'Bearer token-1');
});

test('RequestClientTest.testAnonymousEndpointHasNoAuthorization', async () => {
  const requests: TransportRequest[] = [];
  const transport: HttpTransport = {
    async request(req): Promise<HttpResponse> {
      requests.push(req);
      return { status: 200, data: envelope({ ok: true }), headers: {} };
    },
  };
  const client = createRequestClient({ transport, getAccessToken: () => 'token-1' });
  await client.request({ method: 'GET', url: '/api/frontend/init' });
  assert.equal(requests[0]!.headers.Authorization, undefined);
});

test('RequestClientTest.testSingleFlightRefresh', async () => {
  let token = 'old';
  let refreshCount = 0;
  const transport: HttpTransport = {
    async request(req): Promise<HttpResponse> {
      if (req.headers.Authorization === 'Bearer old') {
        throw createHttpError(401, 'expired');
      }
      return { status: 200, data: envelope({ url: req.url }), headers: {} };
    },
  };
  const client = createRequestClient({
    transport,
    getAccessToken: () => token,
    refreshAccessToken: async () => {
      refreshCount += 1;
      await new Promise((resolve) => setTimeout(resolve, 5));
      token = 'new';
      return 'new';
    },
  });

  const results = await Promise.all([
    client.request<{ url: string }>({ method: 'GET', url: '/api/a' }),
    client.request<{ url: string }>({ method: 'GET', url: '/api/b' }),
    client.request<{ url: string }>({ method: 'GET', url: '/api/c' }),
  ]);

  assert.equal(refreshCount, 1, '并发 3 个 401 只触发 1 次刷新');
  assert.deepEqual(results.map((item) => item.url), ['/api/a', '/api/b', '/api/c']);
});

test('RequestClientTest.testRefreshFailedClearsSession', async () => {
  let unauthorizedCount = 0;
  let unauthorizedToken: string | null | undefined;
  const transport: HttpTransport = {
    async request(): Promise<HttpResponse> {
      throw createHttpError(401, 'expired');
    },
  };
  const client = createRequestClient({
    transport,
    getAccessToken: () => 'old',
    refreshAccessToken: async () => null,
    onUnauthorized: (_error, rejectedAccessToken) => {
      unauthorizedCount += 1;
      unauthorizedToken = rejectedAccessToken;
    },
  });

  await assert.rejects(() => client.request({ method: 'GET', url: '/api/a' }));
  assert.equal(unauthorizedCount, 1);
  assert.equal(unauthorizedToken, 'old');
});

test('RequestClientTest.unauthorized callback receives the token used by the failed request', async () => {
  let accessToken = 'old-session';
  let rejectedToken: string | null | undefined;
  const client = createRequestClient({
    transport: {
      async request(): Promise<HttpResponse> { throw createHttpError(401, 'expired'); },
    },
    getAccessToken: () => accessToken,
    refreshAccessToken: async () => null,
    onUnauthorized: (_error, token) => { rejectedToken = token; },
  });

  await assert.rejects(() => client.request({ method: 'GET', url: '/api/business' }));
  assert.equal(rejectedToken, 'old-session');
  assert.equal(accessToken, 'old-session');
});

test('RequestClientTest.stale 401 does not refresh or retry with a newer session', async () => {
  let accessToken = 'old-session';
  let rejectRequest: ((error: Error) => void) | undefined;
  let signalRequest: (() => void) | undefined;
  const requestStarted = new Promise<void>((resolve) => { signalRequest = resolve; });
  let transportCalls = 0;
  let refreshes = 0;
  let rejectedToken: string | null | undefined;
  const client = createRequestClient({
    transport: {
      request(): Promise<HttpResponse> {
        transportCalls += 1;
        if (transportCalls > 1) {
          return Promise.resolve({ status: 200, data: { code: '0', data: 'retry' }, headers: {} });
        }
        return new Promise((_resolve, reject) => {
          rejectRequest = reject;
          signalRequest?.();
        });
      },
    },
    getAccessToken: () => accessToken,
    refreshAccessToken: async () => { refreshes += 1; return 'unexpected'; },
    onUnauthorized: (_error, token) => { rejectedToken = token; },
  });
  const pending = client.request({ method: 'GET', url: '/api/business' });
  await requestStarted;
  accessToken = 'new-session';
  rejectRequest?.(createHttpError(401, 'expired'));

  await assert.rejects(() => pending);
  assert.equal(refreshes, 0);
  assert.equal(rejectedToken, undefined, 'stale 401 must not trigger an unauthorized handler for a newer session');
  assert.equal(accessToken, 'new-session');
});

test('RequestClientTest.refresh callback is bound to the token rejected by the request', async () => {
  let accessToken = 'old-session';
  let reads = 0;
  let callbackToken: string | null | undefined;
  let refreshNetworkCalls = 0;
  const client = createRequestClient({
    transport: {
      async request(): Promise<HttpResponse> { throw createHttpError(401, 'expired'); },
    },
    getAccessToken: () => {
      reads += 1;
      if (reads === 2) {
        const rejectedToken = accessToken;
        accessToken = 'new-session';
        return rejectedToken;
      }
      return accessToken;
    },
    refreshAccessToken: async (rejectedToken) => {
      callbackToken = rejectedToken;
      if (accessToken !== rejectedToken) return null;
      refreshNetworkCalls += 1;
      return 'refreshed-token';
    },
  });

  await assert.rejects(() => client.request({ method: 'GET', url: '/api/business' }));
  assert.equal(callbackToken, 'old-session');
  assert.equal(refreshNetworkCalls, 0);
  assert.equal(accessToken, 'new-session');
});

test('RequestClientTest.failed refresh does not notify unauthorized after session replacement', async () => {
  let accessToken = 'old-session';
  let finishRefresh: ((token: null) => void) | undefined;
  let signalRefresh: (() => void) | undefined;
  const refreshStarted = new Promise<void>((resolve) => { signalRefresh = resolve; });
  let unauthorizedCount = 0;
  const client = createRequestClient({
    transport: {
      async request(): Promise<HttpResponse> { throw createHttpError(401, 'expired'); },
    },
    getAccessToken: () => accessToken,
    refreshAccessToken: () => new Promise<null>((resolve) => {
      finishRefresh = resolve;
      signalRefresh?.();
    }),
    onUnauthorized: () => { unauthorizedCount += 1; },
  });
  const pending = client.request({ method: 'GET', url: '/api/business' });
  await refreshStarted;
  accessToken = 'new-session';
  finishRefresh?.(null);

  await assert.rejects(() => pending);
  assert.equal(unauthorizedCount, 0);
  assert.equal(accessToken, 'new-session');
});

test('RequestClientTest.testRefreshNotRecursive', async () => {
  let refreshCount = 0;
  const transport: HttpTransport = {
    async request(): Promise<HttpResponse> {
      throw createHttpError(401, 'expired');
    },
  };
  const client = createRequestClient({
    transport,
    getAccessToken: () => 'old',
    refreshAccessToken: async () => {
      refreshCount += 1;
      return 'new';
    },
  });

  await assert.rejects(() =>
    client.request({ method: 'POST', url: '/api/auth/refresh', skipAuthRefresh: true }),
  );
  assert.equal(refreshCount, 0, '刷新请求自身 401 不得再触发刷新');
});

test('RequestClientTest.testBusinessErrorPropagatesCodeAndMessage', async () => {
  const errors: { code: string; message: string }[] = [];
  const transport: HttpTransport = {
    async request(): Promise<HttpResponse> {
      return { status: 200, data: { code: 'auth.18002', message: '无权限', data: null }, headers: {} };
    },
  };
  const client = createRequestClient({
    transport,
    onBusinessError: (message, code) => errors.push({ code, message }),
  });

  await assert.rejects(
    () => client.request({ method: 'GET', url: '/api/a' }),
    (error: unknown) => isBusinessError(error) && error.code === 'auth.18002' && error.message === '无权限',
  );
  assert.deepEqual(errors, [{ code: 'auth.18002', message: '无权限' }]);
});
