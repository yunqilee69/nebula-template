/**
 * 切换企业：输入企业代码后清除当前租户会话并回到登录页。
 *
 * <p>多租户模型下切换企业等同访问目标租户站点：没有本地会话就重新登录，
 * 不做跨租户令牌交换。</p>
 *
 * <p>文案全部走 `useI18n()`（中英成对词条），页面里不留中文界面字面量。
 * 按钮改成可换行的 `Pressable + Text`：英文「Switching…」/「Switch tenant」比中文长，
 * 原生 `Button` 的 title 只允许单行且会截断。</p>
 */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useI18n } from '../i18n/use-i18n.ts';

export interface TenantSwitchScreenProps {
  currentTenantCode?: string;
  onSwitch: (tenantCode: string) => Promise<void>;
}

export function TenantSwitchScreen({ currentTenantCode, onSwitch }: TenantSwitchScreenProps) {
  const { t } = useI18n();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    const value = code.trim().toLowerCase();
    if (!value) {
      setError(t('mobile.tenantSwitch.codeRequired'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSwitch(value);
    } catch (e) {
      // 服务端 message 已按 Accept-Language 本地化，直接展示
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{t('mobile.tenantSwitch.title')}</Text>
      <Text style={styles.meta}>
        {t('mobile.tenantSwitch.description', {
          tenantCode: currentTenantCode || t('mobile.tenantSwitch.unspecified'),
        })}
      </Text>
      <TextInput
        style={styles.input}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder={t('mobile.auth.tenantCodeLabel')}
        value={code}
        onChangeText={setCode}
        testID="tenant-switch-code"
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Pressable
        style={[styles.button, busy && styles.buttonDisabled]}
        disabled={busy}
        onPress={() => void submit()}
        testID="tenant-switch-submit"
      >
        <Text style={styles.buttonText}>
          {busy ? t('mobile.tenantSwitch.switching') : t('mobile.tenantSwitch.switchAction')}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, gap: 12, backgroundColor: '#f8fafc' },
  title: { fontSize: 22, fontWeight: '700', color: '#0f172a' },
  meta: { fontSize: 13, color: '#475569', lineHeight: 20 },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#ffffff',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
  error: { color: '#dc2626', fontSize: 13, lineHeight: 18 },
  // 按钮文案可换行、可收缩：英文比中文长时也不会把按钮撑出屏幕
  button: {
    backgroundColor: '#1f6feb',
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
    flexShrink: 1,
  },
});
