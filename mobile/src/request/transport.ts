import { translate } from '../i18n/index.ts';
import { createHttpError, createNetworkError } from './errors.ts';
import type { HttpTransport, QueryParams, TransportRequest, HttpResponse } from './types.ts';

/**
 * RN 上传的文件字段形态（React Native 的 FormData 约定）。
 *
 * <p>独立成类型并在 transport 里识别、原样交给 FormData：若走 `String(value)` 会把对象
 * 序列化成 "[object Object]"，服务端收到的"文件"只是一段文本。</p>
 */
export interface RnFilePart {
  uri: string;
  name?: string;
  type?: string;
}

function isRnFilePart(value: unknown): value is RnFilePart {
  return typeof value === 'object' && value !== null
    && typeof (value as { uri?: unknown }).uri === 'string';
}

/** fetch 传输适配器选项。 */
export interface FetchTransportOptions {
  baseURL?: string;
  defaultHeaders?: Record<string, string>;
  /** 便于测试替换；默认用全局 fetch。 */
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

function buildUrl(baseURL: string | undefined, url: string, params?: QueryParams): string {
  const base = baseURL ? `${baseURL.replace(/\/$/, '')}${url.startsWith('/') ? url : `/${url}`}` : url;
  if (!params) return base;
  const query = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
    .join('&');
  if (!query) return base;
  return base.includes('?') ? `${base}&${query}` : `${base}?${query}`;
}

function collectResponseHeaders(response: Response): Record<string, string> {
  const headers: Record<string, string> = {};
  response.headers.forEach((value: string, key: string) => {
    headers[key] = value;
  });
  return headers;
}

/**
 * 读取错误响应的可展示文案。
 *
 * <p>优先用服务端 `message`：后端按请求头 `Accept-Language` 已把文案本地化，
 * 直出即可，不在前端做 code → 文案的二次映射（否则界面语言与服务端语言会打架）。
 * 只有响应没有 message 时才回落到词表里的通用兜底 key。</p>
 */
async function readErrorMessage(response: Response): Promise<string> {
  try {
    const text = await response.text();
    if (text) {
      try {
        const parsed = JSON.parse(text) as { message?: unknown };
        if (typeof parsed.message === 'string' && parsed.message.trim()) return parsed.message.trim();
      } catch {
        return text.trim();
      }
    }
  } catch {
    // 忽略读取失败，回落词表兜底文案
  }
  return translate('mobile.request.httpError', { status: response.status });
}

/**
 * 基于 fetch 的传输适配器（RN 新架构下 fetch 可用）。
 *
 * <p>只负责「发出去、收回来」，不做 envelope 解包、不做 401 刷新——那些属于请求客户端。</p>
 */
export function createFetchTransport(options: FetchTransportOptions = {}): HttpTransport {
  const fetchImpl = options.fetchImpl ?? fetch;

  return {
    async request<T>(request: TransportRequest): Promise<HttpResponse<T>> {
      const url = buildUrl(options.baseURL, request.url, request.params);
      const headers: Record<string, string> = { ...options.defaultHeaders, ...request.headers };

      let body: BodyInit | undefined;
      if (request.formData) {
        const form = new FormData();
        for (const [key, value] of Object.entries(request.formData)) {
          if (value === undefined || value === null) continue;
          if (value instanceof Blob) form.append(key, value);
          else if (isRnFilePart(value)) form.append(key, value as unknown as Blob);
          else form.append(key, String(value));
        }
        body = form;
      } else if (request.binaryBody) {
        body = request.binaryBody as BodyInit;
      } else if (request.body !== undefined) {
        if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';
        body = JSON.stringify(request.body);
      }

      const timeoutMs = request.timeoutMs ?? options.timeoutMs;
      const controller = timeoutMs ? new AbortController() : undefined;
      const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : undefined;

      let response: Response;
      try {
        response = await fetchImpl(url, {
          method: request.method,
          headers,
          body,
          credentials: 'include',
          ...(controller ? { signal: controller.signal } : {}),
        });
      } catch (error) {
        // 网络层没有服务端文案可用：取词表兜底（随界面语言变化）
        throw createNetworkError(translate('mobile.app.networkError'), error);
      } finally {
        if (timer !== undefined) clearTimeout(timer);
      }

      if (response.status === 401) {
        throw createHttpError(401, translate('mobile.request.sessionExpired'));
      }
      if (!response.ok) {
        throw createHttpError(response.status, await readErrorMessage(response));
      }

      const data = request.binary ? await response.blob() : await response.json().catch(() => null);
      return { status: response.status, data: data as T, headers: collectResponseHeaders(response) };
    },
  };
}
