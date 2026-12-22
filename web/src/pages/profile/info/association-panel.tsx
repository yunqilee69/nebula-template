import { CheckCircleOutlined, LinkOutlined } from '@ant-design/icons';
import { Button, Card, Form, Input, Modal, Space, Typography } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { personService } from '@/api/person';
import { useNebulaI18n } from '@/hooks/use-nebula-i18n';
import { useNotice } from '@/hooks/use-notice';
import { isNebulaBusinessError } from '@/request/create-request-client';
import { useAuthStore } from '@/stores/auth-store';
import { captureAuthTokenSnapshot, clearAuthTokensIfCurrent, isAuthTokenSnapshotCurrent, type AuthTokenSnapshot } from '@/utils/auth/token-session';

interface AssociationFormValues {
  username: string;
  password: string;
}

const PERSON_ALREADY_BOUND_CODE = 'auth.19018';

export function AssociationPanel() {
  const { t } = useNebulaI18n();
  const notice = useNotice();
  const currentUser = useAuthStore((state) => state.user);
  const [form] = Form.useForm<AssociationFormValues>();
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [ticket, setTicket] = useState<string>();
  const sessionRef = useRef<AuthTokenSnapshot>();

  const eligible = currentUser?.sessionType === 'TENANT'
    && currentUser.authenticationScope === 'ENTERPRISE'
    && currentUser.loginType === 'OAUTH2';

  useEffect(() => {
    if (!eligible) {
      setTicket(undefined);
      setConfirming(false);
      sessionRef.current = undefined;
      return;
    }

    const session = captureAuthTokenSnapshot();
    if (sessionRef.current && !isAuthTokenSnapshotCurrent(sessionRef.current)) {
      setTicket(undefined);
      setConfirming(false);
      form.resetFields();
      notice.error(t('auth.profileInfo.association.feedback.sessionChanged'));
    }
    sessionRef.current = session;
  }, [currentUser, eligible, form, notice, t]);

  const resetAssociation = () => {
    setTicket(undefined);
    setConfirming(false);
    form.resetFields();
  };

  const verify = async (values: AssociationFormValues) => {
    const session = captureAuthTokenSnapshot();
    if (!session.accessToken) {
      resetAssociation();
      notice.error(t('auth.profileInfo.association.feedback.sessionChanged'));
      return;
    }
    sessionRef.current = session;
    setLoading(true);
    try {
      const result = await personService.associateTicket({ username: values.username.trim(), password: values.password }, session);
      form.setFieldValue('password', '');
      if (!isAuthTokenSnapshotCurrent(session)) {
        resetAssociation();
        notice.error(t('auth.profileInfo.association.feedback.sessionChanged'));
        return;
      }
      setTicket(result.ticket);
      setConfirming(true);
    } catch {
      resetAssociation();
      notice.error(t('auth.profileInfo.association.feedback.ticketFailed'));
    } finally {
      setLoading(false);
    }
  };

  const complete = async () => {
    const currentSession = sessionRef.current;
    if (!ticket || !currentSession || !isAuthTokenSnapshotCurrent(currentSession)) {
      resetAssociation();
      notice.error(t('auth.profileInfo.association.feedback.sessionChanged'));
      return;
    }

    setLoading(true);
    try {
      await personService.associateComplete(ticket, currentSession);
      setTicket(undefined);
      setConfirming(false);
      form.resetFields();
      if (!clearAuthTokensIfCurrent(currentSession)) {
        notice.error(t('auth.profileInfo.association.feedback.sessionChanged'));
        return;
      }
      useAuthStore.getState().clearUser();
      notice.success(t('auth.profileInfo.association.feedback.success'));
    } catch (error: unknown) {
      resetAssociation();
      notice.error(t(
        isNebulaBusinessError(error) && error.code === PERSON_ALREADY_BOUND_CODE
          ? 'auth.profileInfo.association.feedback.conflict'
          : 'auth.profileInfo.association.feedback.completeFailed',
      ));
    } finally {
      setLoading(false);
    }
  };

  if (!eligible) return null;

  return (
    <Card title={<Space><LinkOutlined /><span>{t('auth.profileInfo.association.title')}</span></Space>}>
      <Space orientation="vertical" size="middle" className="w-full">
        <Typography.Paragraph type="secondary" className="mb-0">
          {t('auth.profileInfo.association.hint')}
        </Typography.Paragraph>
        <Form form={form} layout="vertical" onFinish={verify} disabled={loading} clearOnDestroy>
          <Form.Item
            name="username"
            label={t('auth.profileInfo.association.username')}
            rules={[{ required: true, message: t('auth.profileInfo.association.usernamePlaceholder') }]}
          >
            <Input autoComplete="username" placeholder={t('auth.profileInfo.association.usernamePlaceholder')} />
          </Form.Item>
          <Form.Item
            name="password"
            label={t('auth.profileInfo.association.password')}
            rules={[{ required: true, message: t('auth.profileInfo.association.passwordPlaceholder') }]}
          >
            <Input.Password autoComplete="current-password" placeholder={t('auth.profileInfo.association.passwordPlaceholder')} />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={loading} icon={<CheckCircleOutlined />}>
            {t('auth.profileInfo.association.verify')}
          </Button>
        </Form>
      </Space>
      <Modal
        open={confirming}
        title={t('auth.profileInfo.association.confirmTitle')}
        okText={t('auth.profileInfo.association.confirm')}
        cancelText={t('auth.profileInfo.association.cancel')}
        confirmLoading={loading}
        onOk={() => void complete()}
        onCancel={resetAssociation}
        mask={{ closable: false }}
      >
        <Space orientation="vertical">
          <Typography.Text>{t('auth.profileInfo.association.confirmContent')}</Typography.Text>
          <Typography.Text>{t('auth.profileInfo.association.preserveContent')}</Typography.Text>
          <Typography.Text type="warning">{t('auth.profileInfo.association.reloginContent')}</Typography.Text>
        </Space>
      </Modal>
    </Card>
  );
}
