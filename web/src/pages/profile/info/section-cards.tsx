import { ReloadOutlined } from '@ant-design/icons';
import { Button, Card, Descriptions, Empty, Popconfirm, Space, Tag, theme as antdTheme } from 'antd';
import { createStyles } from 'antd-style';
import { useMemo } from 'react';
import { NebulaProTable } from '@/components/nebula-pro-table';
import type { NebulaPageReq, NebulaProColumns } from '@/components/nebula-pro-table';
import { useNebulaI18n } from '@/hooks/use-nebula-i18n';
import { useNotice } from '@/hooks/use-notice';
import type { ProfileService } from '@/api/profile';
import type { LoginRecordResp, OAuth2BindingResp } from '@/types/profile';
import {
  formatLoginRecordTime,
  renderLoginClientType,
  renderLoginDeviceInfo,
  renderLoginFailReason,
  renderLoginResult,
  renderLoginType,
} from '@/utils/login-record-presentation';

const useOAuth2Styles = createStyles(({ token }) => ({
  oauthGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
    gap: token.marginMD,
  },
}));

function renderProfileValue(value: string | number | undefined, fallback: string) {
  return value ?? fallback;
}

function buildLoginRecordPageReq(params: NebulaPageReq) {
  return {
    pageNum: params.pageNum,
    pageSize: params.pageSize,
  };
}

interface OAuth2BindingsCardProps {
  readonly bindings: OAuth2BindingResp[];
  readonly loading: boolean;
  readonly unbindProviderId?: string;
  readonly bindProviderId?: string;
  readonly onRefresh: () => void | Promise<void>;
  readonly onUnbind: (providerId: string) => void | Promise<void>;
  readonly onBind: (providerId: string) => void | Promise<void>;
}

export function OAuth2BindingsCard({ bindings, loading, unbindProviderId, bindProviderId, onRefresh, onUnbind, onBind }: OAuth2BindingsCardProps) {
  const { t } = useNebulaI18n();
  const { token } = antdTheme.useToken();
  const { styles } = useOAuth2Styles();
  const notProvided = t('auth.profileInfo.empty.notProvided');

  return (
    <Card title={t('auth.profileInfo.sections.oauth2')} loading={loading} extra={<Button icon={<ReloadOutlined />} onClick={() => void onRefresh()}>{t('common.actions.refresh')}</Button>}>
      {bindings.length > 0 ? (
        <div className={styles.oauthGrid}>
          {bindings.map((binding) => (
            <Card key={binding.providerId} data-testid={`oauth2-provider-${binding.providerId}`} size="small" title={binding.providerName ?? binding.providerId}>
              <Space orientation="vertical" size={token.marginSM} className="w-full">
                <Tag color={binding.bound ? 'success' : 'default'}>{binding.bound ? t('auth.profileInfo.status.bound') : t('auth.profileInfo.status.unbound')}</Tag>
                <Descriptions column={1} size="small">
                  <Descriptions.Item label={t('auth.profileInfo.fields.accountName')}>{renderProfileValue(binding.displayName ?? binding.providerUserId, notProvided)}</Descriptions.Item>
                  <Descriptions.Item label={t('auth.profileInfo.fields.createTime')}>{renderProfileValue(binding.linkedAt, notProvided)}</Descriptions.Item>
                </Descriptions>
                {binding.bound ? (
                  <Popconfirm title={t('auth.profileInfo.confirm.unbindTitle')} onConfirm={() => void onUnbind(binding.providerId)}>
                    <Button danger loading={unbindProviderId === binding.providerId}>{t('auth.profileInfo.actions.unbind')}</Button>
                  </Popconfirm>
                ) : (
                  <Button loading={bindProviderId === binding.providerId} onClick={() => void onBind(binding.providerId)}>{t('auth.profileInfo.actions.bind')}</Button>
                )}
              </Space>
            </Card>
          ))}
        </div>
      ) : (
        <Empty description={t('auth.profileInfo.empty.oauth2')} />
      )}
    </Card>
  );
}

interface LoginRecordsCardProps {
  readonly service: ProfileService;
}

export function LoginRecordsCard({ service }: LoginRecordsCardProps) {
  const { t } = useNebulaI18n();
  const notice = useNotice();
  const notProvided = t('auth.profileInfo.empty.notProvided');
  const columns = useMemo<NebulaProColumns<LoginRecordResp>[]>(() => [
    { title: t('auth.profileInfo.columns.loginType'), dataIndex: 'loginType', render: (_, record) => renderLoginType(record.loginType, t) },
    { title: t('auth.profileInfo.columns.clientType'), dataIndex: 'clientType', render: (_, record) => renderLoginClientType(record.clientType, record.clientTypeSource, t) },
    { title: t('auth.profileInfo.columns.loginIp'), dataIndex: 'loginIp', render: (_, record) => renderProfileValue(record.loginIp, notProvided) },
    { title: t('auth.profileInfo.columns.deviceInfo'), dataIndex: 'deviceInfo', render: (_, record) => renderLoginDeviceInfo(record, t) },
    { title: t('auth.profileInfo.columns.loginTime'), dataIndex: 'loginTime', render: (_, record) => formatLoginRecordTime(record.loginTime) },
    { title: t('auth.profileInfo.columns.success'), key: 'success', render: (_, record) => renderLoginResult(record.loginResult, t) },
    { title: t('auth.profileInfo.columns.failReason'), dataIndex: 'failReason', render: (_, record) => renderLoginFailReason(record.failReason, t) },
  ], [notProvided, t]);

  return (
    <Card title={t('auth.profileInfo.sections.loginRecords')}>
      <NebulaProTable<LoginRecordResp>
        columns={columns}
        rowKey={(record) => [record.loginTime, record.loginAccount, record.loginType, record.loginIp].filter((value) => value !== undefined && value !== '').join('-')}
        search={false}
        request={(params) => service.pageLoginRecords(buildLoginRecordPageReq(params))}
        onRequestError={(error) => {
          notice.error(t('auth.profileInfo.feedback.loginRecordsLoadFailed'));
          const message = error instanceof Error ? error.message : String(error);
          console.error('Failed to load login records', message);
        }}
        locale={{ emptyText: t('auth.profileInfo.empty.loginRecords') }}
      />
    </Card>
  );
}
