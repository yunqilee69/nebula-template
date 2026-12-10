/**
 * 登录页（手机号优先，方案 C）。
 *
 * <p>首屏只放手机号验证码登录；账号密码与邮箱登录收进「更多登录方式」底部弹层。
 * 服务端 `phoneEnabled=false` 时自动回落到下一个可用方式，避免出现空白页。</p>
 *
 * <p>注册小字的口径：
 * <ul>
 *   <li>手机号 / 邮箱验证码首次登录会自动建号时（`phoneRegisterAllowed` / `emailRegisterAllowed`），
 *       显示「未注册…验证通过后将自动创建账号」的提示，不再显示独立注册入口；</li>
 *   <li>当前通道不允许自动建号、但用户名注册开放时，显示「没有账号？注册」。</li>
 * </ul>
 * 这样不会把用户引到一个与当前登录方式不一致的注册表单。</p>
 *
 * <p>依赖 React Native 运行时，按基座约定不进入 `tsc` 编译图；
 * 表单校验、开关判定等纯逻辑在 `auth/login-service.ts` 并被单测覆盖。
 * 文案全部走 `useI18n()`（`mobile.auth.*`），页面内不留中文界面字面量。</p>
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { FrontendLoginConfigResp } from '../../../packages/client-sdk/index.ts';
import {
  getEnabledFormLoginMethods,
  isEmailRegisterAllowed,
  isPhoneRegisterAllowed,
  isUsernameRegisterAllowed,
  validateEmailLoginInput,
  validateLoginInput,
  validatePhoneLoginInput,
  validateSendEmailCodeInput,
  validateSendPhoneCodeInput,
  type FormLoginMethod,
} from '../auth/login-service.ts';
import { useI18n } from '../i18n/use-i18n.ts';

export interface LoginScreenProps {
  /** 登录开关（get-auth-config 或 init 兜底）。 */
  loginConfig?: FrontendLoginConfigResp | null;
  /** 用户名密码登录。 */
  onLogin: (username: string, password: string) => Promise<void>;
  /** 手机号验证码登录。 */
  onPhoneLogin: (phone: string, code: string) => Promise<void>;
  /** 邮箱验证码登录。 */
  onEmailLogin: (email: string, code: string) => Promise<void>;
  /** 发送手机验证码。 */
  onSendPhoneCode: (phone: string) => Promise<void>;
  /** 发送邮箱验证码。 */
  onSendEmailCode: (email: string) => Promise<void>;
  /** 打开注册页；未提供时隐藏注册入口。 */
  onRegister?: () => void;
  /** 企业代码；通过子域名无法解析租户时由用户手动填写。 */
  tenantCode?: string;
  onTenantCodeChange?: (value: string) => void;
}

/** 登录方式的图标与词条 key（名称/说明一律取词表，不写死文案）。 */
const METHOD_META: Record<
  FormLoginMethod,
  { labelKey: string; hintKey: string; icon: string }
> = {
  phone: {
    labelKey: 'mobile.auth.methodPhoneLabel',
    hintKey: 'mobile.auth.methodPhoneHint',
    icon: '📱',
  },
  username: {
    labelKey: 'mobile.auth.methodUsernameLabel',
    hintKey: 'mobile.auth.methodUsernameHint',
    icon: '🔑',
  },
  email: {
    labelKey: 'mobile.auth.methodEmailLabel',
    hintKey: 'mobile.auth.methodEmailHint',
    icon: '✉️',
  },
};

