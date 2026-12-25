import { SendOutlined } from '@ant-design/icons';
import { Alert, Button, Card, Flex, Form, Input, Radio, Select, Typography } from 'antd';
import { useEffect, useRef, useState } from 'react';
import type { AuthManagementService } from '@/api/auth-management';
import { Access } from '@/components/access';
import { useNotice } from '@/hooks/use-notice';
import type { NotifyService } from '@/services/notify';
import { listNotifyDeliveryTargets } from '@/services/notify-delivery-target';
import type { NotifyDeliveryTarget } from '@/services/notify-delivery-target';
import { useAuthStore } from '@/stores/auth-store';
import type { NotifyChannelTargetResp, NotifySendResultResp, NotifyTemplateDetailResp, NotifyTemplateResp, ReceiverItem } from '@/types/notify';
import { isCanonicalPayloadSupported } from '../template/template-page-helpers';
import { ReceiverSelector } from './receiver-selector';
import { SendConfirmationModal } from './send-confirmation-modal';
import { createSendPlan, extractCustomTemplateVariables } from './send-page-helpers';
import type { SendTargetMode, ValidSendPlan } from './send-page-helpers';
import { SendResultTable } from './send-result-table';

const WEBHOOK_CHANNELS = new Set(['WECOM_GROUP_WEBHOOK', 'FEISHU_GROUP_WEBHOOK', 'DINGTALK_GROUP_WEBHOOK']);
const USER_CHANNEL_OPTIONS = [{ label: '站内信', value: 'SITE' }, { label: '邮件', value: 'EMAIL' }] as const;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type SendFormValues = {
  readonly templateId?: string;
  readonly templateParams?: Readonly<Record<string, string>>;
  readonly targetMode?: SendTargetMode;
  readonly deliveryTargetId?: string;
  readonly userChannels?: readonly ('SITE' | 'EMAIL')[];
  readonly additionalEmails?: readonly string[];
  readonly webhookTargetIds?: readonly string[];
};

type TemplateParamField = { name: string; label: string; required: boolean; placeholder?: string };

export type NotificationSendService = Pick<NotifyService,
  'pageNotifyTemplates' | 'getNotifyTemplate' | 'pageNotifyChannelTargets' | 'listNotifyChannelTargetSchemas' | 'sendNotify'>;
export type NotificationSendAuthService = Pick<AuthManagementService, 'getOrgTree' | 'listRoles' | 'pageUsers'>;

export type NotificationSendPanelProps = {
  readonly notifyService: NotificationSendService;
  readonly authService: NotificationSendAuthService;
  readonly loadDeliveryTargets?: typeof listNotifyDeliveryTargets;
  readonly initialTemplateId?: string;
  readonly showCard?: boolean;
};

function templateParamFields(detail: NotifyTemplateDetailResp): readonly TemplateParamField[] {
  const fields = new Map<string, TemplateParamField>();
  for (const field of detail.fields ?? []) {
    const name = field.fieldCode.trim();
    if (name) fields.set(name, { name, label: field.fieldName || name, required: field.requiredFlag ?? false, placeholder: field.exampleValue });
  }
  for (const variant of detail.variants ?? []) {
    if (!variant.enabled) continue;
    for (const name of extractCustomTemplateVariables(variant.subjectTemplate,
      `${variant.contentTemplate ?? ''}\n${variant.htmlContentTemplate ?? ''}\n${variant.payloadTemplate ?? ''}`)) {
      if (!fields.has(name)) fields.set(name, { name, label: name, required: true });
    }
  }
  return [...fields.values()];
}

