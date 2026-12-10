import { describe, expect, it } from 'vitest';
import { DataType } from '@/types/param';
import {
  buildTabs,
  buildGeneralConfigPatch,
  getVisibleTabs,
  updateTabParamValues,
} from './advance-config-data';
import type { AdvanceTab } from './advance-config-data';

const tabs: readonly AdvanceTab[] = [
  {
    tabName: '登录与注册',
    groups: [
      {
        groupName: '登录配置',
        params: [
          {
            paramKey: 'login.phone.enabled',
            paramName: '手机号登录开关',
            description: '手机号登录开关',
            paramValue: 'false',
            dataType: DataType.BOOLEAN,
          },
        ],
      },
    ],
  },
  {
    tabName: '字典',
    groups: [{ groupName: '字典配置', params: [] }],
  },
];

describe('general config helpers', () => {
  it('hides tabs whose groups have no params', () => {
    const visibleTabs = getVisibleTabs(tabs);

    expect(visibleTabs.map((tab) => tab.tabName)).toEqual(['登录与注册']);
  });

  it('builds a typed general-config patch from dirty param values', () => {
    const patch = buildGeneralConfigPatch({
      'login.phone.enabled': 'true',
      'notify.email.smtp-port': '587',
      'notify.email.security': 'STARTTLS',
    });

    expect(patch).toEqual({
      phoneLoginEnabled: true,
      notifyEmailSmtpPort: 587,
      notifyEmailSecurity: 'STARTTLS',
    });
  });

  it('does not render storage parameters: those are maintained by the storage settings page', () => {
    const builtTabs = buildTabs({});

    expect(builtTabs.map((tab) => tab.tabName)).not.toContain('存储');
    const paramKeys = builtTabs.flatMap((tab) => tab.groups.flatMap((group) => group.params.map((param) => param.paramKey)));
    expect(paramKeys.some((key) => key.startsWith('storage.'))).toBe(false);
  });

  it('renders the frontend tab with the platform locale params', () => {
    const builtTabs = buildTabs({ defaultLocale: 'zh-CN', localeOptions: ['zh-CN', 'en-US'] });
    const frontendTab = builtTabs.find((tab) => tab.tabName === '前端');

    // 这两条此前完全没登记，页签因无参数被 getVisibleTabs 过滤掉，等于改不了
    expect(getVisibleTabs(builtTabs).map((tab) => tab.tabName)).toContain('前端');
    expect(frontendTab?.groups.flatMap((group) => group.params)
      .map((param) => [param.paramKey, param.paramValue]))
      .toEqual([
        ['frontend.default-locale', 'zh-CN'],
        ['frontend.locale-options', 'zh-CN,en-US'],
      ]);
  });

  it('patches the frontend locale fields, turning the locale list into an array', () => {
    const patch = buildGeneralConfigPatch({
      'frontend.default-locale': 'en-US',
      'frontend.locale-options': 'zh-CN, en-US',
    });

    // localeOptions 是数组字段：漏掉分支会被静默丢弃，保存后语言清单就丢了
    expect(patch).toEqual({ defaultLocale: 'en-US', localeOptions: ['zh-CN', 'en-US'] });
  });

  it('accepts a JSON array typed into the locale options field', () => {
    const patch = buildGeneralConfigPatch({ 'frontend.locale-options': '["ja-JP","zh-CN"]' });

    expect(patch).toEqual({ localeOptions: ['ja-JP', 'zh-CN'] });
  });

  it('updates saved values immutably after unified save', () => {
    const afterBatchSave = updateTabParamValues(tabs, { 'login.phone.enabled': 'true' });

    expect(afterBatchSave).not.toBe(tabs);
    expect(afterBatchSave[0]?.groups[0]?.params[0]?.paramValue).toBe('true');
    expect(tabs[0]?.groups[0]?.params[0]?.paramValue).toBe('false');
  });
});
