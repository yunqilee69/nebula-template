import { Alert, Button, Flex, Form, Input } from 'antd';
import { useLayoutEffect, useRef, useState } from 'react';
import { confirmsInvitationJoin } from '@/utils/auth/invitation-result';
import type { AccountInvitationProps } from './account-invitation.types';

export function AccountInvitation({ initialToken, onAccept, onAccepted, onReturn }: AccountInvitationProps) {
  const [status, setStatus] = useState<'ready' | 'submitting' | 'rejected' | 'accepted'>('ready');
  const active = useRef(false);
  const pending = useRef(false);

  useLayoutEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const submitInvitation = async ({ token }: { token: string }) => {
    if (!onAccept || !active.current || pending.current) return;
    pending.current = true;
    setStatus('submitting');
    try {
      const invitation = await onAccept(token.trim());
      if (!active.current) return;
      if (confirmsInvitationJoin(invitation)) {
        try {
          onAccepted();
        } catch {
          // The remote invitation is already accepted; local notification cannot make it retryable.
        }
        setStatus('accepted');
      } else {
        setStatus('rejected');
      }
    } catch {
      if (active.current) setStatus('rejected');
    } finally {
      pending.current = false;
    }
  };

  return (
    <Flex vertical gap={16}>
      {status === 'accepted' ? (
        <Alert
          type="success"
          showIcon
          title="邀请已接受"
          description="已关联企业成员身份。请重新登录以获取企业会话；如有多个可登录的企业，请选择企业后继续。"
        />
      ) : onAccept ? (
        <>
          <Alert
            type="info"
            showIcon
            title="个人账号已验证"
            description="仅已激活的非管理员个人账号可使用；邀请中的每项联系方式都必须与你已验证的个人邮箱或手机号匹配。只有 OAuth 绑定、尚未激活全局凭证，或没有匹配已验证联系方式的账号无法接受此邀请。接受邀请只会关联企业成员身份，不会建立企业会话。"
          />
          {status === 'rejected' ? (
            <Alert
              type="error"
              showIcon
              title="无法接受邀请"
              description="请检查邀请令牌和已验证的联系方式后重试；若仍失败，请返回登录并重新验证。"
            />
          ) : null}
          <Form layout="vertical" autoComplete="off" initialValues={{ token: initialToken }} onFinish={submitInvitation}>
            <Form.Item
              label="邀请令牌"
              name="token"
              rules={[{ required: true, whitespace: true, message: '请输入企业管理员提供的邀请令牌' }]}
            >
              <Input type="password" autoComplete="off" disabled={status === 'submitting'} size="large" />
            </Form.Item>
            <Button type="primary" htmlType="submit" loading={status === 'submitting'} size="large" block>
              接受邀请
            </Button>
          </Form>
        </>
      ) : (
        <Alert type="info" showIcon title="个人账号已验证" description="当前客户端不支持接受企业邀请。" />
      )}
      <Button type={status === 'accepted' ? 'primary' : 'default'} disabled={status === 'submitting'} onClick={onReturn}>
        返回登录
      </Button>
    </Flex>
  );
}
