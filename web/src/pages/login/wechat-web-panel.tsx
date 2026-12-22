import { Alert, Button, Flex, Spin, Typography } from 'antd';
import { useEffect, useRef, useState } from 'react';
import type { AuthService } from '@/api/auth';
import type { WechatWebPrepareResp, WechatWebStatusResp } from '@/types/auth';
import { getOAuthPrepareData, type OAuthRedirectScope } from './oauth-redirect';
import { WECHAT_WEB_POLL_INTERVAL_MS, WECHAT_WEB_TOTAL_WAIT_MS, nextWechatWebPollDecision } from './wechat-web-polling';

interface WechatWebPanelProps {
  readonly authService: AuthService;
  readonly onSuccess: (result: WechatWebStatusResp) => void | Promise<void>;
  readonly tenantCode?: string;
  readonly returnPath?: string;
  readonly scope?: OAuthRedirectScope;
}

type PanelStatus = 'preparing' | 'scanning' | 'success' | 'error';

/**
 * 微信扫码登录面板。
 *
 * prepare 返回的 qrconnect 授权页整页即二维码，直接嵌入 iframe（与微信 WxLogin
 * JS SDK 的内嵌形态等价），主页面按 loginId 轮询 /web/status 等待登录结果。
 */
export function WechatWebPanel({ authService, onSuccess, tenantCode, returnPath, scope }: WechatWebPanelProps) {
  const [panelStatus, setPanelStatus] = useState<PanelStatus>('preparing');
  const [attempt, setAttempt] = useState<WechatWebPrepareResp | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const onSuccessRef = useRef(onSuccess);
  useEffect(() => { onSuccessRef.current = onSuccess; }, [onSuccess]);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setPanelStatus('preparing');
    setAttempt(null);
    setErrorText(null);

    authService
      .prepareWechatWebRedirect(getOAuthPrepareData(authService, tenantCode, returnPath, scope))
      .then((result) => {
        if (cancelled) return;
        if (authService.unifiedCredentials && (!result.pollToken || !result.loginId)) {
          throw new Error('Missing WeChat polling credentials');
        }
        setAttempt(result);
        setPanelStatus('scanning');
        const startedAt = Date.now();
        const poll = async () => {
          try {
            const status = await (result.pollToken
              ? authService.getWechatWebLoginStatus(result.loginId, result.pollToken)
              : authService.getWechatWebLoginStatus(result.loginId));
            if (cancelled) return;
            const decision = nextWechatWebPollDecision(status.status, Date.now() - startedAt);
            if (decision === 'continue') {
              timer = setTimeout(poll, WECHAT_WEB_POLL_INTERVAL_MS);
              return;
            }
            if (decision === 'stop-success' && status.loginResult) {
              try {
                await onSuccessRef.current(status);
                if (!cancelled) setPanelStatus('success');
              } catch {
                if (!cancelled) {
                  setErrorText('无法完成微信登录，请重新扫码。');
                  setPanelStatus('error');
                }
              }
              return;
            }
            setPanelStatus('error');
            setErrorText(decision === 'stop-failed' || decision === 'stop-success'
              ? '微信授权失败，请重新扫码。' : '微信登录已过期，请重新扫码。');
          } catch {
            if (cancelled) return;
            if (Date.now() - startedAt >= WECHAT_WEB_TOTAL_WAIT_MS) {
              setPanelStatus('error');
              setErrorText('微信登录状态查询失败，请重新扫码。');
            } else {
              timer = setTimeout(poll, WECHAT_WEB_POLL_INTERVAL_MS);
            }
          }
        };
        timer = setTimeout(poll, WECHAT_WEB_POLL_INTERVAL_MS);
      })
      .catch(() => {
        if (cancelled) return;
        setPanelStatus('error');
        setErrorText('微信登录发起失败，请稍后重试。');
      });

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [authService, reloadKey, returnPath, scope, tenantCode]);

  const handleRetry = () => {
    setReloadKey((prev) => prev + 1);
  };

  return (
    <Flex vertical align="center" gap={12} data-testid="wechat-web-panel">
      {panelStatus === 'preparing' ? <Spin data-testid="wechat-web-preparing" /> : null}
      {panelStatus === 'error' ? (
        <>
          <Typography.Text type="danger" data-testid="wechat-web-error">{errorText}</Typography.Text>
          <Button type="primary" onClick={handleRetry} data-testid="wechat-web-retry">
            重新扫码
          </Button>
        </>
      ) : null}
      {panelStatus === 'scanning' && attempt?.authorizeUrl ? (
        <>
          <Alert type="info" showIcon title="请使用微信扫描二维码完成登录" data-testid="wechat-web-scanning" />
          <iframe
            title="微信扫码登录"
            src={attempt.authorizeUrl}
            data-testid="wechat-web-iframe"
            style={{ width: 300, height: 400, border: 'none', borderRadius: 8 }}
          />
        </>
      ) : null}
      {panelStatus === 'success' ? <Alert type="success" showIcon title="微信登录成功" data-testid="wechat-web-success" /> : null}
    </Flex>
  );
}
