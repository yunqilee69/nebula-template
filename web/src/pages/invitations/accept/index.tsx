import { useEffect, useState } from 'react';
import { Alert, Button, Flex, Form, Input, Space, Typography } from 'antd';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { RegisterInvitationReq } from '@/types/auth';
import { useNebulaLoginBadge } from '@/providers/login-badge-provider';
import { useNebulaI18n } from '@/hooks/use-nebula-i18n';
import { AuthShell } from '@/layouts/auth-shell';
import { applyTenantCodeFromUrl } from '@/utils/tenant/tenant-host';

interface InvitationFormValues extends RegisterInvitationReq {}

export function AcceptInvitationPage() {
  const { t } = useNebulaI18n();
  const loginBadge = useNebulaLoginBadge();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const code = (searchParams.get('code') ?? searchParams.get('token') ?? '').trim();
  const [form] = Form.useForm<InvitationFormValues>();
  const [submitting, setSubmitting] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [sendingPhone, setSendingPhone] = useState(false);
  const [emailCountdown, setEmailCountdown] = useState(0);
  const [phoneCountdown, setPhoneCountdown] = useState(0);
  const [error, setError] = useState<string>();
  const [registered, setRegistered] = useState(false);

  useEffect(() => {
    applyTenantCodeFromUrl();
  }, []);

  useEffect(() => {
    if (!emailCountdown && !phoneCountdown) return undefined;
    const timer = window.setInterval(() => {
      setEmailCountdown((value) => Math.max(0, value - 1));
      setPhoneCountdown((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [emailCountdown, phoneCountdown]);

  const sendCode = async (channel: 'EMAIL' | 'PHONE') => {
    const field = channel === 'EMAIL' ? 'email' : 'phone';
    const value = String(form.getFieldValue(field) ?? '').trim();
    if (!value) {
      await form.validateFields([field]).catch(() => undefined);
      return;
    }
    if (!code || !loginBadge.authService?.sendInvitationCode) return;
    const setSending = channel === 'EMAIL' ? setSendingEmail : setSendingPhone;
    const setCountdown = channel === 'EMAIL' ? setEmailCountdown : setPhoneCountdown;
    setError(undefined);
    setSending(true);
    try {
      await loginBadge.authService.sendInvitationCode(code, { channel, contact: value });
      setCountdown(60);
    } catch {
      setError(t('auth.invitationAcceptance.registerFailed'));
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = async (values: InvitationFormValues) => {
    const email = values.email?.trim();
    const phone = values.phone?.trim();
    if (!email && !phone) {
      setError(t('auth.invitationAcceptance.contactRequired'));
      return;
    }
    if ((email && !values.emailCode?.trim()) || (phone && !values.phoneCode?.trim())) {
      setError(t('auth.invitationAcceptance.codeRequired'));
      return;
    }
    const registerInvitation = loginBadge.authService?.registerInvitation;
    if (!code || !registerInvitation) return;

    setSubmitting(true);
    setError(undefined);
    try {
      const result = await registerInvitation(code, {
        ...(email ? { email, emailCode: values.emailCode?.trim() } : {}),
        ...(phone ? { phone, phoneCode: values.phoneCode?.trim() } : {}),
        ...(values.displayName?.trim() ? { displayName: values.displayName.trim() } : {}),
      });
      if (result.status !== 'ACCEPTED') throw new Error('invitation registration was not accepted');
      setRegistered(true);
    } catch {
      setError(t('auth.invitationAcceptance.registerFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const loginHref = loginBadge.loginPath;

  return (
    <AuthShell>
      <Flex vertical gap={18}>
        <div>
          <Typography.Title level={3} style={{ marginBottom: 4 }}>
            {t('auth.invitationAcceptance.title')}
          </Typography.Title>
          <Typography.Text type="secondary">{t('auth.invitationAcceptance.description')}</Typography.Text>
        </div>
        {!code ? (
          <Alert type="error" showIcon title={t('auth.invitationAcceptance.missingCode')} />
        ) : registered ? (
          <>
            <Alert type="success" showIcon title={t('auth.invitationAcceptance.success')} />
            <Button type="primary" block onClick={() => navigate(loginBadge.loginPath, { replace: true })}>
              {t('auth.invitationAcceptance.goToLogin')}
            </Button>
          </>
        ) : (
          <Form<InvitationFormValues> form={form} layout="vertical" onFinish={handleSubmit}>
            {error ? <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} /> : null}
            <Form.Item
              label={t('auth.invitationAcceptance.email')}
              name="email"
              rules={[{ type: 'email', message: t('auth.userManagement.invite.emailInvalid') }]}
            >
              <Input autoComplete="email" />
            </Form.Item>
            <Form.Item label={t('auth.invitationAcceptance.emailCode')}>
              <Space.Compact block>
                <Form.Item name="emailCode" noStyle>
                  <Input aria-label={t('auth.invitationAcceptance.emailCode')} inputMode="numeric" />
                </Form.Item>
                <Button type="default" disabled={sendingEmail || emailCountdown > 0} loading={sendingEmail} onClick={() => void sendCode('EMAIL')}>
                  {emailCountdown > 0
                    ? t('auth.invitationAcceptance.secondsRemaining', { seconds: emailCountdown })
                    : t('auth.invitationAcceptance.sendEmailCode')}
                </Button>
              </Space.Compact>
            </Form.Item>
            <Form.Item label={t('auth.invitationAcceptance.phone')} name="phone">
              <Input autoComplete="tel" />
            </Form.Item>
            <Form.Item label={t('auth.invitationAcceptance.phoneCode')}>
              <Space.Compact block>
                <Form.Item name="phoneCode" noStyle>
                  <Input aria-label={t('auth.invitationAcceptance.phoneCode')} inputMode="numeric" />
                </Form.Item>
                <Button type="default" disabled={sendingPhone || phoneCountdown > 0} loading={sendingPhone} onClick={() => void sendCode('PHONE')}>
                  {phoneCountdown > 0
                    ? t('auth.invitationAcceptance.secondsRemaining', { seconds: phoneCountdown })
                    : t('auth.invitationAcceptance.sendPhoneCode')}
                </Button>
              </Space.Compact>
            </Form.Item>
            <Form.Item label={t('auth.invitationAcceptance.displayName')} name="displayName">
              <Input autoComplete="name" />
            </Form.Item>
            <Button type="primary" htmlType="submit" loading={submitting} block>
              {t('auth.invitationAcceptance.submit')}
            </Button>
          </Form>
        )}
        {code && !registered ? (
          <Typography.Text type="secondary" style={{ textAlign: 'center' }}>
            {t('auth.invitationAcceptance.existingAccount')} <Link to={loginHref}>{t('auth.invitationAcceptance.goToLogin')}</Link>
            <br />{t('auth.invitationAcceptance.loginHint')}
          </Typography.Text>
        ) : null}
      </Flex>
    </AuthShell>
  );
}
