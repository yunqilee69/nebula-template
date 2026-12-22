import { ApartmentOutlined, ArrowLeftOutlined } from '@ant-design/icons';
import { Alert, Button, Flex, Form, Input, Typography } from 'antd';
import { useEffect, useRef, useState } from 'react';
import type { AuthService } from '@/api/auth';
import { isNebulaBusinessError } from '@/request/business-error';
import { redirectToTenantLogin } from './tenant-login-navigation';

interface TenantLoginEntryPanelProps {
  authService: AuthService;
  returnPath: string;
  onBack: () => void;
  isCurrentAuthScope: () => boolean;
}

/**
 * 把企业代码解析为企业专属登录页；地址只采用服务端返回值。
 */
export function TenantLoginEntryPanel({
  authService,
  returnPath,
  onBack,
  isCurrentAuthScope,
}: TenantLoginEntryPanelProps) {
  const [tenantCode, setTenantCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const [entryUnavailable, setEntryUnavailable] = useState(false);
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
    if (!authService.resolveTenantLoginEntry) {
      setError('当前环境不支持企业登录，请直接使用账号登录。');
      return;
    }
    setLoading(true);
    setError(undefined);
    setEntryUnavailable(false);
    try {
      const entry = await authService.resolveTenantLoginEntry(normalizedCode);
      if (!mounted.current || !isCurrentAuthScope()) return;
      const target = buildTenantLoginUrl(entry.loginUrl, returnPath);
      if (!target) {
        setError('企业登录地址不可用，请联系企业管理员。');
        setLoading(false);
        return;
      }
      redirectToTenantLogin(target);
    } catch (caught: unknown) {
      if (!mounted.current || !isCurrentAuthScope()) return;
      const hasNoDedicatedEntry = isNebulaBusinessError(caught) && caught.code === 'auth.19035';
      setEntryUnavailable(hasNoDedicatedEntry);
      setError(hasNoDedicatedEntry
        ? '该企业尚未配置独立登录页面，请返回统一登录页登录。'
        : caught instanceof Error && caught.message
          ? caught.message
          : '无法进入企业登录页，请检查企业代码后重试。');
      setLoading(false);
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
      <Typography.Text type="secondary">输入企业代码，前往该企业的专属登录页面。</Typography.Text>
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
              setEntryUnavailable(false);
            }}
          />
        </Form.Item>
        {error && (
          <Alert
            type={entryUnavailable ? 'info' : 'error'}
            showIcon
            title={error}
            action={entryUnavailable && (
              <Button size="small" onClick={onBack}>使用统一登录页登录</Button>
            )}
            style={{ marginBottom: 16 }}
          />
        )}
        <Button
          type="primary"
          htmlType="submit"
          block
          size="large"
          loading={loading}
        >
          下一步
        </Button>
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
