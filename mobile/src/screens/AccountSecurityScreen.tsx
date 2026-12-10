/**
 * 账号安全页：账号信息、第三方登录绑定状态、登录记录。
 *
 * <p>数据全部来自服务端，进入页面时并发拉取；支持下拉刷新和登录记录分页加载。
 * 第三方绑定目前只读（绑定/解绑依赖浏览器 OAuth 回调，使用 Web 端个人中心），
 * 这样不会在移动端放一个点了没反应的按钮。</p>
 *
 * <p>依赖 React Native 运行时，不进入 `tsc` 编译图；格式化与服务调用在
 * `auth/profile-service.ts` 并被单测覆盖（服务层同样只输出词表文案，不硬编码中文）。</p>
 */
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type {
  LoginRecordResp,
  OAuth2BindingResp,
  ProfileResp,
} from '../../../packages/client-sdk/index.ts';
import {
  formatAccountStatus,
  formatBindingStatus,
  formatClientType,
  formatDateTime,
  formatLoginResult,
  formatLoginType,
  type ProfileService,
} from '../auth/profile-service.ts';
import { useI18n } from '../i18n/use-i18n.ts';

const PAGE_SIZE = 10;

function InfoRow({ label, value }: { label: string; value?: string }) {
  const { t } = useI18n();
  const text = value?.trim() ? value : t('common.notProvided');
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{text}</Text>
    </View>
  );
}

function SectionError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useI18n();
  return (
    <View style={styles.sectionError}>
      <Text style={styles.sectionErrorText}>{message}</Text>
      <Pressable style={styles.retryButton} onPress={onRetry}>
        <Text style={styles.retryText}>{t('mobile.app.retry')}</Text>
      </Pressable>
    </View>
  );
}

function BindingRow({ binding }: { binding: OAuth2BindingResp }) {
  const { t } = useI18n();
  const account = binding.displayName || binding.providerUserId;
  const linkedAt = formatDateTime(binding.linkedAt);
  const meta = [account, linkedAt !== '-' ? linkedAt : undefined]
    .filter((value): value is string => typeof value === 'string' && value.length > 0)
    .join(' · ');

  return (
    <View style={styles.bindingRow}>
      <View style={styles.bindingBody}>
        <Text style={styles.bindingName}>{binding.providerName || binding.providerId}</Text>
        <Text style={styles.bindingMeta}>
          {binding.bound
            ? meta || t('mobile.profile.binding.linked')
            : t('mobile.profile.binding.unlinked')}
        </Text>
      </View>
      <View style={[styles.badge, binding.bound ? styles.badgeSuccess : styles.badgeMuted]}>
        <Text style={[styles.badgeText, binding.bound ? styles.badgeTextSuccess : styles.badgeTextMuted]}>
          {formatBindingStatus(binding.bound)}
        </Text>
      </View>
    </View>
  );
}

function LoginRecordRow({ record }: { record: LoginRecordResp }) {
  const { t } = useI18n();
  const success = record.loginResult === 'SUCCESS';
  const meta = [formatClientType(record.clientType), record.loginIp]
    .filter((value): value is string => typeof value === 'string' && value.length > 0)
    .join(' · ');

  return (
    <View style={styles.recordRow}>
      <View style={styles.recordHeader}>
        <Text style={styles.recordType}>{formatLoginType(record.loginType)}</Text>
        <View style={[styles.badge, success ? styles.badgeSuccess : styles.badgeDanger]}>
          <Text style={[styles.badgeText, success ? styles.badgeTextSuccess : styles.badgeTextDanger]}>
            {formatLoginResult(record.loginResult)}
          </Text>
        </View>
        <Text style={styles.recordTime}>{formatDateTime(record.loginTime)}</Text>
      </View>
      <Text style={styles.recordMeta}>{meta || '—'}</Text>
      {record.deviceInfo?.trim() ? (
        <Text style={styles.recordMeta}>
          {t('mobile.accountSecurityPage.deviceLabel', { device: record.deviceInfo.trim() })}
        </Text>
      ) : null}
      {!success && record.failReason ? (
        <Text style={styles.failReason}>
          {t('mobile.accountSecurityPage.failReasonLabel', { reason: record.failReason })}
        </Text>
      ) : null}
    </View>
  );
}

