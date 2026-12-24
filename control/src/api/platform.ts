import { request } from '@/lib/http';
import type { ConfigOverrideItem, PageResult } from '@/types';

/** 平台配置接口（控制平面）。所有接口都由后端 PlatformAdminGuard 保护。 */

export interface PlatformDictType {
  id: string;
  code: string;
  name: string;
  remark?: string;
  source?: string;
  builtin?: boolean;
  createTime?: string;
  updateTime?: string;
}

export interface PlatformDictItem {
  id: string;
  dictCode: string;
  name: string;
  parentId?: string;
  itemValue: string;
  sort?: number;
  enabled?: boolean;
  tagColor?: string;
  platformItemId?: string;
  deletable?: boolean;
  hidden?: boolean;
}

export interface PlatformParam {
  id: string;
  paramKey: string;
  paramName: string;
  description?: string;
  dataType?: string;
  moduleCode?: string;
  encrypted?: boolean;
  overridden?: boolean;
  platformOnly?: boolean;
}

export interface PlatformJob {
  jobCode: string;
  jobName: string;
  description?: string;
  cronExpr?: string;
  enabled?: boolean;
  executionTarget?: string;
  defaultParamJson?: string;
  paramOverrideEnabled?: boolean;
  manualTriggerEnabled?: boolean;
  timeoutMs?: number;
}

export interface PlatformStorageQuota {
  tenantId: string;
  limitBytes: number;
  usedBytes: number;
  /** 兼容字段：临时上传不预留，当前固定为 0。 */
  reservedBytes: number;
}

export interface PlatformProvider {
  providerId: string;
  channel: string;
  enabled?: boolean;
  clientId?: string;
  clientSecretConfigured?: boolean;
  redirectUri?: string;
  frontendCallbackUri?: string;
  authorizeUrl?: string;
  tokenUrl?: string;
  userinfoUrl?: string;
  scope?: string;
  configJson?: string;
}

export interface PlatformTenantTemplate {
  id: string;
  code: string;
  name: string;
  version: number;
  status: string;
  contentJson?: string;
  remark?: string;
  createTime?: string;
  updateTime?: string;
}

export const platformDictApi = {
  pageTypes: (body: Record<string, unknown>) =>
    request<PageResult<PlatformDictType>>('/api/platform/dict/types/page', { method: 'POST', body }),
  createType: (body: Record<string, unknown>) =>
    request<string>('/api/platform/dict/types', { method: 'POST', body }),
  updateType: (id: string, body: Record<string, unknown>) =>
    request<string>(`/api/platform/dict/types/${id}`, { method: 'PUT', body }),
  deleteType: (id: string) => request<void>(`/api/platform/dict/types/${id}`, { method: 'DELETE' }),
  listItems: (dictCode: string) =>
    request<PlatformDictItem[]>('/api/platform/dict/items', { query: { dictCode } }),
  createItem: (body: Record<string, unknown>) =>
    request<string>('/api/platform/dict/items', { method: 'POST', body }),
  updateItem: (id: string, body: Record<string, unknown>) =>
    request<string>(`/api/platform/dict/items/${id}`, { method: 'PUT', body }),
  deleteItem: (id: string) => request<void>(`/api/platform/dict/items/${id}`, { method: 'DELETE' }),
  itemReferences: (id: string) =>
    request<{ references: number }>(`/api/platform/dict/items/${id}/references`),
};

export const platformParamApi = {
  page: (body: Record<string, unknown>) =>
    request<PageResult<PlatformParam>>('/api/platform/param/page', { method: 'POST', body }),
  create: (body: Record<string, unknown>) => request<string>('/api/platform/param', { method: 'POST', body }),
  update: (id: string, body: Record<string, unknown>) =>
    request<string>(`/api/platform/param/${id}`, { method: 'PUT', body }),
  remove: (id: string) => request<void>(`/api/platform/param/${id}`, { method: 'DELETE' }),
  references: (paramKey: string) =>
    request<{ references: number }>(`/api/platform/param/${paramKey}/references`),
  resetOverrides: (paramKey: string) =>
    request<{ removed: number }>(`/api/platform/param/${paramKey}/reset-overrides`, { method: 'POST' }),
};

