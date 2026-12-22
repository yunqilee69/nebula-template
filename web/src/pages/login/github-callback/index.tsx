import { Alert, Button, Flex, Spin, Typography } from 'antd';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AccountInvitation } from '@/components/account-invitation';
import { AuthShell } from '@/layouts/auth-shell';
import { useNebulaLoginBadge } from '@/providers/login-badge-provider';
import { useAuthStore } from '@/stores/auth-store';
import type { GitHubCallbackErrorCode, GitHubLoginStatusResp } from '@/types/auth';
import { toCurrentUser } from '@/utils/auth/current-user';
import { clearGitHubLoginAttempt, readGitHubLoginAttempt } from '@/utils/auth/github-poll-token';
import { hasLoginTokenPair, isBusinessLoginResult } from '@/utils/auth/login-result';
import { beginTenantSelection } from '@/utils/auth/tenant-selection';
import { captureAuthTokenSnapshot, clearAuthTokensIfCurrent, saveAuthTokens, type AuthTokenSnapshot } from '@/utils/auth/token-session';
import { createLoginRedirectPath, normalizeAuthReturnPath } from '../auth-return-path';

const callbackErrorMessages: Record<GitHubCallbackErrorCode, string> = {
  missing_callback_parameter: 'GitHub 回调参数缺失，请重新发起登录。',
  invalid_state: 'GitHub 登录状态无效，请重新发起登录。',
  expired_state: 'GitHub 登录已过期，请重新发起登录。',
  replayed_state: 'GitHub 登录结果已被领取，请重新发起登录。',
  provider_error: 'GitHub 授权失败，请稍后重试。',
};

function isCallbackErrorCode(value: string): value is GitHubCallbackErrorCode {
  return Object.prototype.hasOwnProperty.call(callbackErrorMessages, value);
}

function getFragmentSearch(hash: string): string {
  const queryStart = hash.indexOf('?');
  return queryStart >= 0 ? hash.slice(queryStart) : '';
}

function createCallbackSearchParams(location: ReturnType<typeof useLocation>): URLSearchParams {
  const search = location.search || getFragmentSearch(location.hash);
  return new URLSearchParams(search);
}

function getCallbackError(value: string | null): GitHubCallbackErrorCode | null {
  if (!value) return null;
  return isCallbackErrorCode(value) ? value : 'invalid_state';
}

