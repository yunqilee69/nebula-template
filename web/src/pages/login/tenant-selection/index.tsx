import { ApartmentOutlined } from '@ant-design/icons';
import { Alert, Button, Card, Flex, Typography } from 'antd';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useNebulaLoginBadge } from '@/providers/login-badge-provider';
import { AuthShell } from '@/layouts/auth-shell';
import { useAuthStore } from '@/stores/auth-store';
import type { UnifiedLoginTenant } from '@/types/auth';
import { toCurrentUser } from '@/utils/auth/current-user';
import { isBusinessLoginResult } from '@/utils/auth/login-result';
import { clearAuthTokens, saveAuthTokens } from '@/utils/auth/token-session';
import { clearTenantSelection, readTenantSelection } from '@/utils/auth/tenant-selection';
import { normalizeAuthReturnPath } from '../auth-return-path';

export function TenantSelectionPage() {
  const { authService, loginPath, onLoginSuccess } = useNebulaLoginBadge();
  const navigate = useNavigate();
  const location = useLocation();
  const key: unknown = location.state?.key;
  const selection = readTenantSelection(key);
  const [loadingTenantId, setLoadingTenantId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const operation = useRef<string | null>(null);
  const authServiceRef = useRef(authService);

  useLayoutEffect(() => {
    if (authServiceRef.current === authService) return;
    authServiceRef.current = authService;
    operation.current = null;
    setLoadingTenantId(null);
  }, [authService]);

  useEffect(() => {
    if (new URLSearchParams(window.location.hash.slice(1)).has('selectionTicket')) {
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}`);
    }
  }, []);

  useEffect(() => () => { operation.current = null; }, []);

  const selectTenant = async (tenant: UnifiedLoginTenant) => {
    const pending = readTenantSelection(key);
    if (!pending) {
      setError('企业选择已失效，请重新登录。');
      return;
    }
    if (!authService?.continueTenantSelection) {
      setError('当前嵌入式认证服务未实现企业选择续接，请联系应用管理员升级认证服务。');
      return;
    }
    if (operation.current) return;
    operation.current = tenant.tenantId;
    setLoadingTenantId(tenant.tenantId);
    setError(null);
    let storedSession = false;
    try {
      const result = await authService.continueTenantSelection({ selectionTicket: pending.selectionTicket, tenantId: tenant.tenantId });
      if (operation.current !== tenant.tenantId) return;
      if (!isBusinessLoginResult(result, true) || (result.tenantId && result.tenantId !== tenant.tenantId)
        || (result.tenantCode && result.tenantCode !== tenant.code)) {
        setError('企业授权已失效或无法继续，请重新登录。');
        return;
      }
      clearTenantSelection(key);
      saveAuthTokens(result, { persist: pending.persist });
      storedSession = true;
      if (onLoginSuccess) {
        await onLoginSuccess(result);
      } else {
        const currentUser = await authService.getCurrentUser();
        if (operation.current !== tenant.tenantId) return;
        useAuthStore.getState().setUser(toCurrentUser(currentUser));
        navigate(normalizeAuthReturnPath(pending.returnPath), { replace: true });
      }
    } catch {
      if (operation.current !== tenant.tenantId) return;
      if (storedSession) {
        clearAuthTokens();
        useAuthStore.getState().clearUser();
      }
      setError('企业授权已失效或无法继续，请重新登录。');
    } finally {
      if (operation.current === tenant.tenantId) {
        operation.current = null;
        setLoadingTenantId(null);
      }
    }
  };

  const returnToLogin = () => {
    clearTenantSelection(key);
    const returnPath = normalizeAuthReturnPath(selection?.returnPath);
    navigate(returnPath === '/' ? loginPath : `${loginPath}?${new URLSearchParams({ redirect: returnPath })}`, { replace: true });
  };

  return (
    <AuthShell>
      <Flex vertical gap={16}>
        <div>
          <Typography.Title level={3} className="!my-0">选择企业</Typography.Title>
          <Typography.Text type="secondary">选择后将验证授权并建立企业会话。</Typography.Text>
        </div>
        {error ? <Alert type="error" showIcon title={error} /> : null}
        {selection ? (
          <Flex vertical gap={10}>
            {selection.tenants.map((tenant) => (
              <Card key={tenant.tenantId} size="small" styles={{ body: { padding: 0 } }}>
                <Button
                  type="text"
                  block
                  loading={loadingTenantId === tenant.tenantId}
                  disabled={Boolean(loadingTenantId)}
                  onClick={() => void selectTenant(tenant)}
                  className="!h-auto !justify-start !whitespace-normal !p-3"
                >
                  <Flex align="center" gap={12} className="w-full text-left">
                    <ApartmentOutlined aria-hidden />
                    <Flex vertical gap={2}>
                      <Typography.Text strong>{tenant.name}</Typography.Text>
                      <Typography.Text type="secondary">{tenant.code}</Typography.Text>
                    </Flex>
                  </Flex>
                </Button>
              </Card>
            ))}
          </Flex>
        ) : !error && !loadingTenantId ? (
          <Alert type="warning" showIcon title="企业选择已失效" description="请重新登录。" />
        ) : null}
        <Button type="link" disabled={Boolean(loadingTenantId)} onClick={returnToLogin}>返回登录</Button>
      </Flex>
    </AuthShell>
  );
}
