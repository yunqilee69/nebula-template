/**
 * 平台字典页：直接复用数据平面（web/）的字典管理页面组件，注入平台作用域服务。
 *
 * <p>数据平面组件通过 {@code service} 注入，平台侧只替换成 {@code /api/platform/dict/**}；
 * 租户侧的页面与交互逻辑不复制一份，避免两套实现漂移。</p>
 */
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-nocheck -- 复用 web 源码，类型由 web 自己的 typecheck 保证；本文件不参与 control 的 tsc
import { DictManagementPage } from '@web/pages/system/config/dict';
import { request } from '@/lib/http';

const platformDictService = {
  pageTypes: (data: Record<string, unknown>) => request('/api/platform/dict/types/page', { method: 'POST', body: data }),
  getType: (id: string) => request(`/api/platform/dict/types/${id}`),
  createType: (data: Record<string, unknown>) => request('/api/platform/dict/types', { method: 'POST', body: data }),
  updateType: (id: string, data: Record<string, unknown>) =>
    request(`/api/platform/dict/types/${id}`, { method: 'PUT', body: data }),
  deleteType: (id: string) => request(`/api/platform/dict/types/${id}`, { method: 'DELETE' }),
  pageItems: (data: Record<string, unknown>) => request('/api/platform/dict/items/page', { method: 'POST', body: data }),
  getItem: (id: string) => request(`/api/platform/dict/items/${id}`),
  createItem: (data: Record<string, unknown>) => request('/api/platform/dict/items', { method: 'POST', body: data }),
  updateItem: (id: string, data: Record<string, unknown>) =>
    request(`/api/platform/dict/items/${id}`, { method: 'PUT', body: data }),
  deleteItem: (id: string) => request(`/api/platform/dict/items/${id}`, { method: 'DELETE' }),
  // 平台页没有"恢复平台默认"语义（平台行就是默认值）
  resetItem: async () => undefined,
  listItemsByCode: (dictCode: string) =>
    request('/api/platform/dict/items', { query: { dictCode } }),
};

export function PlatformDictPage() {
  return <DictManagementPage service={platformDictService} />;
}
