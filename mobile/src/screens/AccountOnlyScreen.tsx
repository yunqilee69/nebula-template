import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { AccountOnlyCredential } from '../auth/login-service.ts';
import { useI18n } from '../i18n/use-i18n.ts';

export interface AccountOnlyScreenProps {
  message: string;
  credential: AccountOnlyCredential | null;
  onAcceptInvitation: (token: string) => Promise<void>;
  onBackToLogin: () => void;
}

export function AccountOnlyScreen({ message, credential, onAcceptInvitation, onBackToLogin }: AccountOnlyScreenProps) {
  const { t } = useI18n();
  const [invitationToken, setInvitationToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const accept = async () => {
    if (submitting) return;
    if (!credential || Date.now() >= credential.expiresAt) {
      setError(t('mobile.auth.errors.accountCredentialRequired'));
      return;
    }
    if (!invitationToken.trim()) {
      setError(t('mobile.auth.errors.invitationTokenRequired'));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onAcceptInvitation(invitationToken.trim());
      setInvitationToken('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('mobile.auth.loginFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text accessibilityRole="header" style={styles.title}>{t('mobile.auth.loginTitle')}</Text>
      <Text style={styles.message}>{message}</Text>
      <Text style={styles.label}>{t('mobile.auth.invitationTokenLabel')}</Text>
      <TextInput
        style={styles.input}
        value={invitationToken}
        onChangeText={setInvitationToken}
        placeholder={t('mobile.auth.invitationTokenPlaceholder')}
        autoCapitalize="none"
        autoCorrect={false}
        editable={!submitting}
        testID="account-only-invitation-token"
      />
      {error ? <Text accessibilityRole="alert" style={styles.error} testID="account-only-error">{error}</Text> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: submitting || !credential }}
        disabled={submitting || !credential}
        style={[styles.button, (submitting || !credential) && styles.disabled]}
        onPress={() => void accept()}
        testID="account-only-accept-invitation"
      >
        {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>{t('mobile.auth.acceptInvitationAction')}</Text>}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        disabled={submitting}
        onPress={onBackToLogin}
        style={styles.back}
        testID="account-only-back-to-login"
      >
        <Text style={styles.backText}>{t('mobile.auth.backToLogin')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: 24, gap: 14 },
  title: { fontSize: 24, fontWeight: '700', color: '#0f172a' },
  message: { fontSize: 15, lineHeight: 22, color: '#475569', flexShrink: 1 },
  label: { fontSize: 14, fontWeight: '600', color: '#334155' },
  input: { minHeight: 48, borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, paddingHorizontal: 12, color: '#0f172a' },
  error: { color: '#b91c1c' },
  button: { minHeight: 48, justifyContent: 'center', alignItems: 'center', borderRadius: 10, backgroundColor: '#1f6feb', padding: 12 },
  buttonText: { fontSize: 16, fontWeight: '600', color: '#fff' },
  disabled: { opacity: 0.5 },
  back: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  backText: { color: '#1f6feb', fontSize: 15 },
});
