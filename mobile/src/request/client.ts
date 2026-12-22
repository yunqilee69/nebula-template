import {
  CLIENT_TYPE_APP,
  CLIENT_TYPE_HEADER,
  isAnonymousEndpoint,
} from '../../../packages/client-sdk/index.ts';
import { translate } from '../i18n/index.ts';
import { buildAcceptLanguage } from '../i18n/locale.ts';
import { unwrapEnvelope } from './envelope.ts';
import { createHttpError, isUnauthorizedError } from './errors.ts';
import type {
  HttpResponse,
  RequestClient,
  RequestClientOptions,
  RequestConfig,
  TransportRequest,
} from './types.ts';

/**
 * 解析本次请求的 `Accept-Language`。
 *
 * <p>来源只有一个：i18n 层维护的当前生效语言（可用 `getLocale` 注入更精确的取值），
 * 再经 `buildAcceptLanguage` 补上主语言兜底（`zh-CN,zh`）。
 * <b>请求层不自己拼语言</b>，否则界面切换语言后后端 message 会滞后一类语言。</p>
 */
function resolveRequestLocale(options: RequestClientOptions): string {
  const locale = options.getLocale?.() ?? options.locale;
  return buildAcceptLanguage(locale);
}

function buildHeaders(
  config: RequestConfig,
  accessToken: string | null | undefined,
  options: RequestClientOptions,
): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    [CLIENT_TYPE_HEADER]: options.clientType ?? CLIENT_TYPE_APP,
  };
  const acceptLanguage = resolveRequestLocale(options);
  if (acceptLanguage) headers['Accept-Language'] = acceptLanguage;
  if (config.headers) Object.assign(headers, config.headers);

  if (accessToken && !isAnonymousEndpoint(config.url)) {
    headers['Authorization'] = `Bearer ${accessToken}`;
  } else if (!config.skipTenantHeader) {
    const tenantCode = options.getTenantCode?.();
    if (tenantCode) headers['X-Tenant-Code'] = tenantCode;
  }
  return headers;
}

/**
 * 创建请求客户端。
 *
 * <p>关键语义（与功能说明书 §5.1 一致）：
 * <ul>
 *   <li><b>单飞刷新</b>：并发 401 只触发一次 `refreshAccessToken`（refreshToken 单次有效）；</li>
 *   <li>刷新请求自身带 `skipAuthRefresh`，<b>不触发递归刷新</b>；</li>
 *   <li>刷新失败 → 调用 `onUnauthorized`（清会话 + 跳登录），原请求 reject；</li>
 *   <li>每个请求都注入 `X-Client-Type: APP`。</li>
 * </ul></p>
 */
export function createRequestClient(options: RequestClientOptions): RequestClient {
  let refreshPromise: Promise<string | null | undefined> | null = null;
  let refreshForToken: string | null | undefined;

  async function singleFlightRefresh(accessToken: string | null | undefined): Promise<string | null | undefined> {
    if (!refreshPromise || refreshForToken !== accessToken) {
      refreshForToken = accessToken;
      refreshPromise = Promise.resolve()
        .then(() => options.refreshAccessToken!(accessToken))
        .catch(() => null)
        .finally(() => {
          if (refreshForToken === accessToken) {
            refreshPromise = null;
            refreshForToken = undefined;
          }
        });
    }
    return refreshPromise;
  }

  async function send<T>(config: RequestConfig, accessToken: string | null | undefined): Promise<HttpResponse<T>> {
    const transportRequest: TransportRequest = {
      method: config.method,
      url: config.url,
      headers: buildHeaders(config, accessToken, options),
    };
    if (config.data !== undefined) transportRequest.body = config.data;
    if (config.params !== undefined) transportRequest.params = config.params;
    if (config.formData !== undefined) transportRequest.formData = config.formData;
    if (config.binaryBody !== undefined) transportRequest.binaryBody = config.binaryBody;
    if (config.binary !== undefined) transportRequest.binary = config.binary;
    if (config.timeoutMs !== undefined) transportRequest.timeoutMs = config.timeoutMs;
    return options.transport.request<T>(transportRequest);
  }

  async function raw<T>(config: RequestConfig, retried = false): Promise<HttpResponse<T>> {
    const skipRefresh = config.skipAuthRefresh === true;
    const accessToken = config.skipAuthorization ? undefined : options.getAccessToken?.();

    try {
      return await send<T>(config, accessToken);
    } catch (error) {
      if (isUnauthorizedError(error) && !skipRefresh && options.refreshAccessToken) {
        if ((options.getAccessToken?.() ?? null) !== (accessToken ?? null)) {
          throw error;
        }
        if (retried) {
          options.onUnauthorized?.(error, accessToken);
          throw error;
        }
        const token = await singleFlightRefresh(accessToken);
        if (!token) {
          if ((options.getAccessToken?.() ?? null) !== (accessToken ?? null)) throw error;
          options.onUnauthorized?.(error, accessToken);
          throw error;
        }
        if (options.getAccessToken && options.getAccessToken() !== token) throw error;
        return raw<T>(config, true);
      }
      if (!isUnauthorizedError(error)) options.onError?.(error);
      throw error;
    }
  }

  async function request<T>(config: RequestConfig): Promise<T> {
    const response = await raw<T>(config);
    if (response.status < 200 || response.status >= 300) {
      // 非 2xx 的文案优先来自 transport 读到的服务端 message；这条是「响应没带文案」时的词表兜底
      const httpError = createHttpError(
        response.status,
        translate('mobile.request.httpError', { status: response.status }),
      );
      options.onError?.(httpError);
      throw httpError;
    }
    try {
      return unwrapEnvelope<T>(response.data, { binary: config.binary === true });
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (typeof code === 'string') {
        options.onBusinessError?.((error as Error).message, code);
      }
      throw error;
    }
  }

  return { request, raw };
}
