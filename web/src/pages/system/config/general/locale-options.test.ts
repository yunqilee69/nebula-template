import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOCALE_OPTIONS,
  formatLocaleOptions,
  parseLocaleOptions,
  toLocaleSelectOptions,
} from './locale-options';

describe('locale options helpers', () => {
  it('parses the JSON array stored by the param center', () => {
    expect(parseLocaleOptions('["zh-CN","en-US"]')).toEqual(['zh-CN', 'en-US']);
  });

  it('parses comma separated text typed into the frontend tab', () => {
    expect(parseLocaleOptions(' zh-CN , en-US , ')).toEqual(['zh-CN', 'en-US']);
  });

  it('keeps the raw tags when the stored value is not valid JSON', () => {
    expect(parseLocaleOptions('["zh-CN",')).toEqual(['["zh-CN"']);
  });

  it('treats missing and blank values as "not configured" and "no options"', () => {
    expect(parseLocaleOptions(undefined)).toBeUndefined();
    expect(parseLocaleOptions(null)).toBeUndefined();
    expect(parseLocaleOptions('   ')).toEqual([]);
  });

  it('formats tags back into the single-line text shown in the frontend tab', () => {
    expect(formatLocaleOptions(['zh-CN', 'en-US'])).toBe('zh-CN,en-US');
    expect(formatLocaleOptions(undefined)).toBe('');
  });

  it('labels known languages and falls back to the bare tag otherwise', () => {
    expect(toLocaleSelectOptions(['zh-CN', 'ja-JP'])).toEqual([
      { value: 'zh-CN', label: '简体中文（zh-CN）' },
      { value: 'ja-JP', label: '日本語（ja-JP）' },
    ]);
    expect(toLocaleSelectOptions(['fr-FR'])).toEqual([{ value: 'fr-FR', label: 'fr-FR' }]);
  });

  it('falls back to the platform defaults when the backend sends nothing', () => {
    expect(toLocaleSelectOptions(undefined).map((option) => option.value))
      .toEqual([...DEFAULT_LOCALE_OPTIONS]);
    expect(toLocaleSelectOptions([]).map((option) => option.value))
      .toEqual([...DEFAULT_LOCALE_OPTIONS]);
  });
});
