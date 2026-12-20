import { LockOutlined, UserOutlined } from '@ant-design/icons';
import { Alert, Button, Flex, Form, Input, Typography } from 'antd';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useNebulaLoginBadge } from '@/providers/login-badge-provider';
import { AuthShell } from '@/layouts/auth-shell';
import { useAuthStore } from '@/stores/auth-store';
import { toCurrentUser } from '@/utils/auth/current-user';
import { saveAuthTokens } from '@/utils/auth/token-session';
import type { LoginResp, UnifiedLoginReq, UnifiedLoginTenant } from '@/types/auth';
import { normalizeAuthReturnPath } from '../auth-return-path';
import { buildPlatformHandoffUrl } from '../platform-handoff-url';
import type { TenantSelectionState } from '../tenant-selection';

interface UnifiedLoginValues extends UnifiedLoginReq {}
type PersonLoginMode = 'unified' | 'phone' | 'email';

function getControlPlaneUrl(): string | undefined {
  return import.meta.env.VITE_CONTROL_PLANE_URL?.trim() || undefined;
}

function getMinimalTenant(tenant: UnifiedLoginTenant): UnifiedLoginTenant {
  return { tenantId: tenant.tenantId, code: tenant.code, name: tenant.name, primaryDomain: tenant.primaryDomain };
}

function isTenantSession(result: LoginResp): boolean {
  return result.flowStatus === 'SESSION' && Boolean(result.accessToken);
}

