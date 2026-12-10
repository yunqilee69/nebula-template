import { Alert, Form, Input, Modal, Tag } from 'antd';
import { useEffect } from 'react';
import { useNebulaI18n } from '@/hooks/use-nebula-i18n';
import type { I18nMessage } from '@/types/i18n';
import { getMessageModuleLabel, resolveCommonImpact } from './i18n-page-helpers';

export interface I18nMessageFormValues {
  content: string;
  remark?: string;
}

export interface I18nMessageFormModalProps {
  open: boolean;
  message?: I18nMessage;
  /** 基线原文：前端来自本地词表，后端来自 `/api/i18n/baseline-keys`。 */
  baseline: string;
  submitting: boolean;
  onSave: (values: I18nMessageFormValues) => void | Promise<void>;
  onCancel: () => void;
}

/**
 * 编辑单条覆写：key / 语言 / 模块只读，覆写文案与备注可编辑，基线原文并排展示。
 *
 * <p>`common.*` 是跨模块共享词条，保存前必须让管理员看到影响面提示，避免「只改一个按钮」
 * 的预期与实际全站生效不一致。</p>
 */
export function I18nMessageFormModal({
  open,
  message,
  baseline,
  submitting,
  onSave,
  onCancel,
}: I18nMessageFormModalProps) {
  const { t } = useNebulaI18n();
  const [form] = Form.useForm<I18nMessageFormValues>();
  const commonImpact = message ? resolveCommonImpact(message) : null;

  useEffect(() => {
    if (!open || !message) return;
    form.setFieldsValue({
      content: message.content,
      remark: message.remark,
    });
  }, [form, message, open]);

  const handleOk = async () => {
    const values = await form.validateFields();
    await onSave({
      content: values.content.trim(),
      remark: values.remark?.trim() || undefined,
    });
  };

  return (
    <Modal
      title={t('system.config.i18n.modal.editTitle')}
      open={open}
      width={720}
      okText={t('system.config.i18n.actions.save')}
      cancelText={t('system.config.i18n.actions.cancel')}
      confirmLoading={submitting}
      onOk={() => void handleOk()}
      onCancel={onCancel}
      destroyOnHidden
    >
      <Form form={form} layout="vertical">
        {commonImpact && (
          <Form.Item>
            <Alert
              type="warning"
              showIcon
              title={t('system.config.i18n.commonImpact.warning')}
              description={t('system.config.i18n.commonImpact.affectedModules', {
                modules: commonImpact.join('、'),
              })}
            />
          </Form.Item>
        )}
        <Form.Item label={t('system.config.i18n.fields.messageKey')}>
          <Input value={message?.messageKey} disabled />
        </Form.Item>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Form.Item label={t('system.config.i18n.fields.locale')}>
            <Tag color="blue">{message?.locale ?? '-'}</Tag>
          </Form.Item>
          <Form.Item label={t('system.config.i18n.fields.module')}>
            <Tag>{message ? getMessageModuleLabel(message) : '-'}</Tag>
          </Form.Item>
        </div>
        <Form.Item label={t('system.config.i18n.fields.baseline')}>
          <Input.TextArea value={baseline} disabled autoSize={{ minRows: 2, maxRows: 4 }} />
        </Form.Item>
        <Form.Item
          name="content"
          label={t('system.config.i18n.fields.content')}
          rules={[
            { required: true, message: t('system.config.i18n.validation.contentRequired') },
            { max: 5000, message: t('system.config.i18n.validation.contentLength') },
          ]}
        >
          <Input.TextArea
            placeholder={t('system.config.i18n.placeholders.content')}
            autoSize={{ minRows: 3, maxRows: 6 }}
          />
        </Form.Item>
        <Form.Item
          name="remark"
          label={t('system.config.i18n.fields.remark')}
          rules={[{ max: 500, message: t('system.config.i18n.validation.remarkLength') }]}
        >
          <Input.TextArea
            placeholder={t('system.config.i18n.placeholders.remark')}
            autoSize={{ minRows: 2, maxRows: 4 }}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}