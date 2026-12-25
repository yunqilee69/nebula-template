import { Descriptions, Modal, Typography } from 'antd';
import type { ValidSendPlan } from './send-page-helpers';

export type SendConfirmationModalProps = {
  readonly open: boolean;
  readonly plan: ValidSendPlan | undefined;
  readonly confirming: boolean;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
};

export function SendConfirmationModal({
  open,
  plan,
  confirming,
  onConfirm,
  onCancel,
}: SendConfirmationModalProps) {
  return (
    <Modal
      title="确认发送"
      aria-label="确认发送"
      open={open}
      okText="确认发送"
      cancelText="取消"
      confirmLoading={confirming}
      onOk={onConfirm}
      onCancel={onCancel}
    >
      {plan ? (
        <div>
          <Typography.Paragraph>
            本次收件方式：{plan.targetLabel}。确认后服务器将解析当前租户授权范围并执行投递。
          </Typography.Paragraph>
          <Descriptions bordered column={1} size="small">
            <Descriptions.Item label="模板">{plan.request.templateCode}</Descriptions.Item>
            <Descriptions.Item label="投递配置">{plan.targetLabel}</Descriptions.Item>
          </Descriptions>
        </div>
      ) : null}
    </Modal>
  );
}