export function UnifiedLoginPage() {
  const loginBadge = useNebulaLoginBadge();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const returnPath = normalizeAuthReturnPath(searchParams.get('redirect') ?? undefined);
  const [mode, setMode] = useState<PersonLoginMode>('unified');
  const [loading, setLoading] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [phone, setPhone] = useState('');
  const [phoneCode, setPhoneCode] = useState('');
  const [email, setEmail] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const authService = loginBadge.authService;
  const hasUnifiedLogin = Boolean(authService?.unifiedLogin);
  const hasPersonPhoneLogin = Boolean(authService?.personPhoneLogin);
  const hasPersonEmailLogin = Boolean(authService?.personEmailLogin);
  const availableModes: PersonLoginMode[] = [
    ...(hasUnifiedLogin ? ['unified' as const] : []),
    ...(hasPersonPhoneLogin ? ['phone' as const] : []),
    ...(hasPersonEmailLogin ? ['email' as const] : []),
  ];
  const activeMode = availableModes.includes(mode) ? mode : availableModes[0] ?? 'unified';

  const completeSession = useCallback(async (result: LoginResp, destination: string) => {
    if (!isTenantSession(result)) {
      setError('登录结果无效，请重新开始登录。');
      return;
    }
    saveAuthTokens(result, { persist: true });
    if (loginBadge.onLoginSuccess) {
      await loginBadge.onLoginSuccess(result);
    } else {
      if (loginBadge.authService) {
        const currentUser = await loginBadge.authService.getCurrentUser();
        useAuthStore.getState().setUser(toCurrentUser(currentUser));
      }
      navigate(destination, { replace: true });
    }
  }, [loginBadge, navigate]);

  const completePersonLogin = useCallback(async (result: LoginResp) => {
    if (result.flowStatus === 'SESSION') {
      await completeSession(result, returnPath);
      return;
    }
    if (result.flowStatus === 'TENANT_SELECTION' && result.selectionTicket && result.tenants?.length) {
      const state: TenantSelectionState = {
        selectionTicket: result.selectionTicket,
        expiresIn: result.expiresIn,
        tenants: result.tenants.map(getMinimalTenant),
        returnPath,
      };
      navigate('/login/tenant-selection', { state });
      return;
    }
    setError('个人登录结果无效，请重新开始登录。');
  }, [completeSession, navigate, returnPath]);

  const sendPersonCode = async (kind: 'phone' | 'email') => {
    const sender = kind === 'phone' ? authService?.sendPersonPhoneCode : authService?.sendPersonEmailCode;
    if (!sender) {
      setError(`${kind === 'phone' ? '手机号' : '邮箱'}验证码发送暂不可用，请联系管理员。`);
      return;
    }
    const value = kind === 'phone' ? phone.trim() : email.trim();
    if (!value || (kind === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))) {
      setError(kind === 'phone' ? '请输入手机号' : '请输入有效邮箱');
      return;
    }
    setSendingCode(true);
    setError(null);
    try {
      if (kind === 'phone') await authService!.sendPersonPhoneCode!({ phone: value, purpose: 'PERSON_LOGIN' });
      else await authService!.sendPersonEmailCode!({ email: value, purpose: 'PERSON_LOGIN' });
    } catch {
      setError('验证码发送失败，请稍后重试。');
    } finally {
      setSendingCode(false);
    }
  };

  const handlePersonPhoneSubmit = async () => {
    const personPhoneLogin = authService?.personPhoneLogin;
    if (!personPhoneLogin) {
      setError('手机号验证码登录暂不可用，请联系管理员。');
      return;
    }
    if (!phone.trim() || !phoneCode.trim()) {
      setError('请输入手机号和验证码');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await completePersonLogin(await personPhoneLogin({ phone: phone.trim(), code: phoneCode.trim() }));
    } catch {
      setError('手机号验证码登录失败，请检查验证码后重试。');
    } finally {
      setLoading(false);
    }
  };

  const handlePersonEmailSubmit = async () => {
    const personEmailLogin = authService?.personEmailLogin;
    if (!personEmailLogin) {
      setError('邮箱验证码登录暂不可用，请联系管理员。');
      return;
    }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || !emailCode.trim()) {
      setError('请输入有效邮箱和验证码');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await completePersonLogin(await personEmailLogin({ email: email.trim(), code: emailCode.trim() }));
    } catch {
      setError('邮箱验证码登录失败，请检查验证码后重试。');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async ({ identifier, password }: UnifiedLoginValues) => {
    if (!loginBadge.authService) {
      setError('统一登录服务暂不可用，请联系管理员。');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const unifiedLogin = loginBadge.authService.unifiedLogin;
      if (!unifiedLogin) {
        setError('当前嵌入式认证服务未实现统一身份登录，请使用企业登录入口或升级认证服务。');
        return;
      }
      const result = await unifiedLogin({ identifier, password });
      if (result.flowStatus === 'SESSION') {
        await completeSession(result, returnPath);
      } else if (result.flowStatus === 'TENANT_SELECTION') {
        if (!result.selectionTicket || !result.tenants?.length) {
          setError('登录响应缺少可用的企业选择信息，请重新尝试。');
          return;
        }
        const state: TenantSelectionState = {
          selectionTicket: result.selectionTicket,
          expiresIn: result.expiresIn,
          tenants: result.tenants.map(getMinimalTenant),
          returnPath,
        };
        navigate('/login/tenant-selection', { state });
      } else if (result.flowStatus === 'PLATFORM_SESSION') {
        const handoff = result.platformHandoffTicket;
        const controlPlaneUrl = getControlPlaneUrl();
        if (!handoff) {
          setError('平台登录交接信息缺失，请重新登录或联系管理员。');
          return;
        }
        if (!controlPlaneUrl) {
          setError('平台控制台地址尚未配置，暂时无法继续平台登录。');
          return;
        }
        const targetUrl = buildPlatformHandoffUrl(controlPlaneUrl, handoff);
        if (!targetUrl) {
          setError('平台控制台地址配置无效，暂时无法继续平台登录。');
          return;
        }
        window.location.assign(targetUrl);
      } else {
        setError('无法识别登录结果，请稍后重试。');
      }
    } catch {
      setError('登录失败，请检查账号密码后重试。');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell>
      <Flex vertical gap={20}>
        <div>
          <Typography.Title level={3} style={{ marginBlock: 0 }}>统一身份登录</Typography.Title>
          <Typography.Text type="secondary">使用普通身份账号登录，再选择要进入的企业。</Typography.Text>
        </div>
        {error ? <Alert type="error" showIcon title={error} /> : null}
        {availableModes.length > 1 ? (
          <Flex gap={8} wrap>
            {availableModes.map((availableMode) => (
              <Button
                key={availableMode}
                type={activeMode === availableMode ? 'primary' : 'default'}
                onClick={() => { setMode(availableMode); setError(null); }}
              >
                {availableMode === 'unified' ? '账号密码登录' : availableMode === 'phone' ? '手机号验证码登录' : '邮箱验证码登录'}
              </Button>
            ))}
          </Flex>
        ) : null}
        {availableModes.length === 0 ? (
          <Alert type="info" showIcon title="统一登录暂不可用" description="请联系系统管理员检查认证服务配置。" />
        ) : activeMode === 'unified' && hasUnifiedLogin ? (
          <Form<UnifiedLoginValues> layout="vertical" onFinish={handleSubmit}>
            <Form.Item label="平台账号" name="identifier" rules={[{ required: true, message: '请输入平台账号' }]}>
              <Input autoComplete="username" prefix={<UserOutlined aria-hidden />} />
            </Form.Item>
            <Form.Item label="密码" name="password" rules={[{ required: true, message: '请输入密码' }]}>
              <Input.Password autoComplete="current-password" prefix={<LockOutlined aria-hidden />} />
            </Form.Item>
            <Button type="primary" htmlType="submit" loading={loading} block size="large">
              继续
            </Button>
          </Form>
        ) : activeMode === 'phone' && hasPersonPhoneLogin ? (
          <Form layout="vertical">
            <Form.Item label="手机号" htmlFor="person-phone" required>
              <Input id="person-phone" autoComplete="tel" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} />
            </Form.Item>
            <Form.Item label="验证码" htmlFor="person-phone-code" required>
              <Flex gap={8}>
                <Input id="person-phone-code" autoComplete="one-time-code" value={phoneCode} onChange={(event) => setPhoneCode(event.target.value)} />
                <Button loading={sendingCode} disabled={!authService?.sendPersonPhoneCode} onClick={() => void sendPersonCode('phone')}>
                  发送验证码
                </Button>
              </Flex>
            </Form.Item>
            {!authService?.sendPersonPhoneCode ? <Alert type="warning" showIcon title="手机号验证码发送暂不可用，请联系管理员。" /> : null}
            <Button aria-label="登录" type="primary" onClick={() => void handlePersonPhoneSubmit()} loading={loading} block size="large">登录</Button>
          </Form>
        ) : activeMode === 'email' && hasPersonEmailLogin ? (
          <Form layout="vertical">
            <Form.Item label="邮箱" htmlFor="person-email" required>
              <Input id="person-email" autoComplete="email" inputMode="email" value={email} onChange={(event) => setEmail(event.target.value)} />
            </Form.Item>
            <Form.Item label="验证码" htmlFor="person-email-code" required>
              <Flex gap={8}>
                <Input id="person-email-code" autoComplete="one-time-code" value={emailCode} onChange={(event) => setEmailCode(event.target.value)} />
                <Button loading={sendingCode} disabled={!authService?.sendPersonEmailCode} onClick={() => void sendPersonCode('email')}>
                  发送验证码
                </Button>
              </Flex>
            </Form.Item>
            {!authService?.sendPersonEmailCode ? <Alert type="warning" showIcon title="邮箱验证码发送暂不可用，请联系管理员。" /> : null}
            <Button aria-label="登录" type="primary" onClick={() => void handlePersonEmailSubmit()} loading={loading} block size="large">登录</Button>
          </Form>
        ) : (
          <Alert type="info" showIcon title="统一登录暂不可用" description="请联系系统管理员检查认证服务配置。" />
        )}
        <Button type="link" onClick={() => navigate(`/login?redirect=${encodeURIComponent(returnPath)}`)}>
          返回企业登录
        </Button>
      </Flex>
    </AuthShell>
  );
}
