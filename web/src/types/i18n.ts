/**
 * i18n 覆写契约。
 *
 * <p>前端只消费 `scope = FRONTEND` 的覆写；`BACKEND` 行只在管理页维护，
 * 页面文案仍以后端 properties + `ApiResult.message` 为准（见 i18n-runtime 设计 §3.4）。</p>
 */
export type I18nScope = 'FRONTEND' | 'BACKEND';

/**
 * 覆写快照：`GET /api/frontend/init` 的 `i18n` 节点。
 *
 * <p>覆写只有 init 这一条下发路径（独立的 `/api/i18n/overrides` 已删除）。
 * `namespaces` 已由服务端按 namespace 拆好，前端不再解析 key。</p>
 */
export interface FrontendI18nOverrides {
  /** 该租户 FRONTEND 覆写的版本标识（服务端 max(update_time)）；无覆写时为 null。 */
  version: string | null;
  namespaces: Record<string, Record<string, unknown>>;
}

/** localStorage 中的覆写缓存；启动时先命中缓存，init 返回后再比对版本书写。 */
export interface I18nOverridesCache {
  version: string;
  locale: string;
  namespaces: Record<string, Record<string, unknown>>;
}

/** 管理页列表行。`scope` 由当前 tab 决定，响应里也带上便于校验。 */
export interface I18nMessage {
  id: string;
  scope: I18nScope;
  messageKey: string;
  locale: string;
  content: string;
  moduleCode?: string;
  remark?: string;
  /** 部分 DTO 直接带基线原文；前端优先用自己的本地基线/基线 key 索引，缺省时回退该字段。 */
  baselineContent?: string;
  isBuiltin?: boolean;
  createTime?: string;
  updateTime?: string;
}

export interface I18nMessagePageReq {
  scope: I18nScope;
  locale?: string;
  moduleCode?: string;
  keyword?: string;
  pageNum: number;
  pageSize: number;
  orderName?: string;
  orderType?: 'asc' | 'desc';
}

export interface I18nMessagePageResp {
  data: I18nMessage[];
  total: number;
}

export interface SaveI18nMessageReq {
  scope: I18nScope;
  messageKey: string;
  locale: string;
  content: string;
  remark?: string;
}

export interface DeleteI18nMessageReq {
  scope: I18nScope;
  messageKey: string;
  locale: string;
}

/** 后端基线 key（`scope = BACKEND` 的 classpath properties 索引），管理页并排展示基线原文。 */
export interface I18nBaselineKey {
  messageKey: string;
  moduleCode?: string;
  content: string;
}