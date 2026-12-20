import { ApartmentOutlined } from '@ant-design/icons';
import { Alert, Button, Card, Flex, Typography } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useNebulaLoginBadge } from '@/providers/login-badge-provider';
import { AuthShell } from '@/layouts/auth-shell';
import { useAuthStore } from '@/stores/auth-store';
import type { LoginResp, UnifiedLoginTenant } from '@/types/auth';
import { toCurrentUser } from '@/utils/auth/current-user';
import { saveAuthTokens } from '@/utils/auth/token-session';
import { resolveTenantHost, saveTenantCode } from '@/utils/tenant/tenant-host';
import { normalizeAuthReturnPath } from '../auth-return-path';

export interface TenantSelectionState {
  selectionTicket: string;
  expiresIn?: number;
  tenants: UnifiedLoginTenant[];
  returnPath: string;
}

interface TenantSelectionHandoff {
  selectionTicket: string;
  tenantId: string;
  returnPath?: string;
}

function readTenantSelectionHandoff(hash: string): TenantSelectionHandoff | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const selectionTicket = params.get('selectionTicket');
  const tenantId = params.get('tenantId');
  if (!selectionTicket || !tenantId) return null;
  return {
    selectionTicket,
    tenantId,
    returnPath: normalizeAuthReturnPath(params.get('returnPath') ?? undefined),
  };
}

function isTenantSession(result: LoginResp): boolean {
  return result.flowStatus === 'SESSION' && Boolean(result.accessToken);
}

export function TenantSelectionPage() {
  const loginBadge = useNebulaLoginBadge();
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as TenantSelectionState | null;
  const handoff = useMemo(() => readTenantSelectionHandoff(window.location.hash), []);
  const [loadingTenantId, setLoadingTenantId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [handoffConsumed, setHandoffConsumed] = useState(false);
  const handoffStarted = useRef(false);
  const returnPath = normalizeAuthReturnPath(state?.returnPath ?? handoff?.returnPath);

  const completeSelectedSession = useCallback(async (result: LoginResp) => {
    saveAuthTokens(result, { persist: true });
    if (loginBadge.onLoginSuccess) {
      await loginBadge.onLoginSuccess(result);
    } else {
      if (loginBadge.authService) {
        const currentUser = await loginBadge.authService.getCurrentUser();
        useAuthStore.getState().setUser(toCurrentUser(currentUser));
      }
      navigate(returnPath, { replace: true });
    }
  }, [loginBadge, navigate, returnPath]);

  const continueSelection = useCallback(async (selectionTicket: string, tenantId: string) => {
    const continueTenantSelection = loginBadge.authService?.continueTenantSelection;
    if (!continueTenantSelection) {
      setError('当前嵌入式认证服务未实现企业选择续接，请联系应用管理员升级认证服务。');
      return;
    }
    setLoadingTenantId(tenantId);
    setError(null);
    try {
      const result = await continueTenantSelection({ selectionTicket, tenantId });
      if (!isTenantSession(result)) {
        setError('企业授权已失效或无法继续，请重新登录。');
        return;
      }
      await completeSelectedSession(result);
    } catch {
      setError('企业授权已失效或无法继续，请重新登录。');
    } finally {
      setLoadingTenantId(null);
    }
  }, [completeSelectedSession, loginBadge.authService]);

  useEffect(() => {
    if (!handoff || handoffStarted.current) return;
    handoffStarted.current = true;
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}`);
    setHandoffConsumed(true);
  }, [handoff]);

  const confirmHandoff = () => {
    if (!handoff) return;
    void continueSelection(handoff.selectionTicket, handoff.tenantId);
  };

  const selectTenant = (tenant: UnifiedLoginTenant) => {
    if (!state?.selectionTicket) {
      setError('企业选择票据已丢失，请重新登录。');
      return;
    }
    const { hostname, tenantCode: hostTenantCode } = resolveTenantHost();
    const destinationHost = tenant.primaryDomain?.trim().toLowerCase();
    if (destinationHost && destinationHost !== hostname) {
      const validHost = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(destinationHost);
      const { protocol, port } = window.location;
      const localDevelopment = destinationHost.endsWith('.localhost') && (hostname === 'localhost' || hostname.endsWith('.localhost'));
      if (!validHost || (protocol !== 'https:' && !(protocol === 'http:' && localDevelopment))) {
        setError('无法安全打开所选企业地址，请联系管理员检查企业域名配置。');
        return;
      }
      const fragment = new URLSearchParams({
        selectionTicket: state.selectionTicket,
        tenantId: tenant.tenantId,
        returnPath,
      });
      window.location.assign(`${protocol}//${destinationHost}${port ? `:${port}` : ''}/login/tenant-selection#${fragment.toString()}`);
      return;
    }
    if (!destinationHost && hostTenantCode && hostTenantCode !== tenant.code.toLowerCase()) {
      setError('所选企业尚未配置可用的主域名，请联系管理员。');
      return;
    }
    if (!destinationHost && !hostTenantCode) saveTenantCode(tenant.code);
    void continueSelection(state.selectionTicket, tenant.tenantId);
  };

  if (handoffConsumed || handoff) {
    return (
      <AuthShell>
        <Flex vertical gap={16}>
          <Typography.Title level={3} style={{ marginBlock: 0 }}>{loadingTenantId ? '正在进入企业' : '确认企业登录'}</Typography.Title>
          {error ? <Alert type="error" showIcon title={error} /> : (
            <Alert
              type="warning"
              showIcon
              title="请确认这是你主动发起的登录"
              description="继续后，此浏览器将使用该一次性票据登录所选企业，可能替换当前登录状态。若你没有主动发起此操作，请返回统一登录。"
            />
          )}
          {!loadingTenantId && !error ? (
            <Button type="primary" onClick={confirmHandoff}>确认并进入企业</Button>
          ) : null}
          {error ? <Button type="primary" onClick={() => navigate('/login/unified', { replace: true })}>返回统一登录</Button> : null}
        </Flex>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <Flex vertical gap={16}>
        <div>
          <Typography.Title level={3} style={{ marginBlock: 0 }}>选择企业</Typography.Title>
          <Typography.Text type="secondary">选择后将验证授权并建立企业会话。</Typography.Text>
        </div>
        {error ? <Alert type="error" showIcon title={error} /> : null}
        {state?.selectionTicket && state.tenants.length > 0 ? (
          <Flex vertical gap={10}>
            {state.tenants.map((tenant) => (
              <Card key={tenant.tenantId} size="small" styles={{ body: { padding: 0 } }}>
                <Button
                  type="text"
                  block
                  loading={loadingTenantId === tenant.tenantId}
                  disabled={Boolean(loadingTenantId)}
                  onClick={() => selectTenant(tenant)}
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
        ) : (
          <Alert type="warning" showIcon title="企业选择已失效" description="请重新进行统一身份登录。" />
        )}
        <Button type="link" onClick={() => navigate('/login/unified', { replace: true })}>返回统一登录</Button>
      </Flex>
    </AuthShell>
  );
}
