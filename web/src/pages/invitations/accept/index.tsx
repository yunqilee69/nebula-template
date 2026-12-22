import { Alert, Button, Flex, Typography } from 'antd';
import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AuthShell } from '@/layouts/auth-shell';
import { applyTenantCodeFromUrl } from '@/utils/tenant/tenant-host';

export function AcceptInvitationPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const invitationToken = searchParams.get('token');

  useEffect(() => {
    // Preserve the existing bare-host tenant selection before removing the invitation URL.
    applyTenantCodeFromUrl();
    if (invitationToken?.trim()) {
      navigate('/login', { replace: true, state: { invitationToken } });
    }
  }, [invitationToken, navigate]);

  return (
    <AuthShell>
      <Flex vertical gap={16}>
        <div>
          <Typography.Title level={3} style={{ marginBottom: 4 }}>接受企业邀请</Typography.Title>
          <Typography.Text type="secondary">
            {invitationToken?.trim()
              ? '正在转到统一登录。登录验证成功后，可在个人账号范围内接受邀请。'
              : '邀请链接缺少有效令牌，请返回企业管理员获取新的邀请链接。'}
          </Typography.Text>
        </div>
        {!invitationToken?.trim() ? (
          <Alert type="error" showIcon title="无法接受邀请" description="此页面不会收集或提交旧的企业用户名和密码。" />
        ) : null}
        <Button type="primary" block onClick={() => navigate('/login', { replace: true })}>
          前往登录
        </Button>
      </Flex>
    </AuthShell>
  );
}
