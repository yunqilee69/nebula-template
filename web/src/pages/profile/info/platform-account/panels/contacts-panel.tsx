import { App, Button, Card, Col, Flex, Form, Input, Row, Typography } from 'antd';
import { useState } from 'react';
import { personService, type PersonContactChannel } from '@/api/person';
import { useNebulaI18n } from '@/hooks/use-nebula-i18n';
import { useAuthStore } from '@/stores/auth-store';
import type { PersonSummary } from '@/types/auth';
import {
  captureAuthTokenSnapshot, clearAuthTokensIfCurrent, isAuthTokenSnapshotCurrent, type AuthTokenSnapshot,
} from '@/utils/auth/token-session';

interface ContactFormValues {
  contact: string;
  code: string;
}

function ContactForm({ channel, verified }: { channel: PersonContactChannel; verified: boolean }) {
  const { message, modal } = App.useApp();
  const { t } = useNebulaI18n();
  const [form] = Form.useForm<ContactFormValues>();
  const [sent, setSent] = useState<{ contact: string; session: AuthTokenSnapshot }>();
  const [pending, setPending] = useState<'send' | 'update' | 'remove'>();
  const email = channel === 'email';
  const contactLabel = t(email ? 'auth.profileInfo.platformContacts.email' : 'auth.profileInfo.platformContacts.phone');
  const contactPlaceholder = t(email
    ? 'auth.profileInfo.platformContacts.emailPlaceholder' : 'auth.profileInfo.platformContacts.phonePlaceholder');
  const codePlaceholder = t('auth.profileInfo.platformContacts.codePlaceholder');

  const sendCode = async () => {
    const session = captureAuthTokenSnapshot();
    try {
      const { contact: raw } = await form.validateFields(['contact']);
      if (!isAuthTokenSnapshotCurrent(session)) return;
      const contact = raw.trim();
      setPending('send');
      await personService.sendContactCode(channel, contact, session);
      if (!isAuthTokenSnapshotCurrent(session)) return;
      setSent({ contact, session });
      form.setFieldValue('code', '');
      message.success(t('auth.profileInfo.platformContacts.codeSent'));
    } catch {
      // Validation and request errors are shown by the form and request layer.
    } finally {
      setPending(undefined);
    }
  };

  const mutate = async (session: AuthTokenSnapshot, values?: ContactFormValues) => {
    if (!isAuthTokenSnapshotCurrent(session)) return;
    setPending(values ? 'update' : 'remove');
    try {
      if (values) {
        await personService.updateContact(channel, values, session);
      } else {
        await personService.removeContact(channel, session);
      }
      if (!clearAuthTokensIfCurrent(session)) return;
      useAuthStore.getState().clearUser();
      message.success(t(values ? 'auth.profileInfo.platformContacts.updated' : 'auth.profileInfo.platformContacts.removed'));
    } catch {
      // The request layer shows business errors without signing out this session.
    } finally {
      setPending(undefined);
    }
  };

  const submit = ({ contact: raw, code }: ContactFormValues) => {
    if (pending) return;
    const contact = raw.trim();
    if (sent?.contact !== contact || !isAuthTokenSnapshotCurrent(sent.session)) {
      form.setFields([{
        name: 'code',
        errors: [t(email ? 'auth.profileInfo.platformContacts.codeRequiredForEmail' : 'auth.profileInfo.platformContacts.codeRequiredForPhone')],
      }]);
      return;
    }
    return mutate(sent.session, { contact, code });
  };

  const confirmRemoval = () => {
    const session = captureAuthTokenSnapshot();
    modal.confirm({
      title: t('auth.profileInfo.platformContacts.removeTitle'),
      content: t('auth.profileInfo.platformContacts.removeContent'),
      okText: t('auth.profileInfo.platformContacts.confirmRemoval'),
      okButtonProps: { danger: true },
      onOk: () => mutate(session),
    });
  };

  return (
    <Flex vertical gap="small">
      <Typography.Text type="secondary">
        {verified
          ? t(email ? 'auth.profileInfo.platformContacts.emailVerified' : 'auth.profileInfo.platformContacts.phoneVerified')
          : t('auth.profileInfo.platformContacts.notVerified')}
      </Typography.Text>
      <Form<ContactFormValues> name={`person-contact-${channel}`} form={form} layout="vertical" onFinish={submit}>
        <Form.Item name="contact" label={contactLabel} rules={[{ required: true, whitespace: true, message: contactPlaceholder }]}>
          <Input autoComplete={email ? 'email' : 'tel'} inputMode={email ? 'email' : 'tel'}
            placeholder={contactPlaceholder} maxLength={254} disabled={Boolean(pending)} />
        </Form.Item>
        <Button htmlType="button" onClick={sendCode} loading={pending === 'send'} disabled={Boolean(pending)}>
          {t(email ? 'auth.profileInfo.platformContacts.sendEmailCode' : 'auth.profileInfo.platformContacts.sendPhoneCode')}
        </Button>
        <Form.Item
          className="mt-4"
          name="code"
          label={t(email ? 'auth.profileInfo.platformContacts.emailCode' : 'auth.profileInfo.platformContacts.phoneCode')}
          rules={[{ required: true, pattern: /^[0-9]{6}$/, message: codePlaceholder }]}
        >
          <Input autoComplete="one-time-code" inputMode="numeric" maxLength={6}
            placeholder={codePlaceholder} disabled={Boolean(pending)} />
        </Form.Item>
        <Flex gap="small" wrap>
          <Button type="primary" htmlType="submit" loading={pending === 'update'} disabled={Boolean(pending)}>
            {t(email ? 'auth.profileInfo.platformContacts.updateEmail' : 'auth.profileInfo.platformContacts.updatePhone')}
          </Button>
          {verified ? (
            <Button danger htmlType="button" onClick={confirmRemoval} loading={pending === 'remove'} disabled={Boolean(pending)}>
              {t(email ? 'auth.profileInfo.platformContacts.removeEmail' : 'auth.profileInfo.platformContacts.removePhone')}
            </Button>
          ) : null}
        </Flex>
      </Form>
    </Flex>
  );
}

export function ContactsPanel({ person }: { person: PersonSummary }) {
  const { t } = useNebulaI18n();

  return (
    <Card title={t('auth.profileInfo.platformContacts.title')}>
      <Typography.Paragraph type="secondary">{t('auth.profileInfo.platformContacts.hint')}</Typography.Paragraph>
      <Row gutter={[24, 24]}>
        <Col xs={24} md={12}>
          <ContactForm channel="email" verified={person.emailVerified === true} />
        </Col>
        <Col xs={24} md={12}>
          <ContactForm channel="phone" verified={person.phoneVerified === true} />
        </Col>
      </Row>
    </Card>
  );
}
