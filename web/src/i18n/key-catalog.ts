import {
  NEBULA_DEFAULT_LOCALE,
  NEBULA_I18N_NAMESPACES,
  nebulaI18nResources,
} from './index';
import type { NebulaI18nNamespace } from './index';
import type { NebulaLocale } from './types';

/** 模块（namespace）的中文名，供管理页筛选与影响面提示使用。 */
export const NEBULA_I18N_NAMESPACE_LABELS: Record<NebulaI18nNamespace, string> = {
  common: '全局通用',
  layout: '布局与菜单',
  auth: '认证与权限',
  system: '系统配置',
  tenantSettings: '企业设置',
  scheduler: '调度任务',
  audit: '审计日志',
  onlineUser: '在线用户',
  loginLog: '登录日志',
  siteMessage: '站内消息',
  storageManage: '存储管理',
};

export interface NebulaI18nKeyOption {
  /** 完整点分 key（首段即 namespace），直接作为菜单/按钮的 `i18nKey` 保存。 */
  value: string;
  namespace: NebulaI18nNamespace;
  /** 本地基线文案，用于选择器与基线对照展示。 */
  text: string;
}

function isNebulaI18nNamespace(value: string): value is NebulaI18nNamespace {
  return (NEBULA_I18N_NAMESPACES as readonly string[]).includes(value);
}

function collectLeafKeys(node: unknown, prefix: string, namespace: NebulaI18nNamespace, out: NebulaI18nKeyOption[]): void {
  if (typeof node === 'string') {
    out.push({ value: prefix, namespace, text: node });
    return;
  }
  if (!node || typeof node !== 'object') return;

  for (const [segment, child] of Object.entries(node as Record<string, unknown>)) {
    collectLeafKeys(child, prefix ? `${prefix}.${segment}` : segment, namespace, out);
  }
}

/**
 * 枚举本地基线里的全部词条 key。
 *
 * <p>候选集只来自本地词表：前端词条的存在性只有前端知道，菜单/按钮的 key 选择器
 * 与覆写管理页都以此为唯一事实来源，选不到不存在的 key。</p>
 */
export function flattenI18nKeys(locale: NebulaLocale = NEBULA_DEFAULT_LOCALE): NebulaI18nKeyOption[] {
  const resources = nebulaI18nResources[locale];
  const keys: NebulaI18nKeyOption[] = [];

  for (const namespace of NEBULA_I18N_NAMESPACES) {
    collectLeafKeys(resources[namespace], namespace, namespace, keys);
  }

  return keys;
}

/**
 * 按完整点分 key 读取本地基线原文（不受运行期覆写影响）。
 *
 * <p>管理页展示「基线原文」和菜单 key 选择器均需要基线值：直接读 `nebulaI18nResources`，
 * 而不是 `i18n.t`，否则会把覆写后的值当成基线。</p>
 */
export function getBaselineMessage(
  key: string,
  locale: NebulaLocale = NEBULA_DEFAULT_LOCALE,
): string | undefined {
  const separatorIndex = key.indexOf('.');
  if (separatorIndex <= 0) return undefined;

  const namespace = key.slice(0, separatorIndex);
  if (!isNebulaI18nNamespace(namespace)) return undefined;

  let current: unknown = nebulaI18nResources[locale][namespace];
  for (const segment of key.slice(separatorIndex + 1).split('.')) {
    if (!current || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[segment];
  }

  return typeof current === 'string' ? current : undefined;
}

/** 菜单/按钮显示名：`i18nKey` 有值时走词表，为空回退后端下发的 `name`。 */
export interface I18nNamedItem {
  name: string;
  i18nKey?: string;
}

export function resolveI18nName(
  item: I18nNamedItem,
  t: (key: string) => string,
): string {
  return item.i18nKey ? t(item.i18nKey) : item.name;
}

/** 从完整 key 取 namespace（`auth.roleManagement.title` → `auth`），未知首段返回 undefined。 */
export function getNamespaceFromKey(key: string): NebulaI18nNamespace | undefined {
  const separatorIndex = key.indexOf('.');
  if (separatorIndex <= 0) return undefined;
  const namespace = key.slice(0, separatorIndex);
  return isNebulaI18nNamespace(namespace) ? namespace : undefined;
}