export function GitHubCallbackPage({ provider = 'github' }: { readonly provider?: 'github' | 'oidc' }) {
  const providerName = provider === 'oidc' ? 'OIDC' : 'GitHub';
  const testIdPrefix = provider === 'oidc' ? 'oidc-callback' : 'github-callback';
  const location = useLocation();
  const navigate = useNavigate();
  const loginBadge = useNebulaLoginBadge();
  const { authService, onLoginSuccess } = loginBadge;
  const setUser = useAuthStore((state) => state.setUser);
  const [status, setStatus] = useState<'loading' | 'success' | 'error' | 'account-only'>('loading');
  const [message, setMessage] = useState(`正在完成 ${providerName} 登录`);
  const accountAccessToken = useRef<string | undefined>(undefined);
  const claimedReturnPath = useRef('/');

  const callbackParams = useMemo(() => createCallbackSearchParams(location), [location]);
  const loginId = callbackParams.get('loginId');
  const callbackError = getCallbackError(callbackParams.get('error'));
  const authServiceRef = useRef(authService);
  authServiceRef.current = authService;
  const loginSuccessRef = useRef(onLoginSuccess);
  useLayoutEffect(() => {
    loginSuccessRef.current = onLoginSuccess;
  }, [onLoginSuccess]);

  const recoverLogin = useCallback(async (
    claimedStatus: GitHubLoginStatusResp,
    attempt: ReturnType<typeof readGitHubLoginAttempt>,
    isActive: () => boolean,
    onBusinessTokensSaved: () => void,
    onBusinessTokensRolledBack: () => void,
    getBusinessTokenSnapshot: () => AuthTokenSnapshot | undefined,
    wasInvalidatedByServiceChange: () => boolean,
    handOffBusinessSession: () => void,
  ) => {
    if (!isActive()) return;
    const result = claimedStatus.loginResult;
    const returnPath = normalizeAuthReturnPath(claimedStatus.returnPath);
    if (result?.flowStatus === 'ACCOUNT_ONLY' && hasLoginTokenPair(result)) {
      claimedReturnPath.current = returnPath;
      accountAccessToken.current = authService?.acceptInvitationForPerson ? result.accessToken : undefined;
      setStatus('account-only');
      return;
    }
    if (result?.flowStatus === 'TENANT_SELECTION' && !attempt?.tenantCode) {
      if (!isActive()) return;
      const key = beginTenantSelection(result, returnPath, attempt?.persist ?? true);
      if (key) {
        navigate('/login/tenant-selection', { replace: true, state: { key } });
        return;
      }
    }
    if (!result || !isBusinessLoginResult(result, Boolean(authService?.unifiedCredentials))
      || (attempt?.tenantCode && result.tenantCode && result.tenantCode !== attempt.tenantCode)) {
      if (isActive()) {
        setStatus('error');
        setMessage(result?.flowStatus === 'LOGIN_CLIENT_UPGRADE_REQUIRED' ? '请更新登录客户端后重试。' : '登录结果无效，请重新开始登录。');
      }
      return;
    }

    try {
      if (!isActive()) return;
      if (attempt) saveAuthTokens(claimedStatus, { persist: attempt.persist });
      else saveAuthTokens(claimedStatus);
      onBusinessTokensSaved();
      if (loginSuccessRef.current) {
        const pendingHandoff = loginSuccessRef.current(claimedStatus);
        handOffBusinessSession();
        await pendingHandoff;
        if (!isActive()) return;
        setStatus('success');
        setMessage(`${providerName} 登录已完成`);
        return;
      }
      if (authService) {
        const currentUser = await authService.getCurrentUser();
        if (!isActive()) return;
        setUser(toCurrentUser(currentUser));
      }
      if (!isActive()) return;
      handOffBusinessSession();
      navigate(returnPath, { replace: true });
    } catch {
      if (wasInvalidatedByServiceChange()) {
        const snapshot = getBusinessTokenSnapshot();
        if (snapshot) clearAuthTokensIfCurrent(snapshot);
        onBusinessTokensRolledBack();
      }
      if (isActive()) {
        const snapshot = getBusinessTokenSnapshot();
        if (snapshot) clearAuthTokensIfCurrent(snapshot);
        onBusinessTokensRolledBack();
        useAuthStore.getState().clearUser();
        setStatus('error');
        setMessage('无法初始化登录会话，请重新登录。');
      }
    }
  }, [authService, navigate, providerName, setUser]);

  useLayoutEffect(() => {
    if (callbackError) {
      accountAccessToken.current = undefined;
      if (loginId) clearGitHubLoginAttempt(loginId);
      setStatus('error');
      setMessage(callbackErrorMessages[callbackError].replaceAll('GitHub', providerName));
      return;
    }

    if (!loginId) {
      accountAccessToken.current = undefined;
      setStatus('error');
      setMessage(`${providerName} 登录编号缺失，请重新发起登录。`);
      return;
    }

    if (!authService) {
      accountAccessToken.current = undefined;
      setStatus('error');
      setMessage('当前认证服务不可用，请稍后重试。');
      return;
    }
    const getLoginStatus = provider === 'oidc' ? authService.getOidcLoginStatus : authService.getGitHubLoginStatus;
    if (!getLoginStatus) {
      accountAccessToken.current = undefined;
      setStatus('error');
      setMessage(`当前认证服务不支持 ${providerName} 登录，请稍后重试。`);
      return;
    }

    const attempt = readGitHubLoginAttempt(loginId);
    const pollToken = attempt?.pollToken;
    if (!pollToken && authService.unifiedCredentials) {
      accountAccessToken.current = undefined;
      setStatus('error');
      setMessage(`未找到本次 ${providerName} 登录请求，请在发起登录的标签页重试。`);
      return;
    }

    // Discard the previous invitation before the new service or callback can receive input.
    setStatus('loading');
    setMessage(`正在完成 ${providerName} 登录`);
    let active = true;
    let invalidatedByServiceChange = false;
    let businessTokensSaved = false;
    let businessSessionHandedOff = false;
    let businessTokenSnapshot: AuthTokenSnapshot | undefined;
    const userBeforeBusinessSession = useAuthStore.getState().user;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = Date.now() + 60_000;
    const claim = async () => {
      if (!active) return;
      try {
        const result = await (pollToken
          ? getLoginStatus.call(authService, loginId, pollToken)
          : getLoginStatus.call(authService, loginId));
        if (!active) return;
        switch (result.status) {
          case 'SUCCESS':
            clearGitHubLoginAttempt(loginId);
            await recoverLogin(
              result,
              attempt,
              () => active,
              () => {
                if (!businessTokensSaved) businessTokenSnapshot = captureAuthTokenSnapshot();
                businessTokensSaved = true;
              },
              () => { businessTokensSaved = false; businessTokenSnapshot = undefined; },
              () => businessTokenSnapshot,
              () => invalidatedByServiceChange,
              () => { businessSessionHandedOff = true; },
            );
            return;
          case 'WAITING':
          case 'SCANNED':
          case 'PROCESSING':
            setStatus('loading');
            setMessage(`${providerName} 授权已收到，正在等待登录结果`);
            if (Date.now() < deadline) {
              timer = setTimeout(claim, 1000);
            } else {
              clearGitHubLoginAttempt(loginId);
              setStatus('error');
              setMessage(`等待 ${providerName} 授权超时，请重新发起登录。`);
            }
            return;
          case 'FAILED':
            clearGitHubLoginAttempt(loginId);
            setStatus('error');
            setMessage(`${providerName} 登录失败，请重新发起登录。`);
            return;
          case 'EXPIRED':
            clearGitHubLoginAttempt(loginId);
            setStatus('error');
            setMessage(`${providerName} 登录已过期，请重新发起登录。`);
            return;
          case 'CONSUMED':
            clearGitHubLoginAttempt(loginId);
            setStatus('error');
            setMessage(`${providerName} 登录结果已被领取，请重新发起登录。`);
            return;
        }
      } catch {
        if (!active) return;
        clearGitHubLoginAttempt(loginId);
        setStatus('error');
        setMessage(`${providerName} 登录状态查询失败，请重新发起登录。`);
      }
    };
    // Avoid claiming a one-time result from an effect discarded by Strict Mode.
    void Promise.resolve().then(claim);

    return () => {
      active = false;
      accountAccessToken.current = undefined;
      clearTimeout(timer);
      const authServiceChanged = authServiceRef.current !== authService;
      invalidatedByServiceChange = authServiceChanged;
      if (authServiceChanged) clearGitHubLoginAttempt(loginId);
      if (businessTokensSaved && (authServiceChanged || !businessSessionHandedOff)) {
        if (businessTokenSnapshot) clearAuthTokensIfCurrent(businessTokenSnapshot);
        if (useAuthStore.getState().user === userBeforeBusinessSession) {
          useAuthStore.getState().clearUser();
        }
      }
    };
  }, [authService, callbackError, loginId, provider, providerName, recoverLogin]);

  if (status === 'account-only') {
    return (
      <AuthShell>
        <AccountInvitation
          onAccept={authService?.acceptInvitationForPerson ? async (token) => (
            accountAccessToken.current ? authService.acceptInvitationForPerson?.(accountAccessToken.current, token) : undefined
          ) : undefined}
          onAccepted={() => { accountAccessToken.current = undefined; }}
          onReturn={() => {
            const target = normalizeAuthReturnPath(claimedReturnPath.current);
            navigate(createLoginRedirectPath(loginBadge.loginPath, target), { replace: true });
          }}
        />
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <Flex vertical align="center" gap={16}>
        {status === 'loading' ? (
          <Spin description={message}>
            <div data-testid={`${testIdPrefix}-loading`} />
          </Spin>
        ) : null}
        {status === 'success' ? (
          <Alert type="success" showIcon title={`${providerName} 登录成功`} description={message} data-testid={`${testIdPrefix}-success`} />
        ) : null}
        {status === 'error' ? (
          <Alert type="error" showIcon title={`${providerName} 登录未完成`} description={message} data-testid={`${testIdPrefix}-error`} />
        ) : null}
        <Typography.Text type="secondary">没有收到登录结果时，可以返回登录页重新授权。</Typography.Text>
        <Button type="primary">
          <Link to="/login">返回登录页</Link>
        </Button>
      </Flex>
    </AuthShell>
  );
}
