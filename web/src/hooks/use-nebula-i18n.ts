import { useCallback } from 'react';
import type { NebulaMessageKey } from '@/i18n/types';
import { translate } from '@/i18n';
import { useLocaleStore } from '@/stores/locale-store';

/** 插值参数：`t('common.pagination.total', { total: 12 })` 对应词条 `共 {{total}} 条`。 */
export type NebulaI18nOptions = Record<string, unknown>;

export type NebulaTranslateFn = (key: NebulaMessageKey | string, options?: NebulaI18nOptions) => string;

/**
 * 业务侧统一的翻译入口。
 *
 * <p>薄 adapter：key 首段即 namespace（如 `auth.roleManagement.title` → `auth:roleManagement.title`），
 * 路由规则集中在 `toI18nKey`，因此存量调用点无需逐个改写；插值、缺失回调全部由 i18next 实例负责。
 * 语言取自 locale-store 并显式传给 i18next（`lng`），组件随 store 同步重渲染，切语言即时生效。</p>
 */
export function useNebulaI18n() {
  const locale = useLocaleStore((state) => state.locale);
  const setLocale = useLocaleStore((state) => state.setLocale);
  const toggleLocale = useLocaleStore((state) => state.toggleLocale);

  const t = useCallback<NebulaTranslateFn>(
    (key, options) => translate(key, { ...options, lng: locale }),
    [locale],
  );

  return { locale, setLocale, toggleLocale, t } as const;
}
