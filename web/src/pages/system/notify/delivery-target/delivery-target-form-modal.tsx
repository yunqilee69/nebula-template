import { Form, Input, Modal, Select } from 'antd';
import type { FormInstance } from 'antd';
import type { DeliveryTargetOptions, DeliveryTargetFormValues } from './delivery-target-page-helpers';
import { EMPTY_DELIVERY_TARGET_FORM, splitEmails, USER_CHANNEL_LABELS, WEBHOOK_CHANNEL_LABELS } from './delivery-target-page-helpers';

const MAILBOX = /^[A-Za-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/u;
const USER_CHANNEL_OPTIONS = Object.entries(USER_CHANNEL_LABELS).map(([value, label]) => ({ value, label }));

interface DeliveryTargetFormModalProps {
  readonly form: FormInstance<DeliveryTargetFormValues>;
  readonly open: boolean;
  readonly edit: boolean;
  readonly options: DeliveryTargetOptions;
  readonly optionsLoading: boolean;
  readonly submitting: boolean;
  readonly onSubmit: () => void;
  readonly onCancel: () => void;
}

export function DeliveryTargetFormModal({ form, open, edit, options, optionsLoading, submitting, onSubmit, onCancel }: DeliveryTargetFormModalProps) {
  return (
    <Modal title={edit ? '编辑投递目标' : '新增投递目标'} open={open} width={720} okText="保存" cancelText="取消"
      confirmLoading={submitting} loading={optionsLoading} destroyOnHidden onOk={onSubmit} onCancel={onCancel}
      okButtonProps={{ disabled: optionsLoading }} cancelButtonProps={{ disabled: optionsLoading || submitting }}>
      <Form<DeliveryTargetFormValues>
        name="notify-delivery-target" form={form} layout="vertical" disabled={optionsLoading || submitting}
        initialValues={EMPTY_DELIVERY_TARGET_FORM}
      >
        <Form.Item name="targetName" label="目标名称" rules={[{
          required: true, whitespace: true, max: 128, transform: (value: string | undefined) => value?.trim(),
          message: '请输入不超过 128 个字符的目标名称',
        }]}>
          <Input placeholder="例如：客户成功团队" />
        </Form.Item>
        <Form.Item name="remark" label="备注" rules={[{ max: 500, message: '备注不能超过 500 个字符' }]}>
          <Input.TextArea rows={2} placeholder="可选" />
        </Form.Item>
        <Form.Item name="recipientSchemeId" label="收件人范围" extra={options.schemeError ? '无法加载收件人方案' : undefined}>
          <Select allowClear showSearch optionFilterProp="label" placeholder="选择收件人方案（配置用户渠道时必选）"
            options={options.schemes.map((scheme) => ({ value: scheme.id, label: scheme.schemeName }))} />
        </Form.Item>
        <Form.Item name="userChannels" label="用户渠道">
          <Select mode="multiple" options={USER_CHANNEL_OPTIONS} placeholder="选择站内信或邮件" />
        </Form.Item>
        <Form.Item name="additionalEmails" label="附加邮箱" extra="支持逗号、分号或换行分隔；邮箱会去重。"
          rules={[{ async validator(_, value: string | undefined) {
            if (splitEmails(value).some((email) => !MAILBOX.test(email))) throw new Error('请输入有效的邮箱地址');
          } }]}>
          <Input.TextArea rows={2} placeholder="ops@example.com, qa@example.com" />
        </Form.Item>
        <Form.Item name="webhookTargetIds" label="群机器人目标" extra={options.webhookError ? '无法加载群机器人目标' : undefined}>
          <Select mode="multiple" showSearch optionFilterProp="label" placeholder="选择一个或多个群机器人目标"
            options={options.webhooks.map((target) => ({
              value: target.id,
              label: `${target.targetName} · ${WEBHOOK_CHANNEL_LABELS[target.channelType] ?? target.channelType}`,
            }))} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
