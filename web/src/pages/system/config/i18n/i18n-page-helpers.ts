import { NEBULA_I18N_NAMESPACES } from '@/i18n';
import { getBaselineMessage, NEBULA_I18N_NAMESPACE_LABELS } from '@/i18n/key-catalog';
import type { NebulaLocale } from '@/i18n/types';
import type { I18nBaselineKey, I18nMessage } from '@/types/i18n';
import { getCommonKeyImpact } from './common-key-impact';

export interface I18nSelectOption {
  label: string;
  value: string;
}

export const I18N_LOCALE_OPTIONS: readonly I18nSelectOption[] = [
  { label: '中文（zh-CN）', value: 'zh-CN' },
  { label: 'English（en-US）', value: 'en-US' },
];

export function normalizeNebulaLocale(locale: string | undefined): NebulaLocale | undefined {
  return locale === 'zh-CN' || locale === 'en-US' ? locale : undefined;
}

/** 「界面文案」作用域的模块即前端 namespace，候选集来自本地词表结构。 */
export function getFrontendModuleOptions(): I18nSelectOption[] {
  return NEBULA_I18N_NAMESPACES.map((namespace) => ({
    value: namespace,
    label: `${NEBULA_I18N_NAMESPACE_LABELS[namespace]}（${namespace}）`,
  }));
}

/** 「错误消息」作用域的模块从后端基线索引推导（后端模块名不受前端词表约束）。 */
export function getBackendModuleOptions(baselineKeys: readonly I18nBaselineKey[]): I18nSelectOption[] {
  const modules = new Set<string>();
  for (const item of baselineKeys) {
    const moduleCode = item.moduleCode ?? item.messageKey.split('.', 1)[0];
    if (moduleCode) modules.add(moduleCode);
  }
  return [...modules].sort().map((moduleCode) => ({ value: moduleCode, label: moduleCode }));
}

export function buildBackendBaselineMap(baselineKeys: readonly I18nBaselineKey[]): Map<string, string> {
  return new Map(baselineKeys.map((item) => [item.messageKey, item.content]));
}

/** 覆写行所属模块：前端取 namespace，后端优先 moduleCode，再由 key 首段兜底。 */
export function getMessageModule(message: Pick<I18nMessage, 'scope' | 'messageKey' | 'moduleCode'>): string {
  if (message.moduleCode) return message.moduleCode;
  return message.messageKey.split('.', 1)[0] ?? '';
}

export function getMessageModuleLabel(message: Pick<I18nMessage, 'scope' | 'messageKey' | 'moduleCode'>): string {
  const moduleCode = getMessageModule(message);
  if (message.scope === 'FRONTEND') {
    const label = NEBULA_I18N_NAMESPACE_LABELS[moduleCode as keyof typeof NEBULA_I18N_NAMESPACE_LABELS];
    return label ? `${label}（${moduleCode}）` : moduleCode;
  }
  return moduleCode;
}

/**
 * 基线原文：前端直接查本地词表（不受覆写影响）；后端查 `/api/i18n/baseline-keys` 索引。
 * 两者都拿不到时显示占位符，不显示覆写值，避免把「旧值」误当基线。
 */
export function resolveBaselineText(
  message: I18nMessage,
  backendBaselines: ReadonlyMap<string, string>,
): string {
  if (message.baselineContent) return message.baselineContent;
  if (message.scope === 'FRONTEND') {
    const locale = normalizeNebulaLocale(message.locale);
    return (locale && getBaselineMessage(message.messageKey, locale)) || '—';
  }
  return backendBaselines.get(message.messageKey) ?? '—';
}

/** `common.*` 覆写的影响面（模块列表）；非 common key 返回 null。 */
export function resolveCommonImpact(message: Pick<I18nMessage, 'messageKey'>): readonly string[] | null {
  return getCommonKeyImpact(message.messageKey);
}