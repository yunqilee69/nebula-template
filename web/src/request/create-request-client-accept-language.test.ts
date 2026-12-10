import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { createRequestClient } from './create-request-client';

vi.mock('@/utils/auth/token-session', () => ({
  getStoredAccessToken: vi.fn(() => null),
  getStoredRefreshToken: vi.fn(() => null),
  saveAuthTokens: vi.fn(),
  clearAuthTokens: vi.fn(),
}));

vi.mock('@/utils/auth/session-expired', () => ({
  notifySessionExpired: vi.fn(),
}));

vi.mock('@/providers/notice', () => ({
  notice: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

import { useLocaleStore } from '@/stores/locale-store';
import { requestClient } from './request';

function mockAdapter(
  handler: (config: InternalAxiosRequestConfig) => AxiosResponse | Promise<AxiosResponse>,
) {
  return (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
    const result = handler(config);
    return result instanceof Promise ? result : Promise.resolve(result);
  };
}

function makeResponse(
  config: InternalAxiosRequestConfig,
  status = 200,
  data: unknown = {},
): AxiosResponse {
  return { data, status, statusText: 'OK', headers: {}, config };
}

function make401Error(config: InternalAxiosRequestConfig) {
  return Object.assign(new Error('Unauthorized'), {
    response: makeResponse(config, 401),
    config,
    isAxiosError: true,
    toJSON: () => ({}),
  });
}

const ACCEPT_LANGUAGE_HEADER = 'Accept-Language';

describe('createRequestClient Accept-Language', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    useLocaleStore.getState().setLocale('zh-CN');
  });

  it('injects the Accept-Language header from getAcceptLanguage', async () => {
    let capturedConfig: InternalAxiosRequestConfig | undefined;

    const client = createRequestClient({ getAcceptLanguage: () => 'en-US' });

    client.defaults.adapter = mockAdapter((config) => {
      capturedConfig = config;
      return makeResponse(config);
    });

    await client.get('/me');

    expect(capturedConfig!.headers.get(ACCEPT_LANGUAGE_HEADER)).toBe('en-US');
  });

  it('omits Accept-Language when the source has no locale', async () => {
    let capturedConfig: InternalAxiosRequestConfig | undefined;

    const client = createRequestClient({ getAcceptLanguage: () => undefined });

    client.defaults.adapter = mockAdapter((config) => {
      capturedConfig = config;
      return makeResponse(config);
    });

    await client.get('/public');

    expect(capturedConfig!.headers.get(ACCEPT_LANGUAGE_HEADER)).toBeUndefined();
  });

  it('reads the locale on every request so a language switch applies to the next call', async () => {
    let locale: string | undefined = 'zh-CN';
    const seen: unknown[] = [];

    const client = createRequestClient({ getAcceptLanguage: () => locale });

    client.defaults.adapter = mockAdapter((config) => {
      seen.push(config.headers.get(ACCEPT_LANGUAGE_HEADER));
      return makeResponse(config);
    });

    await client.get('/first');

    locale = 'en-US';
    await client.get('/second');

    expect(seen).toEqual(['zh-CN', 'en-US']);
  });

  it('keeps Accept-Language on the request replayed after a token refresh', async () => {
    const seen: unknown[] = [];
    let locale = 'en-US';

    const client = createRequestClient({
      getToken: () => 'old-token',
      refreshToken: () => Promise.resolve('new-token'),
      getAcceptLanguage: () => locale,
    });

    client.defaults.adapter = mockAdapter((config) => {
      seen.push(config.headers.get(ACCEPT_LANGUAGE_HEADER));

      if (seen.length === 1) {
        return Promise.reject(make401Error(config));
      }

      return makeResponse(config, 200, { ok: true });
    });

    await expect(client.get('/protected')).resolves.toMatchObject({ data: { ok: true } });

    expect(seen).toEqual(['en-US', 'en-US']);
  });

  it('re-sends the latest locale on the replay so a switch during refresh is honored', async () => {
    const seen: unknown[] = [];
    let locale = 'zh-CN';

    const client = createRequestClient({
      getToken: () => 'old-token',
      refreshToken: async () => {
        locale = 'en-US';
        return 'new-token';
      },
      getAcceptLanguage: () => locale,
    });

    client.defaults.adapter = mockAdapter((config) => {
      seen.push(config.headers.get(ACCEPT_LANGUAGE_HEADER));

      if (seen.length === 1) {
        return Promise.reject(make401Error(config));
      }

      return makeResponse(config, 200, { ok: true });
    });

    await client.get('/protected');

    expect(seen).toEqual(['zh-CN', 'en-US']);
  });
});

describe('global request client Accept-Language', () => {
  afterEach(() => {
    vi.useRealTimers();
    useLocaleStore.getState().setLocale('zh-CN');
  });

  it('sends the locale-store value and follows language switches', async () => {
    const seen: unknown[] = [];

    requestClient.defaults.adapter = mockAdapter((config) => {
      seen.push(config.headers.get(ACCEPT_LANGUAGE_HEADER));
      return makeResponse(config);
    });

    await requestClient.get('/api/ping');

    useLocaleStore.getState().setLocale('en-US');
    await requestClient.get('/api/ping');

    expect(seen).toEqual(['zh-CN', 'en-US']);
  });
});
