import { App, Avatar, Button, Card, Descriptions, Divider, Flex, Form, Input, Modal, Tag, Typography, theme as antdTheme } from 'antd';
import { useState } from 'react';
import { personService } from '@/api/person';
import { useNebulaI18n } from '@/hooks/use-nebula-i18n';
import { personStatusMeta } from '@/pages/tenant-config/person-management/person-status';
import { useAuthStore } from '@/stores/auth-store';
import type { PersonSummary } from '@/types/auth';
import { captureAuthTokenSnapshot, clearAuthTokensIfCurrent } from '@/utils/auth/token-session';

interface ProfilePanelProps {
  person: PersonSummary;
  onUpdated: (person: PersonSummary) => void;
}

export function ProfilePanel({ person, onUpdated }: ProfilePanelProps) {
  const { message } = App.useApp();
  const { t } = useNebulaI18n();
  const { token } = antdTheme.useToken();
  const [form] = Form.useForm<{ displayName: string }>();
  const [editingUsername, setEditingUsername] = useState(false);
  const [saving, setSaving] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const displayName = person.displayName || person.username;

  const submit = async (values: { displayName: string }) => {
    setSaving(true);
    try {
      const updated = await personService.updateProfile(values);
      onUpdated(updated);
      message.success('资料已更新');
    } finally {
      setSaving(false);
    }
  };

  const submitUsername = async ({ username }: { username: string }) => {
    const normalized = username.trim().toLowerCase();
    if (normalized === person.username) {
      setEditingUsername(false);
      return;
    }
    const session = captureAuthTokenSnapshot();
    setRenaming(true);
    try {
      await personService.rename({ username: username.trim() });
    } catch {
      // The request layer already shows the error notice.
      return;
    } finally {
      setRenaming(false);
    }
    if (!clearAuthTokensIfCurrent(session)) return;
    useAuthStore.getState().clearUser();
    message.success(t('auth.profileInfo.platformUsername.renamed'));
  };

  return (
    <Card title={t('auth.profileInfo.sections.account')}>
      <Flex vertical gap={token.marginLG}>
        <Flex align="center" gap={token.marginSM} wrap>
          <Avatar size={64} style={{ background: token.colorPrimary, flexShrink: 0 }}>
            {displayName.slice(0, 1).toUpperCase()}
          </Avatar>
          <Typography.Title level={4} className="m-0">{displayName}</Typography.Title>
          {person.platformAdmin ? <Tag color="blue">平台管理员</Tag> : null}
        </Flex>

        <Typography.Paragraph type="secondary" className="m-0">
          平台账号是跨企业的全局身份，用于关联你在各企业的账号；企业内的权限和角色仍由各企业独立管理。
        </Typography.Paragraph>

        <Descriptions bordered column={{ xs: 1, sm: 2 }}>
          <Descriptions.Item label={t('auth.profileInfo.platformUsername.title')}>
            <Flex gap="small" align="center" wrap>
              <Typography.Text>{person.username}</Typography.Text>
              <Button size="small" autoInsertSpace={false} onClick={() => setEditingUsername(true)}>
                {t('auth.profileInfo.platformUsername.action')}
              </Button>
            </Flex>
          </Descriptions.Item>
          <Descriptions.Item label="显示名称">{person.displayName || '-'}</Descriptions.Item>
          <Descriptions.Item label="账号 ID">
            <Typography.Text copyable code style={{ wordBreak: 'break-all' }}>{person.id}</Typography.Text>
          </Descriptions.Item>
          <Descriptions.Item label="账号状态">
            <Tag color={personStatusMeta(person.status).color}>{personStatusMeta(person.status).label}</Tag>
          </Descriptions.Item>
        </Descriptions>

        <Divider style={{ margin: 0 }} />

        <div>
          <Typography.Title level={5} style={{ marginTop: 0 }}>编辑资料</Typography.Title>
          <Form
            key={person.displayName ?? ''}
            form={form}
            layout="inline"
            initialValues={{ displayName: person.displayName }}
            onFinish={submit}
          >
            <Form.Item name="displayName" label="显示名称" rules={[{ required: true, message: '请输入显示名称' }]}>
              <Input placeholder="展示给其他成员的名称" style={{ width: 280 }} />
            </Form.Item>
            <Button type="primary" htmlType="submit" autoInsertSpace={false} loading={saving}>保存</Button>
          </Form>
        </div>

        <Modal
          title={t('auth.profileInfo.platformUsername.action')}
          open={editingUsername}
          onCancel={() => setEditingUsername(false)}
          closable={!renaming}
          keyboard={!renaming}
          mask={{ closable: false }}
          footer={null}
          destroyOnHidden
          afterClose={() => form.resetFields()}
        >
          <Typography.Paragraph type="secondary">
            {t('auth.profileInfo.platformUsername.hint')}
          </Typography.Paragraph>
          <Form
            name="platform-username"
            layout="vertical"
            clearOnDestroy
            initialValues={{ username: person.username }}
            onFinish={submitUsername}
          >
            <Form.Item
              name="username"
              label={t('auth.profileInfo.fields.username')}
              rules={[{ required: true, whitespace: true, message: t('auth.profileInfo.platformUsername.placeholder') }]}
            >
              <Input autoComplete="username" placeholder={t('auth.profileInfo.platformUsername.placeholder')} />
            </Form.Item>
            <Flex justify="end" gap="small">
              <Button disabled={renaming} onClick={() => setEditingUsername(false)}>{t('common.actions.cancel')}</Button>
              <Button type="primary" htmlType="submit" autoInsertSpace={false} loading={renaming}>{t('common.actions.save')}</Button>
            </Flex>
          </Form>
        </Modal>
      </Flex>
    </Card>
  );
}
