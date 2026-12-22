/**
 * 全局个人账号注册页。
 *
 * <p>只在服务端 `usernameRegisterAllowed=true` 时由登录页进入；手机号 / 邮箱验证码
 * 登录只接受已经验证的个人联系方式，不在登录时自动建号。</p>
 *
 * <p>依赖 React Native 运行时，不进入 `tsc` 编译图；校验逻辑在 `auth/login-service.ts`
 * （校验文案同样取自词表，见 `mobile.auth.errors.*`）。</p>
 */
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { FrontendLoginConfigResp } from '../../../packages/client-sdk/index.ts';
import { getEffectiveAuthTenantCode, validateRegisterInput } from '../auth/login-service.ts';
import { useI18n } from '../i18n/use-i18n.ts';

export interface RegisterScreenProps {
  loginConfig?: FrontendLoginConfigResp | null;
  targetTenantCode?: string;
  /** 提交注册；失败时抛错，页面展示 `error.message`（服务端已按语言本地化）。 */
  onRegister: (platformUsername: string, platformDisplayName: string, platformPassword: string) => Promise<void>;
  /** 返回登录页。 */
  onBack: () => void;
}

export function RegisterScreen({ loginConfig, targetTenantCode, onRegister, onBack }: RegisterScreenProps) {
  const { t } = useI18n();
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const minLength = loginConfig?.usernamePasswordMinLength;
  const maxLength = loginConfig?.usernamePasswordMaxLength;
  const effectiveTarget = getEffectiveAuthTenantCode(loginConfig, targetTenantCode);

  const submit = useCallback(async () => {
    if (submitting || success) return;

    const validation = validateRegisterInput(
      { platformUsername: username, platformDisplayName: displayName, platformPassword: password, confirmPassword },
      loginConfig,
    );
    if (!validation.ok) {
      setError(validation.message ?? t('mobile.auth.checkInput'));
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onRegister(username.trim(), displayName.trim(), password);
      setSuccess(true);
    } catch (caught) {
      // 服务端 message 已本地化，优先展示；没有 message 才用词表兜底
      setError(
        caught instanceof Error && caught.message
          ? caught.message
          : t('mobile.auth.registerSubmitFailed'),
      );
    } finally {
      setSubmitting(false);
    }
  }, [confirmPassword, displayName, loginConfig, onRegister, password, submitting, success, t, username]);

  /** 服务端下发的密码长度口径（注册专用）：中英文都按整句渲染，不在代码里拼串。 */
  const passwordRule = ((): string | null => {
    const hasMin = typeof minLength === 'number';
    const hasMax = typeof maxLength === 'number';
    if (hasMin && hasMax) return t('mobile.auth.passwordLengthRange', { min: minLength, max: maxLength });
    if (hasMin) return t('mobile.auth.passwordLengthMin', { min: minLength });
    if (hasMax) return t('mobile.auth.passwordLengthMax', { max: maxLength });
    return null;
  })();

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <Text style={styles.title}>{t('mobile.auth.registerTitle')}</Text>
          {effectiveTarget ? (
            <Text style={styles.help} testID="register-target-tenant">
              {t('mobile.auth.tenantCodeLabel', { code: effectiveTarget })}
            </Text>
          ) : null}

          {success ? (
            <>
              <Text style={styles.success} testID="register-success">
                {t('mobile.auth.registerSuccess')}
              </Text>
              <Pressable style={styles.button} onPress={onBack} testID="register-back">
                <Text style={styles.buttonText}>{t('mobile.auth.backToLogin')}</Text>
              </Pressable>
            </>
          ) : (
            <>
              <View style={styles.field}>
                <Text style={styles.label}>{t('mobile.auth.platformUsernameLabel')}</Text>
                <TextInput
                  style={styles.input}
                  value={username}
                  onChangeText={setUsername}
                  placeholder={t('mobile.auth.platformUsernamePlaceholder')}
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!submitting}
                  testID="register-username"
                />
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>{t('mobile.auth.platformDisplayNameLabel')}</Text>
                <TextInput
                  style={styles.input}
                  value={displayName}
                  onChangeText={setDisplayName}
                  placeholder={t('mobile.auth.platformDisplayNamePlaceholder')}
                  autoCapitalize="words"
                  autoCorrect={false}
                  editable={!submitting}
                  testID="register-display-name"
                />
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>{t('mobile.auth.passwordLabel')}</Text>
                <TextInput
                  style={styles.input}
                  value={password}
                  onChangeText={setPassword}
                  placeholder={t('mobile.auth.passwordPlaceholder')}
                  secureTextEntry
                  autoCapitalize="none"
                  editable={!submitting}
                  testID="register-password"
                />
                {passwordRule ? <Text style={styles.help}>{passwordRule}</Text> : null}
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>{t('mobile.auth.confirmPasswordLabel')}</Text>
                <TextInput
                  style={styles.input}
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder={t('mobile.auth.confirmPasswordPlaceholder')}
                  secureTextEntry
                  autoCapitalize="none"
                  editable={!submitting}
                  onSubmitEditing={() => void submit()}
                  testID="register-confirm-password"
                />
              </View>

              {error ? (
                <Text style={styles.error} testID="register-error">
                  {error}
                </Text>
              ) : null}

              <Pressable
                style={[styles.button, submitting && styles.buttonDisabled]}
                disabled={submitting}
                onPress={() => void submit()}
                testID="register-submit"
              >
                {submitting ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <Text style={styles.buttonText}>{t('mobile.auth.registerAction')}</Text>
                )}
              </Pressable>

              <Pressable style={styles.backLink} onPress={onBack} testID="register-back">
                <Text style={styles.backText}>{t('mobile.auth.haveAccountBack')}</Text>
              </Pressable>
            </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f8fafc' },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  card: { backgroundColor: '#ffffff', borderRadius: 16, padding: 20, gap: 12 },
  title: { fontSize: 22, fontWeight: '600', color: '#0f172a', flexShrink: 1 },
  field: { gap: 6 },
  label: { fontSize: 13, color: '#475569' },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: '#0f172a',
  },
  help: { color: '#94a3b8', fontSize: 11, lineHeight: 16 },
  button: {
    backgroundColor: '#1f6feb',
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    marginTop: 4,
  },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: '#ffffff', fontSize: 16, fontWeight: '600', textAlign: 'center', flexShrink: 1 },
  error: { color: '#dc2626', fontSize: 13, lineHeight: 18 },
  success: { color: '#16a34a', fontSize: 14, lineHeight: 20 },
  backLink: { alignItems: 'center', paddingVertical: 4, paddingHorizontal: 8 },
  backText: { color: '#1f6feb', fontSize: 13, textAlign: 'center', flexShrink: 1 },
});
