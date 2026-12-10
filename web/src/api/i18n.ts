import { request } from '@/request/request';
import type {
  DeleteI18nMessageReq,
  I18nBaselineKey,
  I18nMessagePageReq,
  I18nMessagePageResp,
  SaveI18nMessageReq,
} from '@/types/i18n';

/**
 * 覆写管理接口。
 *
 * <p>这里<b>没有</b>覆写读取方法：`scope = FRONTEND` 的覆写随 `GET /api/frontend/init` 的
 * `i18n` 节点下发（见 `@/i18n/overrides`），前端不再有指向 `/api/i18n/overrides` 的调用。</p>
 */
export interface I18nService {
  pageMessages: (query: I18nMessagePageReq) => Promise<I18nMessagePageResp>;
  saveMessage: (data: SaveI18nMessageReq) => Promise<void>;
  deleteMessage: (query: DeleteI18nMessageReq) => Promise<void>;
  /** 管理页「错误消息」作用域读取后端基线原文。 */
  getBaselineKeys: (moduleCode?: string) => Promise<I18nBaselineKey[]>;
}

/**
 * 后端返回的基线 key 允许两种字段命名（`messageKey/key`、`content/defaultContent`）：
 * 索引由构建期插件生成，字段名与 DTO 可能不一致，这里统一成前端模型，页面无需关心。
 */
interface RawI18nBaselineKey {
  messageKey?: string;
  key?: string;
  moduleCode?: string;
  content?: string;
  defaultContent?: string;
}

function normalizeBaselineKey(raw: RawI18nBaselineKey): I18nBaselineKey | null {
  const messageKey = raw.messageKey ?? raw.key;
  const content = raw.content ?? raw.defaultContent;
  if (!messageKey || content === undefined) return null;
  return { messageKey, content, moduleCode: raw.moduleCode };
}

export const i18nService: I18nService = {
  pageMessages: (query) =>
    request<I18nMessagePageResp>({
      method: 'GET',
      url: '/api/i18n/messages',
      params: {
        scope: query.scope,
        locale: query.locale,
        moduleCode: query.moduleCode,
        keyword: query.keyword,
        pageNum: query.pageNum,
        pageSize: query.pageSize,
        orderName: query.orderName,
        orderType: query.orderType,
      },
    }),
  saveMessage: (data) => request<void>({ method: 'PUT', url: '/api/i18n/messages', data }),
  deleteMessage: (query) =>
    request<void>({
      method: 'DELETE',
      url: '/api/i18n/messages',
      params: { scope: query.scope, messageKey: query.messageKey, locale: query.locale },
    }),
  getBaselineKeys: (moduleCode) =>
    request<RawI18nBaselineKey[]>({
      method: 'GET',
      url: '/api/i18n/baseline-keys',
      params: { moduleCode },
    }).then((rows) => rows.map(normalizeBaselineKey).filter((row): row is I18nBaselineKey => row !== null)),
};