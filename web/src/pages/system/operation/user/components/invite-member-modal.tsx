import { Alert, Button, Form, Input, InputNumber, Modal, Select, Space, Typography } from 'antd';
import { useEffect } from 'react';
import type { CreateTenantInvitationReq } from '@/api/auth-management';
import { useNebulaI18n } from '@/hooks/use-nebula-i18n';
import type { TenantInvitation } from '@/types/auth';
import type { OrgOptionResp, RoleOptionResp } from '@/types/auth-management';
import { buildInvitationUrl, getTenantCode } from '@/utils/tenant/tenant-host';

interface InviteMemberModalProps {
  open: boolean;
  roles: RoleOptionResp[];
  orgs: OrgOptionResp[];
  submitting: boolean;
  invitation: TenantInvitation | null;
  onCancel: () => void;
  onSubmit: (values: CreateTenantInvitationReq) => void;
}

export function InviteMemberModal({
  open,
  roles,
  orgs,
  submitting,
  invitation,
  onCancel,
  onSubmit,
}: InviteMemberModalProps) {
  const { t } = useNebulaI18n();
  const [form] = Form.useForm<CreateTenantInvitationReq>();

  useEffect(() => {
    if (open && !invitation) {
      form.resetFields();
    }
  }, [form, invitation, open]);

  const invitationCode = invitation?.code ?? invitation?.token;
  const invitationUrl = invitationCode
    ? buildInvitationUrl(invitationCode, getTenantCode() ?? '')
    : '';

  return (
    <Modal
      open={open}
      title={t('auth.userManagement.invite.title')}
      okButtonProps={{ style: { display: 'none' } }}
      cancelText={t('auth.userManagement.invite.close')}
      onCancel={onCancel}
      forceRender
      destroyOnHidden
    >
      {invitation ? (
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          <Alert type="success" showIcon title={t('auth.userManagement.feedback.inviteSuccess')} />
          <Typography.Text type="secondary">{t('auth.userManagement.invite.tokenHint')}</Typography.Text>
          <div>
            <Typography.Text strong>{t('auth.userManagement.invite.codeLabel')}</Typography.Text>
            <Typography.Paragraph copyable={{ text: invitationCode ?? '' }} style={{ marginBottom: 8, wordBreak: 'break-all' }}>
              {invitationCode}
            </Typography.Paragraph>
            <Typography.Text strong>{t('auth.userManagement.invite.linkLabel')}</Typography.Text>
            <Typography.Paragraph copyable={{ text: invitationUrl }} style={{ marginBottom: 0, wordBreak: 'break-all' }}>
              {invitationUrl}
            </Typography.Paragraph>
          </div>
        </Space>
      ) : (
        <Form<CreateTenantInvitationReq> form={form} layout="vertical" onFinish={onSubmit}>
          <Typography.Paragraph type="secondary">
            {t('auth.userManagement.invite.description')}
          </Typography.Paragraph>
          <Form.Item
            label={t('auth.userManagement.fields.email')}
            name="email"
            rules={[
              { type: 'email', message: t('auth.userManagement.invite.emailInvalid') },
            ]}
          >
            <Input placeholder={t('auth.userManagement.placeholders.email')} />
          </Form.Item>
          <Form.Item
            label={t('auth.userManagement.fields.phone')}
            name="phone"
            rules={[
              { whitespace: true },
            ]}
          >
            <Input placeholder={t('auth.userManagement.placeholders.phone')} />
          </Form.Item>
          <Form.Item label={t('auth.userManagement.fields.roles')} name="roleId">
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder={t('auth.userManagement.placeholders.roles')}
              options={roles.map((role) => ({ value: role.id, label: role.name }))}
            />
          </Form.Item>
          <Form.Item label={t('auth.userManagement.fields.orgs')} name="orgId">
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder={t('auth.userManagement.placeholders.orgs')}
              options={orgs.map((org) => ({ value: org.id, label: org.name }))}
            />
          </Form.Item>
          <Form.Item
            label={t('auth.userManagement.invite.expiresInDays')}
            name="expiresInDays"
            initialValue={7}
            rules={[{ type: 'number', min: 1, max: 365, message: t('auth.userManagement.invite.expiresInDaysInvalid') }]}
          >
            <InputNumber min={1} max={365} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            label={t('auth.userManagement.invite.maxUses')}
            name="maxUses"
            initialValue={1}
            rules={[{ type: 'number', min: 1, message: t('auth.userManagement.invite.maxUsesInvalid') }]}
          >
            <InputNumber min={1} style={{ width: '100%' }} />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={submitting} block>
            {t('auth.userManagement.invite.submit')}
          </Button>
        </Form>
      )}
    </Modal>
  );
}
