import { ApartmentOutlined, ArrowLeftOutlined } from '@ant-design/icons';
import { Alert, Button, Flex, Form, Input, Typography } from 'antd';
import { useEffect, useRef, useState } from 'react';
import type { AuthService } from '@/api/auth';
import type { AuthInitResp, FrontendTenantResp } from '@/types/auth';
import { isNebulaBusinessError } from '@/request/business-error';
import { redirectToTenantLogin } from './tenant-login-navigation';

interface TenantLoginEntryPanelProps {
  authService: AuthService;
  returnPath: string;
  onBack: () => void;
  isCurrentAuthScope: () => boolean;
  onTenantResolved: (tenantCode: string, config: AuthInitResp, tenant?: FrontendTenantResp) => void;
}

/**
 * 把企业代码解析为企业专属登录页；地址只采用服务端返回值。
 */
export function TenantLoginEntryPanel({
  authService,
  returnPath,
  onBack,
  isCurrentAuthScope,
  onTenantResolved,
}: TenantLoginEntryPanelProps) {
  const [tenantCode, setTenantCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const [entryUrl, setEntryUrl] = useState<string>();
  const [resolvedCode, setResolvedCode] = useState<string>();
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const normalizedCode = tenantCode.trim().toLowerCase();

  const submit = async () => {
    if (!normalizedCode) {
      setError('请输入企业代码。');
      return;
    }
    setLoading(true);
    setError(undefined);
    setEntryUrl(undefined);
    let resolvedInit: Awaited<ReturnType<NonNullable<AuthService['getTenantLoginInit']>>> | undefined;
    let resolvedConfig: AuthInitResp | undefined;
    try {
      resolvedInit = authService.getTenantLoginInit
        ? await authService.getTenantLoginInit(normalizedCode)
        : undefined;
      if (!mounted.current || !isCurrentAuthScope()) return;
      resolvedConfig = resolvedInit?.loginConfig ?? await authService.getAuthConfig(normalizedCode);
      if (!mounted.current || !isCurrentAuthScope()) return;
      if (authService.resolveTenantLoginEntry) {
        const entry = await authService.resolveTenantLoginEntry(normalizedCode);
        if (!mounted.current || !isCurrentAuthScope()) return;
        const target = buildTenantLoginUrl(entry.loginUrl, returnPath);
        if (!target) {
          setError('企业登录地址不可用，请联系企业管理员。');
          return;
        }
        setResolvedCode(normalizedCode);
        setEntryUrl(target);
      } else {
        onTenantResolved(normalizedCode, resolvedConfig, resolvedInit?.tenant);
        onBack();
      }
    } catch (caught: unknown) {
      if (!mounted.current || !isCurrentAuthScope()) return;
      const hasNoDedicatedEntry = isNebulaBusinessError(caught) && caught.code === 'auth.19035';
      if (hasNoDedicatedEntry && resolvedConfig) {
        onTenantResolved(normalizedCode, resolvedConfig, resolvedInit?.tenant);
        onBack();
        return;
      }
      setError(caught instanceof Error && caught.message
        ? caught.message
        : '无法验证企业代码，请检查后重试。');
      setResolvedCode(undefined);
    } finally {
      if (mounted.current && isCurrentAuthScope()) setLoading(false);
    }
  };

  return (
    <Flex vertical gap={16}>
      <Flex align="center" gap={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined aria-hidden />}
          aria-label="返回统一登录页"
          disabled={loading}
          onClick={onBack}
        />
        <Typography.Title level={4} style={{ margin: 0 }}>企业登录</Typography.Title>
      </Flex>
      <Typography.Text type="secondary">输入企业代码，验证后加载企业登录配置。</Typography.Text>
      {resolvedCode && <Typography.Text>登录企业：{resolvedCode}</Typography.Text>}
      <Form layout="vertical" onFinish={submit}>
        <Form.Item label="企业代码">
          <Input
            aria-label="企业代码"
            prefix={<ApartmentOutlined aria-hidden />}
            placeholder="请输入企业代码"
            autoComplete="off"
            autoFocus
            disabled={loading}
            value={tenantCode}
            onChange={(event) => {
              setTenantCode(event.target.value);
              setError(undefined);
              setEntryUrl(undefined);
              setResolvedCode(undefined);
            }}
          />
        </Form.Item>
        {error && (
          <Alert
            type="error"
            showIcon
            title={error}
            style={{ marginBottom: 16 }}
          />
        )}
        {entryUrl ? (
          <Button type="primary" block size="large" onClick={() => redirectToTenantLogin(entryUrl)}>
            前往企业登录页
          </Button>
        ) : (
          <Button type="primary" htmlType="submit" block size="large" loading={loading}>
            下一步
          </Button>
        )}
      </Form>
    </Flex>
  );
}

function buildTenantLoginUrl(loginUrl: string | undefined, returnPath: string): string | undefined {
  if (!loginUrl?.trim()) return undefined;
  try {
    const target = new URL(loginUrl.trim());
    if ((target.protocol !== 'https:' && target.protocol !== 'http:') || target.username || target.password) {
      return undefined;
    }
    if (returnPath && returnPath !== '/') {
      target.searchParams.set('redirect', returnPath);
    }
    return target.toString();
  } catch {
    return undefined;
  }
}