export interface AccountSecurityScreenProps {
  profileService: ProfileService;
}

export function AccountSecurityScreen({ profileService }: AccountSecurityScreenProps) {
  const { t } = useI18n();
  const [profile, setProfile] = useState<ProfileResp | null>(null);
  const [bindings, setBindings] = useState<OAuth2BindingResp[]>([]);
  const [records, setRecords] = useState<LoginRecordResp[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNum, setPageNum] = useState(1);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [bindingsError, setBindingsError] = useState<string | null>(null);
  const [recordsError, setRecordsError] = useState<string | null>(null);
  const [recordsRetry, setRecordsRetry] = useState<{ page: number; append: boolean } | null>(null);

  /**
   * 异常 → 展示文案：服务端 message 已按 `Accept-Language` 本地化，优先展示；
   * 只有服务端没给文案时才用词表兜底 key（页面不留中文字面量）。
   */
  const errorMessage = useCallback(
    (error: unknown, fallbackKey: string): string =>
      error instanceof Error && error.message ? error.message : t(fallbackKey),
    [t],
  );

  const loadProfile = useCallback(async () => {
    setProfileError(null);
    try {
      setProfile(await profileService.getProfile());
    } catch (caught) {
      setProfileError(errorMessage(caught, 'mobile.accountSecurityPage.loadProfileFailed'));
    }
  }, [errorMessage, profileService]);

  const loadBindings = useCallback(async () => {
    setBindingsError(null);
    try {
      const result = await profileService.listOAuth2Bindings();
      setBindings(result.providers ?? []);
    } catch (caught) {
      setBindingsError(errorMessage(caught, 'mobile.accountSecurityPage.loadBindingsFailed'));
    }
  }, [errorMessage, profileService]);

  const loadRecords = useCallback(
    async (page: number, append: boolean) => {
      if (append) setLoadingMore(true);
      setRecordsError(null);
      setRecordsRetry(null);
      try {
        const result = await profileService.pageLoginRecords(page, PAGE_SIZE);
        const list = result.data ?? [];
        setTotal(result.total ?? 0);
        setRecords((previous) => (append ? [...previous, ...list] : list));
        setPageNum(page);
      } catch (caught) {
        setRecordsError(errorMessage(caught, 'mobile.accountSecurityPage.loadRecordsFailed'));
        setRecordsRetry({ page, append });
      } finally {
        if (append) setLoadingMore(false);
      }
    },
    [errorMessage, profileService],
  );

  const loadAll = useCallback(
    async (mode: 'initial' | 'refresh') => {
      if (mode === 'initial') setLoading(true);
      else setRefreshing(true);
      await Promise.allSettled([loadProfile(), loadBindings(), loadRecords(1, false)]);
      if (mode === 'initial') setLoading(false);
      else setRefreshing(false);
    },
    [loadBindings, loadProfile, loadRecords],
  );

  useEffect(() => {
    void loadAll('initial');
  }, [loadAll]);

  const hasMore = records.length < total;
  const displayName = profile?.nickname || profile?.username || t('mobile.accountSecurityPage.title');
  const avatarText = (Array.from(profile?.nickname || profile?.username || '?')[0] ?? '?').toUpperCase();

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#1f6feb" />
        <Text style={styles.loadingText}>{t('mobile.accountSecurityPage.loading')}</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.container}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void loadAll('refresh')}
          tintColor="#1f6feb"
          colors={['#1f6feb']}
        />
      }
    >
      <View style={styles.topBar}>
        <Text style={styles.topHint}>{t('mobile.accountSecurityPage.topHint')}</Text>
        <Pressable
          onPress={() => void loadAll('refresh')}
          disabled={refreshing}
          hitSlop={8}
          testID="security-refresh"
        >
          <Text style={styles.refreshText}>
            {refreshing ? t('mobile.accountSecurityPage.refreshing') : t('common.actions.refresh')}
          </Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <View style={styles.profileHeader}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{avatarText}</Text>
          </View>
          <View style={styles.profileTitleWrap}>
            <Text style={styles.profileName}>{displayName}</Text>
            {profile?.username ? <Text style={styles.profileSub}>@{profile.username}</Text> : null}
          </View>
        </View>

        {profileError ? (
          <SectionError message={profileError} onRetry={() => void loadProfile()} />
        ) : (
          <View style={styles.infoList}>
            <InfoRow label={t('mobile.accountSecurityPage.username')} value={profile?.username} />
            <InfoRow label={t('mobile.accountSecurityPage.nickname')} value={profile?.nickname} />
            <InfoRow label={t('mobile.accountSecurityPage.phone')} value={profile?.phone} />
            <InfoRow label={t('mobile.accountSecurityPage.email')} value={profile?.email} />
            <InfoRow
              label={t('mobile.accountSecurityPage.status')}
              value={formatAccountStatus(profile?.status)}
            />
            <InfoRow
              label={t('mobile.accountSecurityPage.createTime')}
              value={formatDateTime(profile?.createTime)}
            />
          </View>
        )}
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.cardHeaderText}>
            <Text style={styles.cardTitle}>{t('mobile.accountSecurityPage.otherMethods')}</Text>
            <Text style={styles.cardSub}>{t('mobile.accountSecurityPage.otherMethodsSub')}</Text>
          </View>
        </View>

        {bindingsError ? (
          <SectionError message={bindingsError} onRetry={() => void loadBindings()} />
        ) : bindings.length === 0 ? (
          <Text style={styles.empty}>{t('mobile.accountSecurityPage.noBindings')}</Text>
        ) : (
          <View style={styles.bindingList}>
            {bindings.map((binding) => (
              <BindingRow key={binding.providerId} binding={binding} />
            ))}
          </View>
        )}

        {bindings.length > 0 ? (
          <Text style={styles.note}>{t('mobile.accountSecurityPage.bindingNote')}</Text>
        ) : null}
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.cardHeaderText}>
            <Text style={styles.cardTitle}>{t('mobile.accountSecurityPage.loginRecords')}</Text>
            <Text style={styles.cardSub}>{t('mobile.accountSecurityPage.loginRecordsSub')}</Text>
          </View>
          {total > 0 ? (
            <Text style={styles.count}>{t('common.pagination.total', { total })}</Text>
          ) : null}
        </View>

        {recordsError && records.length === 0 ? (
          <SectionError
            message={recordsError}
            onRetry={() => void loadRecords(recordsRetry?.page ?? 1, recordsRetry?.append ?? false)}
          />
        ) : (
          <>
            {recordsError ? (
              <SectionError
                message={recordsError}
                onRetry={() => void loadRecords(recordsRetry?.page ?? 1, recordsRetry?.append ?? false)}
              />
            ) : null}
            {records.length === 0 ? (
              <Text style={styles.empty}>{t('mobile.accountSecurityPage.noRecords')}</Text>
            ) : (
              <View style={styles.recordList}>
                {records.map((record, index) => (
                  <LoginRecordRow
                    key={
                      record.id ??
                      `${record.loginTime ?? ''}-${record.loginType ?? ''}-${record.loginIp ?? ''}-${index}`
                    }
                    record={record}
                  />
                ))}
              </View>
            )}

            {!recordsError && records.length > 0 && hasMore ? (
              <Pressable
                style={styles.loadMore}
                disabled={loadingMore}
                onPress={() => void loadRecords(pageNum + 1, true)}
                testID="security-load-more"
              >
                {loadingMore ? (
                  <ActivityIndicator color="#1f6feb" size="small" />
                ) : (
                  <Text style={styles.loadMoreText}>{t('mobile.accountSecurityPage.loadMore')}</Text>
                )}
              </Pressable>
            ) : !recordsError && records.length > 0 ? (
              <Text style={styles.note}>{t('mobile.accountSecurityPage.allLoaded')}</Text>
            ) : null}
          </>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#f8fafc',
  },
  loadingText: { color: '#64748b', fontSize: 13, textAlign: 'center', flexShrink: 1 },
  scroll: { flex: 1, backgroundColor: '#f8fafc' },
  container: { flexGrow: 1, padding: 16, gap: 12, backgroundColor: '#f8fafc' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  topHint: { flex: 1, color: '#64748b', fontSize: 12, lineHeight: 17 },
  refreshText: { color: '#1f6feb', fontSize: 12.5, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 12,
  },
  profileHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#1f6feb',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#ffffff', fontSize: 22, fontWeight: '600' },
  profileTitleWrap: { flex: 1 },
  profileName: { fontSize: 19, fontWeight: '600', color: '#0f172a', flexShrink: 1 },
  profileSub: { marginTop: 3, fontSize: 12, color: '#64748b', flexShrink: 1 },
  infoList: { borderTopWidth: 1, borderTopColor: '#f1f5f9', paddingTop: 10, gap: 8 },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 16,
  },
  // 标签允许换行：英文 "Registered at" / "Account status" 比中文长
  infoLabel: { fontSize: 13, color: '#64748b', flexShrink: 0 },
  infoValue: { flex: 1, minWidth: 96, textAlign: 'right', fontSize: 13, color: '#0f172a', lineHeight: 19 },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  cardHeaderText: { flex: 1 },
  cardTitle: { fontSize: 15, fontWeight: '600', color: '#0f172a', flexShrink: 1 },
  cardSub: { marginTop: 3, fontSize: 11.5, color: '#94a3b8', lineHeight: 16 },
  count: { fontSize: 11.5, color: '#94a3b8', flexShrink: 0 },
  empty: { paddingVertical: 12, textAlign: 'center', fontSize: 13, color: '#94a3b8', lineHeight: 18 },
  note: { fontSize: 11.5, color: '#94a3b8', textAlign: 'center', lineHeight: 17 },
  bindingList: { gap: 0 },
  bindingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  bindingBody: { flex: 1, gap: 3 },
  bindingName: { fontSize: 14, fontWeight: '500', color: '#0f172a', flexShrink: 1 },
  bindingMeta: { fontSize: 12, color: '#64748b', lineHeight: 17, flexShrink: 1 },
  badge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, flexShrink: 0 },
  badgeSuccess: { backgroundColor: '#dcfce7' },
  badgeMuted: { backgroundColor: '#f1f5f9' },
  badgeDanger: { backgroundColor: '#fee2e2' },
  badgeText: { fontSize: 11, fontWeight: '600' },
  badgeTextSuccess: { color: '#15803d' },
  badgeTextMuted: { color: '#64748b' },
  badgeTextDanger: { color: '#b91c1c' },
  recordList: { gap: 0 },
  recordRow: {
    paddingVertical: 11,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    gap: 4,
  },
  recordHeader: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  recordType: { fontSize: 13.5, fontWeight: '600', color: '#0f172a', flexShrink: 1 },
  recordTime: { marginLeft: 'auto', fontSize: 11.5, color: '#94a3b8', flexShrink: 1 },
  recordMeta: { fontSize: 12, color: '#64748b', lineHeight: 17, flexShrink: 1 },
  failReason: { fontSize: 12, color: '#b91c1c', lineHeight: 17 },
  loadMore: {
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  loadMoreText: { color: '#1f6feb', fontSize: 13, fontWeight: '600', textAlign: 'center', flexShrink: 1 },
  sectionError: { gap: 8, paddingVertical: 8 },
  sectionErrorText: { fontSize: 12.5, color: '#b91c1c', lineHeight: 18 },
  retryButton: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#eff6ff',
  },
  retryText: { color: '#1f6feb', fontSize: 12, fontWeight: '600', textAlign: 'center' },
});
