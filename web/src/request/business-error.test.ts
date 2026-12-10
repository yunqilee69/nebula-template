import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BARE_I18N_KEY_PATTERN,
  isBareI18nKey,
  normalizeBusinessErrorMessage,
  setBareI18nKeyReporter,
} from './business-error';

afterEach(() => {
  setBareI18nKeyReporter(null);
  vi.restoreAllMocks();
});

describe('bare i18n key recognition', () => {
  it('recognizes module + numeric error code responses', () => {
    expect(BARE_I18N_KEY_PATTERN.test('auth.10004')).toBe(true);
    expect(isBareI18nKey('module.12345')).toBe(true);
    expect(isBareI18nKey('  storage.10001  ')).toBe(true);
  });

  it('does not mistake UI message keys or normal text for bare keys', () => {
    expect(isBareI18nKey('auth.roleManagement.title')).toBe(false);
    expect(isBareI18nKey('auth.1004')).toBe(false);
    expect(isBareI18nKey('AUTH.10004')).toBe(false);
    expect(isBareI18nKey('登录失败，请联系管理员')).toBe(false);
    expect(isBareI18nKey('auth.10004 please retry')).toBe(false);
  });

  it('replaces a bare key with generic copy, warns in console and reports the key', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const reporter = vi.fn();
    setBareI18nKeyReporter(reporter);

    const message = normalizeBusinessErrorMessage('auth.10004');

    expect(message).toBe('系统繁忙，请稍后重试');
    expect(message).not.toContain('auth.10004');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('auth.10004'));
    expect(reporter).toHaveBeenCalledWith('auth.10004');
  });

  it('returns non-bare messages untouched and never reports them', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const reporter = vi.fn();
    setBareI18nKeyReporter(reporter);

    expect(normalizeBusinessErrorMessage('仅平台管理员可操作')).toBe('仅平台管理员可操作');
    expect(normalizeBusinessErrorMessage('auth.roleManagement.title')).toBe('auth.roleManagement.title');
    expect(warn).not.toHaveBeenCalled();
    expect(reporter).not.toHaveBeenCalled();
  });

  it('uses the active locale for generic copy', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { useLocaleStore } = await import('@/stores/locale-store');
    useLocaleStore.getState().setLocale('en-US');

    try {
      expect(normalizeBusinessErrorMessage('auth.10004')).toBe('The system is busy. Please try again later.');
    } finally {
      useLocaleStore.getState().setLocale('zh-CN');
    }
  });
});