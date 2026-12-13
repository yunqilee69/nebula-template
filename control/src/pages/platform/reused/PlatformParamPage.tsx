/**
 * 平台参数页：复用数据平面（web/）的系统参数页面组件，注入平台作用域服务。
 */
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-nocheck -- 复用 web 源码，类型由 web 自己的 typecheck 保证；本文件不参与 control 的 tsc
import { ParamManagementPage } from '@web/pages/system/config/param';
import { request } from '@/lib/http';

const platformParamService = {
  pageParams: (data: Record<string, unknown>) => request('/api/platform/param/page', { method: 'POST', body: data }),
  getParam: (id: string) => request(`/api/platform/param/${id}`),
  createParam: (data: Record<string, unknown>) => request('/api/platform/param', { method: 'POST', body: data }),
  updateParam: (id: string, data: Record<string, unknown>) =>
    request(`/api/platform/param/${id}`, { method: 'PUT', body: data }),
  deleteParam: (id: string) => request(`/api/platform/param/${id}`, { method: 'DELETE' }),
  // 平台页不提供租户级的按键读取/通用配置能力
  getValueByKey: async () => '',
  saveOrUpdateByKey: async () => '',
  getByKey: (paramKey: string) => request(`/api/platform/param/${paramKey}`),
  getIntegerValue: async () => 0,
  getBooleanValue: async () => false,
  listByModule: async () => [],
  batchUpdateValues: async () => ({ successCount: 0, failCount: 0, results: [] }),
  getGeneralConfig: async () => ({}) as never,
  updateGeneralConfig: async () => undefined,
};

export function PlatformParamPage() {
  return <ParamManagementPage service={platformParamService} />;
}
