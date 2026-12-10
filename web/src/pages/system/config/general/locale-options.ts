/* ------------------------------------------------------------------ */
/*  语言选项（frontend.locale-options）的读写口径                        */
/*  平台只有一份语言清单：参数中心 `frontend.locale-options`（JSON 数组）。  */
/*  高级配置页「前端」页签改它，企业设置面板的语言下拉读它——同源，不另立常量。 */
/* ------------------------------------------------------------------ */

/** 后端未下发时的兜底值，与参数中心 `frontend.locale-options` 的代码默认值保持一致。 */
export const DEFAULT_LOCALE_OPTIONS: readonly string[] = ['zh-CN', 'en-US'];

/** 已知语言的展示名；未知语言直接回退成语言标签本身，不阻断渲染。 */
const LOCALE_LABELS: Readonly<Record<string, string>> = {
  'zh-CN': '简体中文',
  'zh-TW': '繁體中文',
  'en-US': 'English',
  'ja-JP': '日本語',
  'ko-KR': '한국어',
};

/**
 * 参数值 → 语言标签数组。
 *
 * <p>库中存的是 JSON 数组字符串；历史数据或人工填写可能是逗号分隔，两种都接受。
 * 非法 JSON 退化成逗号切分而不是抛错：一个参数值格式问题不该让整页配置读不出来。</p>
 */
export function parseLocaleOptions(value: string | undefined | null): string[] | undefined {
  if (value === undefined || value === null) return undefined;
  const trimmed = value.trim();
  if (trimmed === '') return [];
  if (trimmed.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed
          .map((item) => String(item).trim())
          .filter((item) => item !== '');
      }
    } catch {
      // 落到下面的逗号切分
    }
  }
  return trimmed
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

/** 语言标签数组 → 参数值（逗号分隔，编辑框里比 JSON 更好填）。 */
export function formatLocaleOptions(options: readonly string[] | undefined | null): string {
  return (options ?? []).join(',');
}

/** 语言标签数组 → 下拉选项，标签带语言名，方便非技术用户辨认。 */
export function toLocaleSelectOptions(options: readonly string[] | undefined | null): { value: string; label: string }[] {
  return (options && options.length > 0 ? options : DEFAULT_LOCALE_OPTIONS).map((tag) => {
    const name = LOCALE_LABELS[tag];
    return { value: tag, label: name ? `${name}（${tag}）` : tag };
  });
}