export function LoginScreen({
  loginConfig,
  onLogin,
  onPhoneLogin,
  onEmailLogin,
  onSendPhoneCode,
  onSendEmailCode,
  onRegister,
  tenantCode = '',
  onTenantCodeChange,
}: LoginScreenProps) {
  const { t } = useI18n();
  const enabledMethods = useMemo(() => getEnabledFormLoginMethods(loginConfig), [loginConfig]);
  const [activeMethod, setActiveMethod] = useState<FormLoginMethod>(
    () => enabledMethods[0] ?? 'username',
  );

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [phoneCode, setPhoneCode] = useState('');
  const [email, setEmail] = useState('');
  const [emailCode, setEmailCode] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [phoneCountdown, setPhoneCountdown] = useState(0);
  const [emailCountdown, setEmailCountdown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [sheetVisible, setSheetVisible] = useState(false);

  // 配置变化后确保当前方式仍然可用；优先回落到配置里的第一个可用方式。
  useEffect(() => {
    if (enabledMethods.length > 0 && !enabledMethods.includes(activeMethod)) {
      setActiveMethod(enabledMethods[0] ?? 'username');
    }
  }, [enabledMethods, activeMethod]);

  // 手机号 / 邮箱分别倒计时：切到另一种方式时，原来的倒计时继续走，不互相阻塞。
  useEffect(() => {
    if (phoneCountdown <= 0 && emailCountdown <= 0) return;
    const timer = setTimeout(() => {
      setPhoneCountdown((value) => Math.max(0, value - 1));
      setEmailCountdown((value) => Math.max(0, value - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [phoneCountdown, emailCountdown]);

  const activeCountdown = activeMethod === 'phone' ? phoneCountdown : activeMethod === 'email' ? emailCountdown : 0;

  /**
   * 异常 → 展示文案。
   *
   * <p>服务端 message 已按 `Accept-Language` 本地化，优先展示；只有服务端没给文案时
   * 才用词表兜底 key（`fallbackKey`），页面里不出现中文字面量。</p>
   */
  const errorMessage = useCallback(
    (caught: unknown, fallbackKey: string): string =>
      caught instanceof Error && caught.message ? caught.message : t(fallbackKey),
    [t],
  );

  const handleSendCode = useCallback(async () => {
    if (sendingCode || activeCountdown > 0) return;
    setError(null);

    if (activeMethod === 'phone') {
      const validation = validateSendPhoneCodeInput(phone);
      if (!validation.ok) {
        setError(validation.message ?? t('mobile.auth.errors.phoneRequired'));
        return;
      }

      setSendingCode(true);
      try {
        await onSendPhoneCode(phone.trim());
        setPhoneCountdown(loginConfig?.phoneSendIntervalSeconds ?? 60);
      } catch (caught) {
        setError(errorMessage(caught, 'mobile.auth.sendCodeFailed'));
      } finally {
        setSendingCode(false);
      }
      return;
    }

    if (activeMethod === 'email') {
      const validation = validateSendEmailCodeInput(email);
      if (!validation.ok) {
        setError(validation.message ?? t('mobile.auth.errors.emailRequired'));
        return;
      }

      setSendingCode(true);
      try {
        await onSendEmailCode(email.trim());
        setEmailCountdown(loginConfig?.emailSendIntervalSeconds ?? 60);
      } catch (caught) {
        setError(errorMessage(caught, 'mobile.auth.sendCodeFailed'));
      } finally {
        setSendingCode(false);
      }
    }
  }, [
    activeCountdown,
    activeMethod,
    email,
    errorMessage,
    loginConfig?.emailSendIntervalSeconds,
    loginConfig?.phoneSendIntervalSeconds,
    onSendEmailCode,
    onSendPhoneCode,
    phone,
    sendingCode,
    t,
  ]);

  const handleSubmit = useCallback(async () => {
    if (submitting || enabledMethods.length === 0) return;
    setError(null);

    if (activeMethod === 'phone') {
      const validation = validatePhoneLoginInput({ phone, code: phoneCode });
      if (!validation.ok) {
        setError(validation.message ?? t('mobile.auth.checkInput'));
        return;
      }

      setSubmitting(true);
      try {
        await onPhoneLogin(phone.trim(), phoneCode.trim());
      } catch (caught) {
        setError(errorMessage(caught, 'mobile.auth.loginFailed'));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (activeMethod === 'email') {
      const validation = validateEmailLoginInput({ email, code: emailCode });
      if (!validation.ok) {
        setError(validation.message ?? t('mobile.auth.checkInput'));
        return;
      }

      setSubmitting(true);
      try {
        await onEmailLogin(email.trim(), emailCode.trim());
      } catch (caught) {
        setError(errorMessage(caught, 'mobile.auth.loginFailed'));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const validation = validateLoginInput({ username, password });
    if (!validation.ok) {
      setError(validation.message ?? t('mobile.auth.checkInput'));
      return;
    }

    setSubmitting(true);
    try {
      await onLogin(username, password);
    } catch (caught) {
      setError(errorMessage(caught, 'mobile.auth.loginFailed'));
    } finally {
      setSubmitting(false);
    }
  }, [
    activeMethod,
    email,
    emailCode,
    enabledMethods.length,
    errorMessage,
    onEmailLogin,
    onLogin,
    onPhoneLogin,
    password,
    phone,
    phoneCode,
    submitting,
    t,
    username,
  ]);

  const selectMethod = (method: FormLoginMethod) => {
    setActiveMethod(method);
    setError(null);
    setSheetVisible(false);
  };

  const openMethodSheet = () => {
    Keyboard.dismiss();
    setSheetVisible(true);
  };

  /** 发送验证码按钮上的文案：倒计时中显示剩余秒数，否则显示「获取验证码」。 */
  const sendCodeLabel =
    activeCountdown > 0
      ? t('mobile.auth.resendIn', { seconds: activeCountdown })
      : t('mobile.auth.sendCode');

  const renderRegisterLink = () => {
    if (!isUsernameRegisterAllowed(loginConfig) || !onRegister) return null;
    return (
      <View style={styles.registerRow}>
        <Text style={styles.hint}>{t('mobile.auth.registerHint')}</Text>
        <Pressable onPress={onRegister} hitSlop={8} testID="login-register">
          <Text style={styles.link}>{t('mobile.auth.registerAction')}</Text>
        </Pressable>
      </View>
    );
  };

  const renderRegistrationHint = () => {
    if (activeMethod === 'phone') {
      if (isPhoneRegisterAllowed(loginConfig)) {
        return <Text style={styles.hint}>{t('mobile.auth.autoCreatePhoneHint')}</Text>;
      }
      return renderRegisterLink();
    }

    if (activeMethod === 'email') {
      if (isEmailRegisterAllowed(loginConfig)) {
        return <Text style={styles.hint}>{t('mobile.auth.autoCreateEmailHint')}</Text>;
      }
      return renderRegisterLink();
    }

    return renderRegisterLink();
  };

  const renderCodeRow = (
    value: string,
    onChangeText: (next: string) => void,
    testID: string,
    sendTestID: string,
  ) => (
    <View style={styles.field}>
      <Text style={styles.label}>{t('mobile.auth.codeLabel')}</Text>
      <View style={styles.row}>
        <TextInput
          style={[styles.input, styles.codeInput]}
          value={value}
          onChangeText={onChangeText}
          placeholder={t('mobile.auth.codePlaceholder')}
          keyboardType="number-pad"
          autoCapitalize="none"
          autoCorrect={false}
          editable={!submitting}
          onSubmitEditing={() => void handleSubmit()}
          testID={testID}
        />
        <Pressable
          style={[
            styles.sendButton,
            (sendingCode || activeCountdown > 0) && styles.sendButtonDisabled,
          ]}
          disabled={sendingCode || activeCountdown > 0}
          onPress={() => void handleSendCode()}
          testID={sendTestID}
        >
          {sendingCode ? (
            <ActivityIndicator color="#1f6feb" size="small" />
          ) : (
            // 英文「Resend in 60s」比中文长：允许两行 + 可收缩，避免把输入框挤没
            <Text style={styles.sendText} numberOfLines={2}>
              {sendCodeLabel}
            </Text>
          )}
        </Pressable>
      </View>
    </View>
  );

  const renderMethodFields = () => {
    if (enabledMethods.length === 0) {
      return <Text style={styles.error}>{t('mobile.auth.noMethods')}</Text>;
    }

    if (activeMethod === 'phone') {
      return (
        <>
          <View style={styles.field}>
            <Text style={styles.label}>{t('mobile.auth.phoneLabel')}</Text>
            <TextInput
              style={styles.input}
              value={phone}
              onChangeText={setPhone}
              placeholder={t('mobile.auth.phonePlaceholder')}
              keyboardType="phone-pad"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!submitting}
              testID="login-phone"
            />
          </View>
          {renderCodeRow(phoneCode, setPhoneCode, 'login-phone-code', 'login-send-phone-code')}
        </>
      );
    }

    if (activeMethod === 'email') {
      return (
        <>
          <View style={styles.field}>
            <Text style={styles.label}>{t('mobile.auth.emailLabel')}</Text>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              placeholder={t('mobile.auth.emailPlaceholder')}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!submitting}
              testID="login-email"
            />
          </View>
          {renderCodeRow(emailCode, setEmailCode, 'login-email-code', 'login-send-email-code')}
        </>
      );
    }

    return (
      <>
        <View style={styles.field}>
          <Text style={styles.label}>{t('mobile.auth.usernameLabel')}</Text>
          <TextInput
            style={styles.input}
            value={username}
            onChangeText={setUsername}
            placeholder={t('mobile.auth.usernamePlaceholder')}
            autoCapitalize="none"
            autoCorrect={false}
            editable={!submitting}
            testID="login-username"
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
            onSubmitEditing={() => void handleSubmit()}
            testID="login-password"
          />
        </View>
      </>
    );
  };

  return (
    <>
      <KeyboardAvoidingView
        style={styles.root}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            <Text style={styles.title}>{t('mobile.auth.loginTitle')}</Text>

            {/* 是否渲染由组合根（App.tsx）决定：单租户部署不传 onTenantCodeChange。 */}
            {onTenantCodeChange ? (
              <View style={styles.field}>
                <Text style={styles.label}>{t('mobile.auth.tenantCodeOptionalLabel')}</Text>
                <TextInput
                  style={styles.input}
                  value={tenantCode}
                  onChangeText={onTenantCodeChange}
                  placeholder={t('mobile.auth.tenantCodeOptionalPlaceholder')}
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!submitting}
                  testID="login-tenant-code"
                />
              </View>
            ) : null}

            {renderMethodFields()}

            {error ? (
              <Text style={styles.error} testID="login-error">
                {error}
              </Text>
            ) : null}

            {enabledMethods.length > 0 ? (
              <Pressable
                style={[styles.button, submitting && styles.buttonDisabled]}
                disabled={submitting}
                onPress={() => void handleSubmit()}
                testID="login-submit"
              >
                {submitting ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <Text style={styles.buttonText}>{t('mobile.auth.loginAction')}</Text>
                )}
              </Pressable>
            ) : null}

            {renderRegistrationHint()}

            {enabledMethods.length > 1 ? (
              <Pressable
                style={styles.moreButton}
                onPress={openMethodSheet}
                testID="login-more-methods"
              >
                <Text style={styles.moreText}>{t('mobile.auth.moreMethods')}</Text>
                <Text style={styles.moreChevron}>⌄</Text>
              </Pressable>
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        visible={sheetVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setSheetVisible(false)}
      >
        <View style={styles.modalRoot}>
          <Pressable style={styles.backdrop} onPress={() => setSheetVisible(false)} />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>{t('mobile.auth.moreMethods')}</Text>

            {enabledMethods.map((method) => {
              const meta = METHOD_META[method];
              const active = method === activeMethod;
              return (
                <Pressable
                  key={method}
                  style={[styles.sheetItem, active && styles.sheetItemActive]}
                  onPress={() => selectMethod(method)}
                  testID={`login-method-${method}`}
                >
                  <Text style={styles.sheetIcon}>{meta.icon}</Text>
                  <View style={styles.sheetLabelWrap}>
                    <Text style={styles.sheetLabel}>{t(meta.labelKey)}</Text>
                    <Text style={styles.sheetHintText}>{t(meta.hintKey)}</Text>
                  </View>
                  {active ? (
                    <Text style={styles.sheetCurrent}>{t('mobile.auth.currentMethod')}</Text>
                  ) : null}
                </Pressable>
              );
            })}

            <Pressable style={styles.sheetCancel} onPress={() => setSheetVisible(false)}>
              <Text style={styles.sheetCancelText}>{t('common.actions.cancel')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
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
  row: { flexDirection: 'row', gap: 8, alignItems: 'stretch' },
  codeInput: { flex: 1, minWidth: 0 },
  sendButton: {
    minWidth: 96,
    maxWidth: 132,
    borderWidth: 1,
    borderColor: '#bfdbfe',
    backgroundColor: '#eff6ff',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 1,
  },
  sendButtonDisabled: { opacity: 0.55 },
  sendText: { color: '#1f6feb', fontSize: 13, fontWeight: '600', textAlign: 'center', flexShrink: 1 },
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
  hint: { color: '#64748b', fontSize: 12, lineHeight: 18, textAlign: 'center', flexShrink: 1 },
  registerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 2,
    paddingHorizontal: 4,
  },
  link: { color: '#1f6feb', fontSize: 12, fontWeight: '600', flexShrink: 1 },
  moreButton: { alignItems: 'center', paddingTop: 2, paddingBottom: 4, paddingHorizontal: 8 },
  moreText: { color: '#1f6feb', fontSize: 13, fontWeight: '600', textAlign: 'center', flexShrink: 1 },
  moreChevron: { color: '#1f6feb', fontSize: 12, marginTop: 1 },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(15, 23, 42, 0.38)' },
  sheet: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 24,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#cbd5e1',
    marginBottom: 14,
  },
  sheetTitle: { fontSize: 16, fontWeight: '600', color: '#0f172a', marginBottom: 10, flexShrink: 1 },
  sheetItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#f8fafc',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 8,
  },
  sheetItemActive: {
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#bfdbfe',
  },
  sheetIcon: { fontSize: 18 },
  sheetLabelWrap: { flex: 1, gap: 2 },
  sheetLabel: { fontSize: 14, color: '#0f172a', fontWeight: '500', flexShrink: 1 },
  sheetHintText: { fontSize: 11, color: '#94a3b8', marginTop: 2, flexShrink: 1, lineHeight: 15 },
  sheetCurrent: { fontSize: 11, color: '#1f6feb', fontWeight: '600', flexShrink: 0 },
  sheetCancel: { alignItems: 'center', paddingVertical: 12, marginTop: 2 },
  sheetCancelText: { color: '#64748b', fontSize: 14, textAlign: 'center' },
});
