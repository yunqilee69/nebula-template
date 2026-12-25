import type { AxiosError, AxiosProgressEvent } from 'axios';
import type { ClientType } from '@/types/client-type';

export interface NebulaRequestConfig {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  url: string;
  data?: unknown;
  params?: Record<string, string | number | undefined>;
  headers?: Record<string, string>;
  responseType?: 'blob';
  /** 上传进度回调，直接透传给 axios（分片/整文件上传的真实进度） */
  onUploadProgress?: ((progressEvent: AxiosProgressEvent) => void) | undefined;
  _nebulaSkipAuthRefresh?: boolean;
  /** 安全票据认证端点不携带当前会话和租户上下文。 */
  _nebulaAnonymous?: boolean;
  /** 匿名认证请求仍需绑定当前租户时保留 X-Tenant-Code。 */
  _nebulaKeepTenantCode?: boolean;
  /** 仅用于受控的匿名租户发现端点；不会从全局缓存推导。 */
  _nebulaTenantCode?: string;
  /** 使用服务端 Host 或会话上下文，不注入客户端租户码。 */
  _nebulaSkipTenantCode?: boolean;
  /** 内部标记：响应失败时不弹全局错误提示，用于登录态探测等预期失败请求 */
  _nebulaSilent?: boolean;
  /** 敏感写请求的原始会话所有权；旧会话响应不得借当前新会话刷新或重试。 */
  _nebulaIsCurrentSession?: () => boolean;
}

export interface NebulaRequestFn {
  <T>(config: NebulaRequestConfig): Promise<T>;
}

export interface RequestClientOptions {
  baseURL?: string;
  timeout?: number;
  /**
   * 端类型标识，随请求头 `X-Client-Type` 上报，供后端区分 Web / H5 / 小程序 / App 登录来源。
   * 单个请求已显式设置该头时以请求头为准。
   */
  clientType?: ClientType;
  getToken?: () => string | null | undefined;
  /** 匿名请求使用的租户编码；已认证请求只带 Authorization，不再发送租户头。 */
  getTenantCode?: () => string | undefined;
  /**
   * 当前界面语言，随请求头 `Accept-Language` 上报，供后端按语言返回错误消息。
   * 每次请求现取（而非创建时快照），切换语言后下一个请求即生效；刷新重试同样携带。
   */
  getAcceptLanguage?: () => string | undefined;
  refreshToken?: () => Promise<string | null | undefined>;
  onRefreshFailed?: (error: unknown) => void;
  onUnauthorized?: () => void;
  onError?: (error: AxiosError) => void;
  onBusinessError?: (message: string) => void;
}
