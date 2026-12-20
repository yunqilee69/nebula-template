import { Alert, Button, Flex, Form, Input, Spin, Typography, type FormInstance } from 'antd';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useNebulaLoginBadge } from '@/providers/login-badge-provider';
import type { AuthInitResp, RegisterReq } from '@/types/auth';
import { AuthShell } from '@/layouts/auth-shell';
import { TenantCodeGate } from '@/components/tenant-code-gate';
import { isTenantResolutionError } from '@/utils/tenant/tenant-error';
import { resolveTenantHost, saveTenantCode } from '@/utils/tenant/tenant-host';

interface RegisterFormValues extends RegisterReq {
  confirmPassword: string;
  confirmPlatformPassword?: string;
}

const authConfigErrorDescription = '请稍后重试，或联系管理员检查认证配置。';

export function RegisterPage() {
  const loginBadge = useNebulaLoginBadge();
  const navigate = useNavigate();
  const [config, setConfig] = useState<AuthInitResp | null>(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [configError, setConfigError] = useState<string | null>(null);
  const [tenantError, setTenantError] = useState<string | null>(null);
  const [configReloadKey, setConfigReloadKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [form] = Form.useForm<RegisterFormValues>();
  const [sendingPhoneCode, setSendingPhoneCode] = useState(false);
  const [sendingEmailCode, setSendingEmailCode] = useState(false);
  const [phoneCountdown, setPhoneCountdown] = useState(0);
  const [emailCountdown, setEmailCountdown] = useState(0);
  const [codeError, setCodeError] = useState<string | null>(null);

  useEffect(() => {
    if (phoneCountdown <= 0) return;
    const timer = window.setTimeout(() => setPhoneCountdown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [phoneCountdown]);

  useEffect(() => {
    if (emailCountdown <= 0) return;
    const timer = window.setTimeout(() => setEmailCountdown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [emailCountdown]);

  useEffect(() => {
    if (!loginBadge.authService) {
      setConfigLoading(false);
      return;
    }

    let cancelled = false;
    setTenantError(null);
    loginBadge.authService
      .getAuthConfig()
      .then((resp) => {
        if (!cancelled) {
          setConfig(resp);
          setConfigLoading(false);
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          if (isTenantResolutionError(caught)) {
            setTenantError(caught instanceof Error ? caught.message : '当前访问地址未绑定企业');
          } else {
            setConfigError(authConfigErrorDescription);
          }
          setConfigLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [loginBadge.authService, configReloadKey]);

  if (configLoading) {
    return (
      <AuthShell>
        <Flex justify="center" className="p-6">
          <Spin description="加载中">
            <div />
          </Spin>
        </Flex>
      </AuthShell>
    );
  }

  if (!loginBadge.authService) {
    return (
      <AuthShell>
        <Alert type="info" title="注册功能未启用" description="请使用项目提供的注册入口，或在 NebulaProvider 的 loginBadge 中配置认证服务。" showIcon />
      </AuthShell>
    );
  }

  if (tenantError) {
    const hostTenantCode = resolveTenantHost().tenantCode;
    return (
      <AuthShell>
        {hostTenantCode ? (
          <Alert
            type="error"
            showIcon
            title="当前企业不可用"
            description={`访问地址绑定的企业「${hostTenantCode}」不存在或已停用，请检查访问地址或联系企业管理员。`}
          />
        ) : (
          <TenantCodeGate
            errorMessage={tenantError}
            onSubmit={(tenantCode) => {
              saveTenantCode(tenantCode);
              setConfigLoading(true);
              setConfigReloadKey((key) => key + 1);
            }}
          />
        )}
      </AuthShell>
    );
  }

  if (configError) {
    return (
      <AuthShell>
        <Alert type="error" title="加载认证配置失败" description={configError} showIcon />
      </AuthShell>
    );
  }

  if (config?.usernameRegisterAllowed === false) {
    return (
      <AuthShell>
        <Alert type="warning" title="暂不开放注册" description="当前系统未开放账号注册，请联系管理员开通账号。" showIcon />
      </AuthShell>
    );
  }

  const handleSubmit = async ({ confirmPassword: _confirmPassword, confirmPlatformPassword: _confirmPlatformPassword, ...values }: RegisterFormValues) => {
    setSubmitting(true);
    try {
      await loginBadge.authService?.register(values);
      if (loginBadge.onRegisterSuccess) {
        await loginBadge.onRegisterSuccess();
        return;
      }

      navigate(loginBadge.loginPath);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendContactCode = async (channel: 'phone' | 'email') => {
    const authService = loginBadge.authService;
    if (!authService) return;
    const field = channel === 'phone' ? 'personalPhone' : 'personalEmail';
    const value = String(form.getFieldValue(field) ?? '').trim();
    if (!value) {
      await form.validateFields([field]);
      return;
    }
    const sendPhone = authService.sendPersonPhoneCode;
    const sendEmail = authService.sendPersonEmailCode;
    if ((channel === 'phone' && !sendPhone) || (channel === 'email' && !sendEmail)) return;
    const setSending = channel === 'phone' ? setSendingPhoneCode : setSendingEmailCode;
    const setCountdown = channel === 'phone' ? setPhoneCountdown : setEmailCountdown;
    setSending(true);
    setCodeError(null);
    try {
      if (channel === 'phone') {
        await sendPhone?.({ phone: value, purpose: 'REGISTER_CONTACT' });
      } else {
        await sendEmail?.({ email: value, purpose: 'REGISTER_CONTACT' });
      }
      setCountdown(config?.phoneSendIntervalSeconds ?? 60);
    } catch {
      setCodeError('验证码发送失败，请稍后重试。');
    } finally {
      setSending(false);
    }
  };

  return (
    <AuthShell>
      <Form<RegisterFormValues> form={form} layout="vertical" onFinish={handleSubmit}>
        {codeError ? <Alert type="error" showIcon title={codeError} /> : null}
        <Form.Item label="用户名" name="username" rules={[{ required: true, message: '请输入用户名' }]}>
          <Input />
        </Form.Item>
        <Form.Item
          label="密码"
          name="password"
          rules={[
            { required: true, message: '请输入密码' },
            ...(config?.usernamePasswordMinLength
              ? [{ min: config.usernamePasswordMinLength, message: `密码长度不能少于${config.usernamePasswordMinLength}位` }]
              : []),
            ...(config?.usernamePasswordMaxLength
              ? [{ max: config.usernamePasswordMaxLength, message: `密码长度不能超过${config.usernamePasswordMaxLength}位` }]
              : []),
          ]}
        >
          <Input.Password />
        </Form.Item>
        {config?.tenantEnabled ? (
          <>
            <Typography.Title level={5}>普通身份账号</Typography.Title>
            <Typography.Text type="secondary">注册后可使用此身份在统一登录入口进入已关联企业。</Typography.Text>
            <Form.Item label="个人身份用户名" name="platformUsername" rules={[{ required: true, message: '请输入个人身份用户名' }]}>
              <Input autoComplete="username" />
            </Form.Item>
            <Form.Item label="个人身份显示名称" name="platformDisplayName" rules={[{ required: true, message: '请输入个人身份显示名称' }]}>
              <Input autoComplete="name" />
            </Form.Item>
            <Form.Item
              label="个人身份密码"
              name="platformPassword"
              rules={[
                { required: true, message: '请输入个人身份密码' },
              ]}
            >
              <Input.Password autoComplete="new-password" />
            </Form.Item>
            <Form.Item
              label="确认个人身份密码"
              name="confirmPlatformPassword"
              dependencies={['platformPassword']}
              rules={[
                { required: true, message: '请再次输入个人身份密码' },
                ({ getFieldValue }) => ({
                  validator(_, value) {
                    if (!value || getFieldValue('platformPassword') === value) return Promise.resolve();
                    return Promise.reject(new Error('两次个人身份密码不一致'));
                  },
                }),
              ]}
            >
              <Input.Password autoComplete="new-password" />
            </Form.Item>
            <Typography.Title level={5}>个人联系方式（可选）</Typography.Title>
            <Typography.Text type="secondary">填写联系方式时，需通过验证码验证后才会关联到普通身份。</Typography.Text>
            <ContactCodeField
              form={form}
              field="personalPhone"
              codeField="personalPhoneCode"
              label="个人手机号"
              codeLabel="个人手机验证码"
              placeholder="仅填写个人手机号"
              sending={sendingPhoneCode}
              countdown={phoneCountdown}
              buttonLabel="发送个人手机验证码"
              onSend={() => handleSendContactCode('phone')}
              rules={[{ pattern: /^\+?[\d\s()-]{6,20}$/, message: '请输入有效手机号' }]}
            />
            <ContactCodeField
              form={form}
              field="personalEmail"
              codeField="personalEmailCode"
              label="个人邮箱"
              codeLabel="个人邮箱验证码"
              placeholder="仅填写个人邮箱"
              sending={sendingEmailCode}
              countdown={emailCountdown}
              buttonLabel="发送个人邮箱验证码"
              onSend={() => handleSendContactCode('email')}
              rules={[{ type: 'email', message: '请输入有效邮箱' }]}
            />
          </>
        ) : null}
        <Form.Item
          label="确认密码"
          name="confirmPassword"
          dependencies={["password"]}
          rules={[
            { required: true, message: '请再次输入密码' },
            ({ getFieldValue }) => ({
              validator(_, value) {
                if (!value || getFieldValue('password') === value) {
                  return Promise.resolve();
                }
                return Promise.reject(new Error('两次密码不一致'));
              },
            }),
          ]}
        >
          <Input.Password />
        </Form.Item>
        <Form.Item>
          <Button type="primary" htmlType="submit" loading={submitting} block>
            注册
          </Button>
        </Form.Item>
      </Form>

      {loginBadge.loginPath && (
        <Flex justify="center" className="mt-4">
          <Typography.Text type="secondary">
            已有账号？
            <Link to={loginBadge.loginPath}>立即登录</Link>
          </Typography.Text>
        </Flex>
      )}
    </AuthShell>
  );
}

interface ContactCodeFieldProps {
  form: FormInstance<RegisterFormValues>;
  field: 'personalPhone' | 'personalEmail';
  codeField: 'personalPhoneCode' | 'personalEmailCode';
  label: string;
  codeLabel: string;
  placeholder: string;
  sending: boolean;
  countdown: number;
  buttonLabel: string;
  onSend: () => void;
  rules: NonNullable<Parameters<typeof Form.Item>[0]['rules']>;
}

function ContactCodeField({
  form,
  field,
  codeField,
  label,
  codeLabel,
  placeholder,
  sending,
  countdown,
  buttonLabel,
  onSend,
  rules,
}: ContactCodeFieldProps) {
  return (
    <>
      <Form.Item label={label} name={field} rules={rules}>
        <Input placeholder={placeholder} />
      </Form.Item>
      <Form.Item
        label={codeLabel}
        name={codeField}
        dependencies={[field]}
        rules={[
          ({ getFieldValue }) => ({
            validator(_, value) {
              const contactValue = getFieldValue(field);
              if (!contactValue && !value) return Promise.resolve();
              if (!contactValue) return Promise.reject(new Error(`请先填写${label}`));
              if (!value) return Promise.reject(new Error(`请输入${codeLabel}`));
              return Promise.resolve();
            },
          }),
        ]}
      >
        <Input
          placeholder={codeLabel}
          addonAfter={(
            <Button
              type="link"
              size="small"
              disabled={sending || countdown > 0}
              loading={sending}
              onClick={() => void onSend()}
            >
              {countdown > 0 ? `${countdown}s` : buttonLabel}
            </Button>
          )}
        />
      </Form.Item>
    </>
  );
}
