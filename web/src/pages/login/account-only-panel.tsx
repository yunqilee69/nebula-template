import { Alert, Button, Card, Flex, Form, Input, Spin, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { AccountInvitation } from '@/components/account-invitation';
import type { AuthService } from '@/api/auth';
import type { PersonSummary, TenantInvitation } from '@/types/auth';

interface PasswordFormValues {
  oldPassword?: string;
  newPassword: string;
  confirmPassword: string;
}

export interface AccountOnlyPanelProps {
  accessToken: string;
  authService?: AuthService;
  initialInvitationToken?: string;
  onAcceptInvitation?: (token: string) => Promise<TenantInvitation | undefined>;
  onInvitationAccepted: () => void;
  onCredentialChanged: () => void;
  onReturn: () => void;
}

export function AccountOnlyPanel({
  accessToken,
  authService,
  initialInvitationToken,
  onAcceptInvitation,
  onInvitationAccepted,
  onCredentialChanged,
  onReturn,
}: AccountOnlyPanelProps) {
  const [person, setPerson] = useState<PersonSummary>();
  const [loading, setLoading] = useState(Boolean(authService?.getAccountOnlyPerson));
  const [loadError, setLoadError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);
  const [passwordForm] = Form.useForm<PasswordFormValues>();

  useEffect(() => {
    if (!authService?.getAccountOnlyPerson) {
      setLoading(false);
      return undefined;
    }
    let active = true;
    setLoading(true);
    setLoadError(undefined);
    void authService.getAccountOnlyPerson(accessToken)
      .then((result) => {
        if (!active) return;
        setPerson(result);
      })
      .catch(() => {
        if (active) setLoadError('无法读取个人账号');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [accessToken, authService]);

  const initialSetup = person?.passwordSet === false;

  const submitPassword = async ({ oldPassword, newPassword }: PasswordFormValues) => {
    if (!authService?.setAccountOnlyPassword) return;
    setSubmitting(true);
    try {
      await authService.setAccountOnlyPassword(accessToken, {
        ...(initialSetup ? {} : { oldPassword }),
        newPassword,
      });
      onCredentialChanged();
    } catch {
      setLoadError('密码更新失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Flex vertical gap={16}>
      {authService?.getAccountOnlyPerson ? (
        <Card title="个人账号资料">
          {loading ? <Spin /> : loadError && !person ? (
            <Alert type="warning" showIcon title={loadError} />
          ) : person ? (
            <Flex vertical gap={16}>
              <Typography.Text type="secondary">显示名称：{person.displayName || person.username}</Typography.Text>
              <Typography.Text>全局用户名：{person.username}</Typography.Text>
              {authService.setAccountOnlyPassword ? (
                <Form form={passwordForm} layout="vertical" onFinish={submitPassword}>
                  {initialSetup ? null : (
                    <Form.Item
                      label="当前密码"
                      name="oldPassword"
                      rules={[{ required: true, message: '请输入当前密码' }]}
                      preserve={false}
                    >
                      <Input.Password autoComplete="current-password" disabled={submitting} />
                    </Form.Item>
                  )}
                  <Form.Item
                    label="设置新密码"
                    name="newPassword"
                    rules={[{ required: true, message: '请输入新密码' }]}
                  >
                    <Input.Password autoComplete="new-password" disabled={submitting} />
                  </Form.Item>
                  <Form.Item
                    label="确认新密码"
                    name="confirmPassword"
                    dependencies={['newPassword']}
                    rules={[
                      { required: true, message: '请确认新密码' },
                      ({ getFieldValue }) => ({
                        validator(_, value: string | undefined) {
                          if (!value || getFieldValue('newPassword') === value) return Promise.resolve();
                          return Promise.reject(new Error('两次输入的密码不一致'));
                        },
                      }),
                    ]}
                  >
                    <Input.Password autoComplete="new-password" disabled={submitting} />
                  </Form.Item>
                  <Button type="primary" htmlType="submit" loading={submitting}>
                    {initialSetup ? '设置密码' : '修改密码'}
                  </Button>
                </Form>
              ) : null}
              {loadError && person ? <Alert type="error" showIcon title={loadError} /> : null}
            </Flex>
          ) : null}
        </Card>
      ) : null}
      <AccountInvitation
        initialToken={initialInvitationToken}
        onAccept={onAcceptInvitation}
        onAccepted={onInvitationAccepted}
        onReturn={onReturn}
      />
    </Flex>
  );
}
