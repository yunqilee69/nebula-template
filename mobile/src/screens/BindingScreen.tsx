/**
 * 平台账号绑定页。租户登录成功但未关联平台账号时进入；绑定完成后才签发租户会话。
 *
 * <p>文案全部走 `useI18n()`（`mobile.binding.*` 与 `common.actions.*`，中英成对）。
 * 本地校验兜底文案同样取词表 key；提交失败优先展示服务端 message（已按
 * `Accept-Language` 本地化）。</p>
 */
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { BindingChallenge, CompleteBindingReq } from '../../../packages/client-sdk/index.ts';
import { useI18n } from '../i18n/use-i18n.ts';

export interface BindingScreenProps {
  challenge: BindingChallenge;
  onComplete: (payload: CompleteBindingReq) => Promise<void>;
  onCancel: () => void;
}

export function BindingScreen({ challenge, onComplete, onCancel }: BindingScreenProps) {
  const { t } = useI18n();
  const [action, setAction] = useState<'CREATE_NEW' | 'BIND_EXISTING'>('CREATE_NEW');
  const [username, setUsername] = useState(challenge.proposedUsername ?? '');
  const [displayName, setDisplayName] = useState(challenge.proposedDisplayName ?? '');
  const [password, setPassword] = useState('');
  const [account, setAccount] = useState('');
  const [credential, setCredential] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = useCallback(async () => {
    if (!challenge.bindingTicket) return;
    if (action === 'CREATE_NEW') {
      if (!username.trim()) {
        setError(t('mobile.binding.errors.usernameRequired'));
        return;
      }
      if (!password) {
        setError(t('mobile.binding.errors.passwordRequired'));
        return;
      }
    } else if (!account.trim() || !credential) {
      setError(t('mobile.binding.errors.accountRequired'));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onComplete(
        action === 'CREATE_NEW'
          ? {
              bindingTicket: challenge.bindingTicket,
              action,
              username: username.trim(),
              ...(displayName.trim() ? { displayName: displayName.trim() } : {}),
              password,
            }
          : {
              bindingTicket: challenge.bindingTicket,
              action,
              account: account.trim(),
              credential,
            },
      );
    } catch (caught) {
      // 服务端 message 已本地化，优先展示；没有 message 才用词表兜底
      setError(caught instanceof Error && caught.message ? caught.message : t('mobile.binding.submitFailed'));
    } finally {
      setSubmitting(false);
    }
  }, [account, action, challenge.bindingTicket, credential, displayName, onComplete, password, t, username]);

  if (challenge.pendingApproval || !challenge.bindingTicket) {
    return (
      <View style={styles.centered}>
        <Text style={styles.title}>{t('mobile.binding.pendingTitle')}</Text>
        <Text style={styles.hint}>{t('mobile.binding.pendingHint')}</Text>
        <Pressable style={styles.secondary} onPress={onCancel} testID="binding-cancel">
          <Text style={styles.secondaryText}>{t('mobile.auth.backToLogin')}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>{t('mobile.binding.title')}</Text>
      <Text style={styles.hint}>
        {challenge.bindingReason === 'LINK_REVOKED'
          ? t('mobile.binding.reasonRevoked')
          : t('mobile.binding.reasonFirstJoin')}
        {challenge.tenantCode
          ? t('mobile.binding.tenantSuffix', { tenantCode: challenge.tenantCode })
          : ''}
      </Text>

      <View style={styles.segment}>
        <Pressable
          style={[styles.segmentItem, action === 'CREATE_NEW' && styles.segmentActive]}
          onPress={() => setAction('CREATE_NEW')}
        >
          <Text
            style={[styles.segmentText, action === 'CREATE_NEW' && styles.segmentActiveText]}
            numberOfLines={2}
          >
            {t('mobile.binding.createNew')}
          </Text>
        </Pressable>
        <Pressable
          style={[styles.segmentItem, action === 'BIND_EXISTING' && styles.segmentActive]}
          onPress={() => setAction('BIND_EXISTING')}
        >
          <Text
            style={[styles.segmentText, action === 'BIND_EXISTING' && styles.segmentActiveText]}
            numberOfLines={2}
          >
            {t('mobile.binding.bindExisting')}
          </Text>
        </Pressable>
      </View>

      {action === 'CREATE_NEW' ? (
        <>
          <Field
            label={t('mobile.binding.fieldUsername')}
            value={username}
            onChangeText={setUsername}
            testID="binding-username"
          />
          <Field
            label={t('mobile.binding.fieldDisplayName')}
            value={displayName}
            onChangeText={setDisplayName}
            testID="binding-display-name"
          />
          <Field
            label={t('mobile.binding.fieldPassword')}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            testID="binding-password"
          />
        </>
      ) : (
        <>
          <Field
            label={t('mobile.binding.fieldExistingAccount')}
            value={account}
            onChangeText={setAccount}
            testID="binding-account"
          />
          <Field
            label={t('mobile.binding.fieldPassword')}
            value={credential}
            onChangeText={setCredential}
            secureTextEntry
            testID="binding-credential"
          />
        </>
      )}

      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Pressable
        style={[styles.button, submitting && styles.disabled]}
        onPress={() => void submit()}
        disabled={submitting}
        testID="binding-submit"
      >
        {submitting ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.buttonText}>{t('mobile.binding.submit')}</Text>
        )}
      </Pressable>
      <Pressable onPress={onCancel} testID="binding-cancel">
        <Text style={styles.link}>{t('mobile.auth.backToLogin')}</Text>
      </Pressable>
    </ScrollView>
  );
}

function Field(props: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  secureTextEntry?: boolean;
  testID: string;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{props.label}</Text>
      <TextInput
        style={styles.input}
        value={props.value}
        onChangeText={props.onChangeText}
        secureTextEntry={props.secureTextEntry}
        autoCapitalize="none"
        autoCorrect={false}
        testID={props.testID}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, gap: 12 },
  centered: { flex: 1, padding: 24, justifyContent: 'center', gap: 12 },
  title: { fontSize: 24, fontWeight: '600', color: '#0f172a', flexShrink: 1 },
  hint: { fontSize: 13, color: '#64748b', lineHeight: 19 },
  field: { gap: 6 },
  label: { fontSize: 13, color: '#334155', fontWeight: '500' },
  input: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10 },
  segment: { flexDirection: 'row', borderRadius: 8, overflow: 'hidden', borderWidth: 1, borderColor: '#cbd5e1' },
  // 分段控件文案按最多两行排：英文「Create a platform account」比中文长
  segmentItem: { flex: 1, paddingVertical: 10, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  segmentActive: { backgroundColor: '#1f6feb' },
  segmentText: { color: '#334155', fontSize: 13, textAlign: 'center', flexShrink: 1 },
  segmentActiveText: { color: '#fff' },
  button: {
    backgroundColor: '#1f6feb',
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  disabled: { opacity: 0.6 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600', textAlign: 'center', flexShrink: 1 },
  secondary: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    padding: 10,
    alignItems: 'center',
  },
  secondaryText: { color: '#334155', fontSize: 14, textAlign: 'center', flexShrink: 1 },
  link: { color: '#1f6feb', textAlign: 'center', fontSize: 14 },
  error: { color: '#dc2626', fontSize: 13, lineHeight: 18 },
});
