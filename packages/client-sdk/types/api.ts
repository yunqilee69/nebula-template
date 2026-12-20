/**
 * 统一响应信封与分页契约。
 *
 * <p>服务端统一返回 `{code, message, data}`。业务码与 HTTP 状态码独立；
 * 客户端按 `code` 分支，不自建 code→文案映射。</p>
 */
export interface ApiEnvelope<T> {
  /** `"0"` 表示成功，`"1"` 表示通用失败；模块错误使用 `"auth.10004"` 这类完整错误码。 */
  code: string;
  /** 服务端提示文案；模块错误找不到译文时回退到完整错误码。 */
  message: string;
  data: T;
}

/** 成功业务码。 */
export const API_SUCCESS_CODE = '0';

/** 分页结果，对应后端 `PageResp<T>`。 */
export interface PageResp<T> {
  data: T[];
  total: number;
}

/** 分页请求基类，对应后端 `BasePageReq`。 */
export interface BasePageReq {
  pageNum?: number;
  pageSize?: number;
  orderName?: string;
  orderType?: 'asc' | 'desc';
}

/** 默认分页大小，与后端 `BasePageReq.pageSize` 默认值一致。 */
export const DEFAULT_PAGE_SIZE = 20;
