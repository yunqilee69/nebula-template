/**
 * 语言设置页：读取平台下发的可选语言并切换（iOS / Android / 鸿蒙一套代码）。
 *
 * <p>本页只做三件事：渲染 `frontend.locale-options` 交集后的语言列表、收集点击、
 * 展示成功/失败文案；真正的请求、`changeLanguage`、覆写重放都在
 * `locale-settings.ts`（纯逻辑，有单测）。</p>
 *
 * <p>依赖 React Native 运行时，不进入 `tsc` 编译图（与其它 `src/screens` 页面一致）。</p>
 */
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { FrontendInitResp } from '../../../packages/client-sdk/index.ts';
import { useI18n } from '../i18n/use-i18n.ts';
import type { MobileLocale } from '../i18n/types.ts';
import type { RequestConfig } from '../request/types.ts';
import { buildLocaleOptions, switchLocale } from './locale-settings.ts';

export interface LanguageSettingsScreenProps {
  /** 启动 init 响应：可选语言与用户偏好都从这里读。 */
  init?: FrontendInitResp | null;
  /** 请求函数（组合根传 `request.request`）。 */
  request: <T>(config: RequestConfig) => Promise<T>;
}

export function LanguageSettingsScreen({ init, request }: LanguageSettingsScreenProps) {
  const { t, locale } = useI18n();
  const [pending, setPending] = useState<MobileLocale | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const options = buildLocaleOptions(init ?? null, locale);

  const handleSelect = async (value: MobileLocale) => {
    if (pending) return;
    setPending(value);
    setMessage(null);
    try {
      await switchLocale(value, { request, init: init ?? null });
      // 语言已切换，组件因订阅了文案版本号自动重渲染，提示文案自然用新语言
      setMessage(t('mobile.settings.restartHint'));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setPending(null);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.description}>{t('mobile.settings.languageDescription')}</Text>
      {options.map((option) => {
        const busy = pending === option.value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: option.selected, busy }}
            disabled={pending !== null}
            onPress={() => void handleSelect(option.value)}
            style={[styles.row, option.selected ? styles.rowSelected : null]}
          >
            <Text style={styles.label}>{option.label}</Text>
            {busy ? <ActivityIndicator /> : null}
            {option.selected && !busy ? (
              <Text style={styles.current}>{t('mobile.settings.currentLanguage')}</Text>
            ) : null}
          </Pressable>
        );
      })}
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  description: { fontSize: 13, opacity: 0.7, lineHeight: 20 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#d0d0d0',
  },
  rowSelected: { borderColor: '#1677ff' },
  label: { fontSize: 16 },
  current: { fontSize: 12, color: '#1677ff' },
  message: { fontSize: 13, color: '#a8071a' },
});
