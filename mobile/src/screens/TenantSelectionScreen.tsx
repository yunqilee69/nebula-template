import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { TenantSelectionChallenge } from '../auth/login-service.ts';
import { useI18n } from '../i18n/use-i18n.ts';

export interface TenantSelectionScreenProps {
  challenge: TenantSelectionChallenge;
  onSelect: (tenantId: string) => Promise<void>;
  onCancel: () => void;
}

export function TenantSelectionScreen({ challenge, onSelect, onCancel }: TenantSelectionScreenProps) {
  const { t } = useI18n();
  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(null);
  const submitStarted = useRef(false);

  const select = async (tenantId: string) => {
    if (submitStarted.current) return;
    submitStarted.current = true;
    setSelectedTenantId(tenantId);
    await onSelect(tenantId);
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>{t('mobile.auth.tenantSelectionTitle')}</Text>
        <Text style={styles.hint}>{t('mobile.auth.tenantSelectionHint')}</Text>
      </View>
      <View style={styles.list}>
        {challenge.tenants.map((tenant) => {
          const pending = selectedTenantId === tenant.tenantId;
          return (
            <Pressable
              key={tenant.tenantId}
              accessibilityRole="button"
              accessibilityState={{ disabled: selectedTenantId !== null }}
              style={[styles.tenant, selectedTenantId !== null && styles.disabled]}
              disabled={selectedTenantId !== null}
              onPress={() => void select(tenant.tenantId)}
              testID={`tenant-selection-${tenant.code}`}
            >
              <View style={styles.tenantContent}>
                <Text style={styles.name}>{tenant.name}</Text>
                <Text style={styles.code}>{tenant.code}</Text>
                {tenant.primaryDomain ? (
                  <Text style={styles.domain}>{t('mobile.auth.tenantSelectionDomain', { domain: tenant.primaryDomain })}</Text>
                ) : null}
              </View>
              {pending ? <ActivityIndicator color="#1f6feb" /> : null}
            </Pressable>
          );
        })}
      </View>
      <Pressable
        accessibilityRole="button"
        style={[styles.cancel, selectedTenantId !== null && styles.disabled]}
        disabled={selectedTenantId !== null}
        onPress={onCancel}
        testID="tenant-selection-cancel"
      >
        <Text style={styles.cancelText}>{t('mobile.auth.backToLogin')}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 24, justifyContent: 'center', gap: 16 },
  header: { gap: 8, marginBottom: 4 },
  title: { fontSize: 24, fontWeight: '700', color: '#0f172a', flexShrink: 1 },
  hint: { fontSize: 15, lineHeight: 22, color: '#64748b', flexShrink: 1 },
  list: { gap: 10 },
  tenant: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#fff',
  },
  tenantContent: { flex: 1, gap: 3 },
  name: { fontSize: 17, fontWeight: '600', color: '#0f172a', flexShrink: 1 },
  code: { fontSize: 13, color: '#475569' },
  domain: { fontSize: 12, color: '#64748b', flexShrink: 1 },
  disabled: { opacity: 0.55 },
  cancel: { minHeight: 48, justifyContent: 'center', alignItems: 'center', padding: 10 },
  cancelText: { color: '#1f6feb', fontSize: 16, fontWeight: '600', textAlign: 'center', flexShrink: 1 },
});
