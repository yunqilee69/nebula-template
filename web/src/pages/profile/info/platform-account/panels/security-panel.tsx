import { App, Button, Card, Form, Input, Typography } from 'antd';
import { personService } from '@/api/person';
import { useNebulaI18n } from '@/hooks/use-nebula-i18n';
import { useAuthStore } from '@/stores/auth-store';
import { captureAuthTokenSnapshot, clearAuthTokensIfCurrent } from '@/utils/auth/token-session';

interface PasswordFormValues {
  oldPassword?: string;
  newPassword: string;
  confirmPassword: string;
}

export function SecurityPanel({ initialSetup }: { initialSetup: boolean }) {
  const { message } = App.useApp();
  const { t } = useNebulaI18n();
  const [passwordForm] = Form.useForm<PasswordFormValues>();

  return (
    <Card title={t('auth.profileInfo.platformPassword.title')}>
      <Typography.Paragraph type="secondary">{t('auth.profileInfo.platformPassword.hint')}</Typography.Paragraph>
      <Form
        name="platform-password"
        form={passwordForm}
        layout="vertical"
        style={{ maxWidth: 420 }}
        onFinish={async ({ oldPassword, newPassword }) => {
          const session = captureAuthTokenSnapshot();
          try {
            await personService.changePassword(initialSetup ? { newPassword } : { oldPassword, newPassword });
          } catch {
            // The request layer already shows the error notice.
            return;
          }
          if (!clearAuthTokensIfCurrent(session)) return;
          passwordForm.resetFields();
          useAuthStore.getState().clearUser();
          message.success(t('auth.profileInfo.feedback.passwordChangeSuccess'));
        }}
      >
        {initialSetup ? null : (
          <Form.Item
            name="oldPassword"
            label={t('auth.profileInfo.fields.oldPassword')}
            rules={[{ required: true, message: t('auth.profileInfo.validation.oldPasswordRequired') }]}
            preserve={false}
          >
            <Input.Password autoComplete="current-password" />
          </Form.Item>
        )}
        <Form.Item
          name="newPassword"
          label={t('auth.profileInfo.fields.newPassword')}
          rules={[{ required: true, message: t('auth.profileInfo.validation.newPasswordRequired') }]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <Form.Item
          name="confirmPassword"
          label={t('auth.profileInfo.fields.confirmPassword')}
          dependencies={['newPassword']}
          rules={[
            { required: true, message: t('auth.profileInfo.validation.confirmPasswordRequired') },
            ({ getFieldValue }) => ({
              validator(_, value: string | undefined) {
                if (!value || getFieldValue('newPassword') === value) {
                  return Promise.resolve();
                }
                return Promise.reject(new Error(t('auth.profileInfo.validation.passwordMismatch')));
              },
            }),
          ]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <Button type="primary" htmlType="submit" autoInsertSpace={false}>
          {initialSetup ? t('auth.profileInfo.platformPassword.set') : t('auth.profileInfo.actions.changePassword')}
        </Button>
      </Form>
    </Card>
  );
}