export const platformSchedulerApi = {
  listJobs: () => request<PlatformJob[]>('/api/platform/scheduler/jobs'),
  updateJob: (jobCode: string, body: Record<string, unknown>) =>
    request<PlatformJob>(`/api/platform/scheduler/jobs/${jobCode}`, { method: 'PUT', body }),
  enable: (jobCode: string) =>
    request<PlatformJob>(`/api/platform/scheduler/jobs/${jobCode}/enable`, { method: 'POST' }),
  disable: (jobCode: string) =>
    request<PlatformJob>(`/api/platform/scheduler/jobs/${jobCode}/disable`, { method: 'POST' }),
  fanout: (jobCode: string) =>
    request<Record<string, unknown>>(`/api/platform/scheduler/jobs/${jobCode}/fanout`, { method: 'POST' }),
  getFanoutConfig: () =>
    request<{ concurrency: number; batchSize: number }>('/api/platform/scheduler/fanout-config'),
  updateFanoutConfig: (body: { concurrency: number; batchSize: number }) =>
    request<void>('/api/platform/scheduler/fanout-config', { method: 'PUT', body }),
};

export const platformStorageApi = {
  getQuota: (tenantId: string) =>
    request<PlatformStorageQuota>(`/api/platform/storage/quota/${tenantId}`),
  updateQuota: (tenantId: string, limitBytes: number) =>
    request<void>(`/api/platform/storage/quota/${tenantId}`, { method: 'PUT', body: { limitBytes } }),
};

export const platformOAuth2Api = {
  list: () => request<PlatformProvider[]>('/api/platform/oauth2/providers'),
  save: (body: Record<string, unknown>) =>
    request<PlatformProvider>('/api/platform/oauth2/providers', { method: 'POST', body }),
  update: (providerId: string, channel: string, body: Record<string, unknown>) =>
    request<PlatformProvider>(`/api/platform/oauth2/providers/${providerId}/${channel}`, {
      method: 'PUT',
      body,
    }),
  references: (providerId: string, channel: string) =>
    request<{ references: number }>(
      `/api/platform/oauth2/providers/${providerId}/${channel}/references`,
      { query: { channel } },
    ),
};

export const platformTenantTemplateApi = {
  list: (code?: string) => request<PlatformTenantTemplate[]>('/api/platform/tenant-templates', { query: { code } }),
  create: (body: Record<string, unknown>) =>
    request<string>('/api/platform/tenant-templates', { method: 'POST', body }),
  update: (code: string, version: number, body: Record<string, unknown>) =>
    request<void>(`/api/platform/tenant-templates/${code}/${version}`, { method: 'PUT', body }),
  publish: (code: string, version: number) =>
    request<void>(`/api/platform/tenant-templates/${code}/${version}/publish`, { method: 'POST' }),
  apply: (code: string, version: number, dryRun = true) =>
    request<Record<string, unknown>>(`/api/platform/tenant-templates/${code}/apply`, {
      method: 'POST',
      query: { version, dryRun },
    }),
};

/** 平台配置变更审计记录（只读视图，敏感字段后端已脱敏）。 */
export interface PlatformAuditRecord {
  id: string;
  targetTenantId?: string;
  module?: string;
  action?: string;
  resourceType?: string;
  resourceId?: string;
  resourceName?: string;
  operatorId?: string;
  operatorName?: string;
  /** 请求参数快照（后端已对 secret 类字段脱敏）。 */
  requestParams?: string;
  /** 响应快照（后端已脱敏）。 */
  responseData?: string;
  requestIp?: string;
  resultStatus?: string;
  resultMessage?: string;
  createTime?: string;
  updateTime?: string;
}

/** 某租户覆盖了哪些平台配置（配置覆盖页签用）。 */
export const platformOverrideApi = {
  dict: (tenantId: string) =>
    request<ConfigOverrideItem[]>('/api/platform/dict/overrides', { query: { tenantId } }),
  param: (tenantId: string) =>
    request<ConfigOverrideItem[]>('/api/platform/param/overrides', { query: { tenantId } }),
  scheduler: (tenantId: string) =>
    request<ConfigOverrideItem[]>('/api/platform/scheduler/overrides', { query: { tenantId } }),
};

/** 平台配置变更审计。 */
export const platformConfigAuditApi = {
  page: (body: Record<string, unknown>) =>
    request<PageResult<PlatformAuditRecord>>('/api/platform/config-audit/page', { method: 'POST', body }),
};

export const platformTenantApi = {
  provisionSteps: (tenantId: string) =>
    request<Array<Record<string, unknown>>>(`/api/auth/tenants/${tenantId}/provision-steps`),
  retryStep: (tenantId: string, stepCode: string) =>
    request<void>(`/api/auth/tenants/${tenantId}/provision-steps/${stepCode}/retry`, { method: 'POST' }),
};
