import { Select } from 'antd';
import { useMemo } from 'react';
import { useNebulaI18n } from '@/hooks/use-nebula-i18n';
import { flattenI18nKeys } from '@/i18n/key-catalog';
import type { NebulaI18nNamespace } from '@/i18n';

export interface I18nKeyPickerProps {
  value?: string;
  onChange?: (value: string | undefined) => void;
  placeholder?: string;
  disabled?: boolean;
  /** 可选 namespace 白名单；省略时列出全部本地词表。 */
  namespaces?: readonly NebulaI18nNamespace[];
  id?: string;
  'aria-label'?: string;
}

/**
 * 从本地基线选择词条 key。
 *
 * <p>候选集只来自 `web/src/i18n/locales/*`（`flattenI18nKeys`），因此后端只存 key、
 * 不做存在性校验也不会出现「选到一个前端不存在的 key」。选项同时展示 key 与中文基线文案，
 * 支持按 key 或文案搜索；清空即回退菜单/按钮的 `name`。</p>
 */
export function I18nKeyPicker({
  value,
  onChange,
  placeholder,
  disabled,
  namespaces,
  id,
  'aria-label': ariaLabel,
}: I18nKeyPickerProps) {
  const { t } = useNebulaI18n();

  const options = useMemo(() => {
    const allowed = namespaces ? new Set<string>(namespaces) : null;
    return flattenI18nKeys()
      .filter((option) => !allowed || allowed.has(option.namespace))
      .map((option) => ({
        value: option.value,
        label: `${option.value} · ${option.text}`,
        text: option.text,
      }));
  }, [namespaces]);

  return (
    <Select
      id={id}
      aria-label={ariaLabel}
      allowClear
      showSearch
      disabled={disabled}
      value={value}
      onChange={(next: string | undefined) => onChange?.(next || undefined)}
      options={options}
      placeholder={placeholder ?? t('common.i18nKeyPicker.placeholder')}
      optionFilterProp="label"
      filterOption={(input, option) => {
        const keyword = input.trim().toLowerCase();
        if (!keyword) return true;
        const label = String(option?.label ?? '').toLowerCase();
        const text = String((option as { text?: string } | undefined)?.text ?? '').toLowerCase();
        return label.includes(keyword) || text.includes(keyword);
      }}
      notFoundContent={t('common.i18nKeyPicker.empty')}
    />
  );
}