export function NotificationSendPanel({ notifyService: service, authService, loadDeliveryTargets = listNotifyDeliveryTargets,
  initialTemplateId, showCard = true }: NotificationSendPanelProps) {
  const notice = useNotice();
  const tenantId = useAuthStore((state) => state.user?.tenantId);
  const [form] = Form.useForm<SendFormValues>();
  const templateId = Form.useWatch('templateId', form) ?? initialTemplateId;
  const mode = Form.useWatch('targetMode', form) ?? 'inline';
  const [templates, setTemplates] = useState<readonly NotifyTemplateResp[]>([]);
  const [detail, setDetail] = useState<NotifyTemplateDetailResp>();
  const [detailLoading, setDetailLoading] = useState(false);
  const [templateLoading, setTemplateLoading] = useState(false);
  const [targets, setTargets] = useState<readonly NotifyDeliveryTarget[]>([]);
  const [targetLoading, setTargetLoading] = useState(false);
  const [webhooks, setWebhooks] = useState<readonly NotifyChannelTargetResp[]>([]);
  const [webhookLoading, setWebhookLoading] = useState(false);
  const [recipientItems, setRecipientItems] = useState<readonly ReceiverItem[]>([]);
  const [pending, setPending] = useState<ValidSendPlan>();
  const [previewing, setPreviewing] = useState(false);
  const previewVersion = useRef(0);
  const [sending, setSending] = useState(false);
  const [results, setResults] = useState<readonly NotifySendResultResp[]>([]);

  useEffect(() => {
    let active = true;
    setTemplateLoading(true);
    setTemplates([]);
    void service.pageNotifyTemplates({ pageNum: 1, pageSize: 100 }).then((page) => {
      if (active) setTemplates(page.data);
    }).catch(() => { if (active) notice.error('通知模板加载失败'); }).finally(() => {
      if (active) setTemplateLoading(false);
    });
    return () => { active = false; };
  }, [notice, service, tenantId]);

  useEffect(() => {
    let active = true;
    setDetail(undefined);
    setDetailLoading(Boolean(templateId));
    form.setFieldValue('templateParams', {});
    form.setFieldValue('deliveryTargetId', undefined);
    if (!templateId) return;
    void service.getNotifyTemplate(templateId).then((next) => {
      if (!active) return;
      setDetail(next);
      form.setFieldValue('targetMode', next.deliveryTargetId ? 'default' : 'inline');
      form.setFieldValue('userChannels', next.variants?.filter((variant) => variant.enabled
        && (variant.channelType === 'SITE' || variant.channelType === 'EMAIL')).map((variant) => variant.channelType) ?? []);
      form.setFieldValue('templateParams', Object.fromEntries((next.fields ?? [])
        .filter((field) => field.defaultValue?.trim()).map((field) => [field.fieldCode.trim(), field.defaultValue?.trim()])));
    }).catch(() => { if (active) notice.error('通知模板详情加载失败'); }).finally(() => {
      if (active) setDetailLoading(false);
    });
    return () => { active = false; };
  }, [form, notice, service, templateId, tenantId]);

  useEffect(() => {
    if (mode !== 'saved') return;
    let active = true;
    setTargetLoading(true);
    setTargets([]);
    void loadDeliveryTargets().then((data) => {
      if (active) setTargets(data);
    }).catch(() => { if (active) notice.error('投递目标加载失败'); }).finally(() => {
      if (active) setTargetLoading(false);
    });
    return () => { active = false; };
  }, [loadDeliveryTargets, mode, notice, tenantId]);

  useEffect(() => {
    if (mode !== 'inline' || !templateId) return;
    let active = true;
    setWebhookLoading(true);
    setWebhooks([]);
    const load = async () => {
      const first = await service.pageNotifyChannelTargets({ pageNum: 1, pageSize: 100 });
      const rest = await Promise.all(Array.from({ length: Math.max(0, Math.ceil(first.total / 100) - 1) }, (_, index) =>
        service.pageNotifyChannelTargets({ pageNum: index + 2, pageSize: 100 })));
      return [first, ...rest].flatMap((page) => page.data).filter((target) => WEBHOOK_CHANNELS.has(target.channelType));
    };
    void load().then((data) => { if (active) setWebhooks(data); })
      .catch(() => { if (active) notice.error('群机器人目标加载失败'); })
      .finally(() => { if (active) setWebhookLoading(false); });
    return () => { active = false; };
  }, [mode, notice, service, templateId, tenantId]);

  useEffect(() => {
    previewVersion.current += 1;
    setPending(undefined);
    setPreviewing(false);
  }, [tenantId, templateId, mode]);

  const previewSend = async () => {
    const values = await form.validateFields().catch(() => undefined);
    if (!values || !detail || detail.id !== templateId) return;
    const selectedTarget = targets.find((target) => target.id === values.deliveryTargetId);
    const plan = createSendPlan({
      ...values,
      mode,
      defaultTargetId: detail.deliveryTargetId,
      targetLabel: mode === 'default' ? '模板默认目标' : mode === 'saved' ? selectedTarget?.name ?? '已保存目标' : '即时配置',
      templateCode: detail.templateCode,
      templateParams: values.templateParams ?? {},
      recipientRules: recipientItems.map((item) => ({ ruleType: item.sourceType, ruleId: item.sourceId })),
    });
    if (plan.kind === 'INVALID') { notice.error(plan.message); return; }

    // Saved/default routing is resolved and validated by the server. For inline webhooks, keep the schema preflight.
    const selectedWebhooks = mode === 'inline' ? webhooks.filter((target) => values.webhookTargetIds?.includes(target.id)) : [];
    const typedWebhooks = selectedWebhooks.flatMap((target) => {
      const variant = detail.variants?.find((item) => item.enabled && item.channelType === target.channelType && item.messageType);
      return variant ? [{ target, variant }] : [];
    });
    if (!typedWebhooks.length) { setPending(plan); return; }
    const version = ++previewVersion.current;
    setPreviewing(true);
    try {
      const valid = await Promise.all(typedWebhooks.map(async ({ target, variant }) => {
        const schemas = await service.listNotifyChannelTargetSchemas(target.id);
        return schemas.some((schema) => schema.messageType === variant.messageType && schema.version === (variant.schemaVersion ?? 1)
          && isCanonicalPayloadSupported(variant.messageType, variant.payloadTemplate ?? '', schema));
      }));
      if (version !== previewVersion.current) return;
      if (valid.every(Boolean)) setPending(plan);
      else notice.error('所选群机器人不支持模板的受控消息类型');
    } catch {
      if (version === previewVersion.current) notice.error('受控消息 schema 加载失败，已阻止发送');
    } finally {
      if (version === previewVersion.current) setPreviewing(false);
    }
  };

  const confirmSend = async () => {
    if (!pending || sending) return;
    setSending(true);
    try {
      setResults(await service.sendNotify(pending.request));
      setPending(undefined);
      notice.success('通知发送请求已完成');
    } catch {
      notice.error('通知发送失败');
    } finally {
      setSending(false);
    }
  };

  const formContent = (
    <Form<SendFormValues> form={form} layout="vertical" initialValues={{ templateId: initialTemplateId, targetMode: 'inline' }}
      disabled={sending || previewing}>
      <Form.Item name="templateId" label="通知模板" rules={[{ required: true, message: '请选择通知模板' }]}>
        <Select aria-label="通知模板" allowClear showSearch={{ optionFilterProp: 'label' }} loading={templateLoading || detailLoading}
          placeholder="请选择通知模板" options={templates.map((template) => ({ value: template.id, label: `${template.templateName} (${template.templateCode})` }))} />
      </Form.Item>
      {detail && detail.id === templateId ? (
        <>
          <Form.Item name="targetMode" label="收件方式">
            <Radio.Group options={[
              { value: 'default', label: '模板默认目标', disabled: !detail.deliveryTargetId },
              { value: 'saved', label: '已保存目标' },
              { value: 'inline', label: '即时配置' },
            ]} />
          </Form.Item>
          {mode === 'default' ? <Alert className="mb-4" showIcon type="info" message="按模板的默认目标投递。" /> : null}
          {mode === 'saved' ? (
            <Form.Item name="deliveryTargetId" label="投递目标" extra="所选目标将覆盖模板的默认目标。"
              rules={[{ required: true, message: '请选择已保存的投递目标' }]}>
              <Select aria-label="投递目标" loading={targetLoading} showSearch={{ optionFilterProp: 'label' }}
                placeholder="请选择已保存的投递目标" options={targets.map((target) => ({ value: target.id, label: target.name }))} />
            </Form.Item>
          ) : null}
          {mode === 'inline' ? (
            <>
              <Form.Item label="接收对象">
                <ReceiverSelector service={authService} value={recipientItems} onChange={setRecipientItems} />
              </Form.Item>
              <Form.Item name="userChannels" label="用户渠道" extra="仅用于上方的接收对象。">
                <Select mode="multiple" aria-label="用户渠道" placeholder="选择站内信或邮件"
                  options={USER_CHANNEL_OPTIONS.filter((option) => detail.variants?.some((variant) => variant.enabled && variant.channelType === option.value))} />
              </Form.Item>
              {detail.variants?.some((variant) => variant.enabled && variant.channelType === 'EMAIL') ? (
                <Form.Item name="additionalEmails" label="额外邮箱" rules={[{ validator: async (_, emails?: readonly string[]) => {
                  if (emails?.some((email) => !EMAIL_PATTERN.test(email))) throw new Error('请输入有效的邮箱地址');
                } }]}>
                  <Select mode="tags" aria-label="额外邮箱" tokenSeparators={[',', ';', '\n']} placeholder="输入邮箱后按回车" />
                </Form.Item>
              ) : null}
              <Form.Item name="webhookTargetIds" label="群机器人目标">
                <Select mode="multiple" aria-label="群机器人目标" loading={webhookLoading} showSearch={{ optionFilterProp: 'label' }}
                  placeholder="选择要投递的群机器人" options={webhooks.filter((target) => detail.variants?.some((variant) => variant.enabled
                    && variant.channelType === target.channelType)).map((target) => ({ value: target.id, label: target.targetName }))} />
              </Form.Item>
            </>
          ) : null}
          {templateParamFields(detail).map((field) => (
            <Form.Item key={field.name} name={['templateParams', field.name]} label={field.label}
              rules={[{ required: field.required, message: `请输入模板参数 ${field.name}` }]}>
              <Input aria-label={field.name} placeholder={field.placeholder ?? `输入 ${field.name}`} />
            </Form.Item>
          ))}
        </>
      ) : <Typography.Paragraph type="secondary">先选择模板，再配置本次投递。</Typography.Paragraph>}
      <Access permission="NOTIFY_SEND" fallback={null}>
        <Button type="primary" icon={<SendOutlined />} loading={previewing} onClick={() => void previewSend()}>预览并发送</Button>
      </Access>
    </Form>
  );

  return (
    <Flex vertical gap="large">
      {showCard ? <Card title="发送通知">{formContent}</Card> : formContent}
      <SendResultTable results={results} />
      <SendConfirmationModal open={Boolean(pending)} plan={pending} confirming={sending}
        onConfirm={() => void confirmSend()} onCancel={() => setPending(undefined)} />
    </Flex>
  );
}
