import { SendOutlined } from '@ant-design/icons';
import { Button, Card, Flex, Form, Input, Select, Spin, Typography } from 'antd';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AuthManagementService } from '@/api/auth-management';
import { Access } from '@/components/access';
import { useDictItems } from '@/components/dict-select';
import { useNotice } from '@/hooks/use-notice';
import { useAuthStore } from '@/stores/auth-store';
import type { NotifyService } from '@/services/notify';
import type {
  ChannelType,
  NotifyChannelTargetResp,
  NotifyMessageSchemaDto,
  NotifySendResultResp,
  NotifyTemplateDetailResp,
  NotifyTemplateResp,
  ReceiverItem,
} from '@/types/notify';
import { ReceiverSelector } from './receiver-selector';
import { SendConfirmationModal } from './send-confirmation-modal';
import { createSendPlan, extractCustomTemplateVariables } from './send-page-helpers';
import type { ValidSendPlan } from './send-page-helpers';
import { SendResultTable } from './send-result-table';
import { isCanonicalPayloadSupported, isSupportedCanonicalSchemaField } from '../template/template-page-helpers';

const NOTIFY_CHANNEL_TYPE = 'NOTIFY_CHANNEL_TYPE';
const WECOM_CHANNEL = 'WECOM_GROUP_WEBHOOK';
const FEISHU_CHANNEL = 'FEISHU_GROUP_WEBHOOK';
const DINGTALK_CHANNEL = 'DINGTALK_GROUP_WEBHOOK';
const EMPTY_CHANNEL_TYPES: readonly ChannelType[] = [];
const EMPTY_CHANNEL_TARGET_IDS: Readonly<Record<string, string>> = {};

type SendFormValues = {
  readonly channelTypes?: readonly ChannelType[];
  readonly templateId?: string;
  readonly templateParams?: Readonly<Record<string, string>>;
  readonly channelTargetIds?: Readonly<Record<string, string>>;
};

type TemplateParamField = {
  readonly name: string;
  readonly label: string;
  readonly required: boolean;
  readonly placeholder?: string;
};

export type NotificationSendService = Pick<
  NotifyService,
  'pageNotifyTemplates' | 'getNotifyTemplate' | 'pageNotifyChannelTargets' | 'listNotifyChannelTargetSchemas' | 'sendNotify'
>;
export type NotificationSendAuthService = Pick<AuthManagementService, 'getOrgTree' | 'listRoles' | 'pageUsers'>;

export type NotificationSendPanelProps = {
  readonly notifyService: NotificationSendService;
  readonly authService: NotificationSendAuthService;
  readonly initialTemplateId?: string;
  readonly showCard?: boolean;
};

function invalidPlanMessage(reason: Exclude<ReturnType<typeof createSendPlan>, ValidSendPlan>['reason']): string {
  switch (reason) {
    case 'CHANNELS_REQUIRED':
      return '请选择至少一个通知渠道';
    case 'RECIPIENTS_REQUIRED':
      return '请选择至少一个有效接收用户';
    case 'EMAIL_RECIPIENTS_REQUIRED':
      return '邮件渠道至少需要一个配置了邮箱的用户';
    case 'WECOM_TARGET_REQUIRED':
      return '企业微信群机器人渠道请选择一个投递目标';
    case 'FEISHU_TARGET_REQUIRED':
      return '飞书群机器人渠道请选择一个投递目标';
    case 'DINGTALK_TARGET_REQUIRED':
      return '钉钉群机器人渠道请选择一个投递目标';
  }
}

function defaultTemplateParams(detail: NotifyTemplateDetailResp): Readonly<Record<string, string>> {
  const params: Record<string, string> = {};
  for (const field of detail.fields ?? []) {
    if (field.fieldCode.trim() && field.defaultValue?.trim()) {
      params[field.fieldCode.trim()] = field.defaultValue.trim();
    }
  }
  return params;
}

function buildTemplateParamFields(
  detail: NotifyTemplateDetailResp | undefined,
  channelTypes: readonly ChannelType[],
): readonly TemplateParamField[] {
  if (!detail) return [];
  const selectedChannels = new Set(channelTypes);
  const fields = new Map<string, TemplateParamField>();
  for (const field of detail.fields ?? []) {
    const name = field.fieldCode.trim();
    if (!name) continue;
    fields.set(name, {
      name,
      label: field.fieldName || name,
      required: field.requiredFlag ?? false,
      ...(field.exampleValue ? { placeholder: field.exampleValue } : {}),
    });
  }
  for (const variant of detail.variants ?? []) {
    if (!selectedChannels.has(variant.channelType)) continue;
    for (const name of extractCustomTemplateVariables(variant.subjectTemplate, `${variant.contentTemplate ?? ''}\n${variant.htmlContentTemplate ?? ''}\n${variant.payloadTemplate ?? ''}`)) {
      if (!fields.has(name)) fields.set(name, { name, label: name, required: true });
    }
  }
  return [...fields.values()];
}

export function NotificationSendPanel({
  notifyService: service,
  authService,
  initialTemplateId,
  showCard = true,
}: NotificationSendPanelProps) {
  const notice = useNotice();
  const [form] = Form.useForm<SendFormValues>();
  const [templates, setTemplates] = useState<readonly NotifyTemplateResp[]>([]);
  const [templateDetail, setTemplateDetail] = useState<NotifyTemplateDetailResp>();
  const [channelTargets, setChannelTargets] = useState<readonly NotifyChannelTargetResp[]>([]);
  /** Schema responses are keyed by the selected target id so a tenant/target switch cannot reuse stale metadata. */
  const [schemasByTargetId, setSchemasByTargetId] = useState<Readonly<Record<string, readonly NotifyMessageSchemaDto[]>>>({});
  const [schemaTenantKey, setSchemaTenantKey] = useState<string>('');
  const [schemaLoading, setSchemaLoading] = useState(false);
  const [schemaErrorTargetIds, setSchemaErrorTargetIds] = useState<readonly string[]>([]);
  const [templateListLoading, setTemplateListLoading] = useState(false);
  const [templateDetailLoading, setTemplateDetailLoading] = useState(false);
  const [targetLoading, setTargetLoading] = useState(false);
  const [receiverItems, setReceiverItems] = useState<readonly ReceiverItem[]>([]);
  const [pendingPlan, setPendingPlan] = useState<ValidSendPlan>();
  const [confirmationOpen, setConfirmationOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [results, setResults] = useState<readonly NotifySendResultResp[]>([]);
  const currentTenantId = useAuthStore((state) => state.user?.tenantId ?? '');

  useEffect(() => {
    setSchemasByTargetId({});
    setSchemaErrorTargetIds([]);
    setSchemaLoading(false);
    setSchemaTenantKey(currentTenantId);
  }, [currentTenantId]);

  const loadTemplateDetail = useCallback(async (templateId: string | undefined) => {
    setTemplateDetail(undefined);
    form.setFieldValue('templateParams', {});
    form.setFieldValue('channelTypes', []);
    form.setFieldValue('channelTargetIds', {});
    if (!templateId) return;
    setTemplateDetailLoading(true);
    try {
      const detail = await service.getNotifyTemplate(templateId);
      setTemplateDetail(detail);
      form.setFieldValue('templateParams', defaultTemplateParams(detail));
      form.setFieldValue('channelTypes', (detail.variants ?? []).filter((variant) => variant.enabled).map((variant) => variant.channelType));
    } catch (error: unknown) {
      if (error instanceof Error) {
        notice.error('通知模板详情加载失败');
        return;
      }
      throw error;
    } finally {
      setTemplateDetailLoading(false);
    }
  }, [form, notice, service]);

  useEffect(() => {
    let active = true;
    setTemplateListLoading(true);
    service.pageNotifyTemplates({ pageNum: 1, pageSize: 100 })
      .then((page) => {
        if (active) setTemplates(page.data);
      })
      .catch((error: unknown) => {
        if (error instanceof Error) {
          notice.error('通知模板加载失败');
          return;
        }
        throw error;
      })
      .finally(() => {
        if (active) setTemplateListLoading(false);
      });
    return () => {
      active = false;
    };
  }, [notice, service]);

  useEffect(() => {
    let active = true;
    setTargetLoading(true);
    setChannelTargets([]);
    form.setFieldValue('channelTargetIds', {});
    const loadAllTargets = async () => {
      const firstPage = await service.pageNotifyChannelTargets({ pageNum: 1, pageSize: 100 });
      const pages = Math.ceil(firstPage.total / 100);
      const remainingPages = await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, index) =>
        service.pageNotifyChannelTargets({ pageNum: index + 2, pageSize: 100 })));
      return [firstPage, ...remainingPages].flatMap((page) => page.data);
    };
    loadAllTargets()
      .then((targets) => {
        if (active) setChannelTargets(targets);
      })
      .catch((error: unknown) => {
        if (error instanceof Error) {
          notice.error('通知渠道目标加载失败');
          return;
        }
        throw error;
      })
      .finally(() => {
        if (active) setTargetLoading(false);
      });
    return () => {
      active = false;
    };
  }, [currentTenantId, form, notice, service]);

  useEffect(() => {
    form.resetFields();
    setReceiverItems([]);
    setPendingPlan(undefined);
    setConfirmationOpen(false);
    setResults([]);
    if (!initialTemplateId) {
      setTemplateDetail(undefined);
      return;
    }
    form.setFieldValue('templateId', initialTemplateId);
    void loadTemplateDetail(initialTemplateId);
  }, [form, initialTemplateId, loadTemplateDetail]);

  const selectedChannelTypes = Form.useWatch('channelTypes', form) ?? EMPTY_CHANNEL_TYPES;
  const selectedChannelTargetIds = Form.useWatch('channelTargetIds', form) ?? EMPTY_CHANNEL_TARGET_IDS;
  const includesUserRecipientChannel = selectedChannelTypes.includes('SITE') || selectedChannelTypes.includes('EMAIL');
  const includesWecomTargetChannel = selectedChannelTypes.includes(WECOM_CHANNEL);
  const includesFeishuTargetChannel = selectedChannelTypes.includes(FEISHU_CHANNEL);
  const includesDingTalkTargetChannel = selectedChannelTypes.includes(DINGTALK_CHANNEL);
  const variables = useMemo(
    () => buildTemplateParamFields(templateDetail, selectedChannelTypes),
    [selectedChannelTypes, templateDetail],
  );

  const selectedTargetIds = useMemo(() => [WECOM_CHANNEL, FEISHU_CHANNEL, DINGTALK_CHANNEL]
    .filter((channelType) => selectedChannelTypes.includes(channelType))
    .map((channelType) => selectedChannelTargetIds[channelType])
    .filter((id): id is string => Boolean(id?.trim())), [selectedChannelTargetIds, selectedChannelTypes]);
  const selectedSchemasByChannel = useMemo(() => Object.fromEntries(
    [WECOM_CHANNEL, FEISHU_CHANNEL, DINGTALK_CHANNEL]
      .filter((channelType) => selectedChannelTypes.includes(channelType))
      .map((channelType) => [channelType, schemaTenantKey === currentTenantId ? schemasByTargetId[selectedChannelTargetIds[channelType] ?? ''] ?? [] : []]),
  ) as Readonly<Record<string, readonly NotifyMessageSchemaDto[]>>, [currentTenantId, schemaTenantKey, schemasByTargetId, selectedChannelTargetIds, selectedChannelTypes]);
  const selectedSchemas = useMemo(() => Object.values(selectedSchemasByChannel).flat(), [selectedSchemasByChannel]);
  const typedTemplateVariants = useMemo(
    () => (templateDetail?.variants ?? []).filter((variant) => selectedChannelTypes.includes(variant.channelType) && Boolean(variant.messageType)),
    [selectedChannelTypes, templateDetail],
  );

  useEffect(() => {
    let active = true;
    if (schemaTenantKey !== currentTenantId) {
      setSchemaLoading(false);
      setSchemaErrorTargetIds([]);
      return undefined;
    }
    if (selectedTargetIds.length === 0) {
      setSchemaLoading(false);
      setSchemaErrorTargetIds([]);
      return undefined;
    }
    const currentSchemas = schemaTenantKey === currentTenantId ? schemasByTargetId : {};
    const missingTargetIds = selectedTargetIds.filter((targetId) => !(targetId in currentSchemas));
    if (missingTargetIds.length === 0) return undefined;
    setSchemaLoading(true);
    Promise.allSettled(missingTargetIds.map(async (targetId) => ({
      targetId,
      schemas: await service.listNotifyChannelTargetSchemas(targetId),
    }))).then((results) => {
      if (!active) return;
      const nextSchemas: Record<string, readonly NotifyMessageSchemaDto[]> = {};
      const failures: string[] = [];
      results.forEach((result, index) => {
        const targetId = missingTargetIds[index];
        if (result.status === 'fulfilled') nextSchemas[targetId] = result.value.schemas;
        else failures.push(targetId);
      });
      if (Object.keys(nextSchemas).length > 0) setSchemasByTargetId((previous) => ({ ...previous, ...nextSchemas }));
      setSchemaErrorTargetIds(failures);
      setSchemaLoading(false);
    });
    return () => {
      active = false;
    };
  }, [currentTenantId, schemaTenantKey, schemasByTargetId, selectedTargetIds, service]);

  const { options: allChannelOptions, loading: dictLoading } = useDictItems(NOTIFY_CHANNEL_TYPE, true);

  const channelOptions = useMemo(() => {
    if (!templateDetail) return allChannelOptions;
    const enabledTypes = new Set(
      (templateDetail.variants ?? []).filter((v) => v.enabled).map((v) => v.channelType),
    );
    return allChannelOptions.filter((opt) => enabledTypes.has(opt.value));
  }, [allChannelOptions, templateDetail]);

  const previewSend = useCallback(async () => {
    const values = await form.validateFields().then(
      (validatedValues) => validatedValues,
      () => undefined,
    );
    if (!values) return;
    if (!templateDetail) {
      notice.error('请等待通知模板详情加载完成');
      return;
    }
    if (typedTemplateVariants.length > 0 && schemaLoading) {
      notice.error('受控消息 schema 尚未加载完成');
      return;
    }
    const failedTypedVariant = typedTemplateVariants.find((variant) => {
      const targetId = values.channelTargetIds?.[variant.channelType];
      return Boolean(targetId && schemaErrorTargetIds.includes(targetId));
    });
    if (failedTypedVariant) {
      notice.error('受控消息 schema 加载失败，已阻止发送');
      return;
    }
    const incompatibleTypedVariant = typedTemplateVariants.find((variant) => {
      if (!variant.messageType) return false;
      const targetId = values.channelTargetIds?.[variant.channelType];
      const targetSchemas = targetId && schemaTenantKey === currentTenantId ? schemasByTargetId[targetId] ?? [] : [];
      const version = variant.schemaVersion ?? 1;
      return !targetSchemas.some((schema) => schema.messageType === variant.messageType && schema.version === version
        && schema.fields.every((field) => isSupportedCanonicalSchemaField(field, schema.attachmentsSupported))
        && isCanonicalPayloadSupported(variant.messageType, variant.payloadTemplate ?? '', schema));
    });
    if (incompatibleTypedVariant) {
      notice.error(`所选目标不支持模板的 ${incompatibleTypedVariant.messageType} v${incompatibleTypedVariant.schemaVersion ?? 1} schema，已阻止发送`);
      return;
    }
    const plan = createSendPlan({
      channelTypes: values.channelTypes ?? [],
      receiverItems,
      templateCode: templateDetail.templateCode,
      templateParams: values.templateParams ?? {},
      channelTargetIds: values.channelTargetIds,
    });
    switch (plan.kind) {
      case 'INVALID':
        notice.error(invalidPlanMessage(plan.reason));
        return;
      case 'VALID':
        setPendingPlan(plan);
        setConfirmationOpen(true);
        return;
    }
  }, [currentTenantId, form, notice, receiverItems, schemaErrorTargetIds, schemaLoading, schemaTenantKey, schemasByTargetId, templateDetail, typedTemplateVariants]);

  const confirmSend = useCallback(async () => {
    if (!pendingPlan || sending) return;
    setSending(true);
    try {
      const sendResults = await service.sendNotify(pendingPlan.request);
      setResults(sendResults);
      setConfirmationOpen(false);
      setPendingPlan(undefined);
      notice.success('通知发送请求已完成');
    } catch (error: unknown) {
      if (error instanceof Error) {
        notice.error('通知发送失败');
        return;
      }
      throw error;
    } finally {
      setSending(false);
    }
  }, [notice, pendingPlan, sending, service]);

  const templateLoading = templateListLoading || templateDetailLoading;
  const formContent = (
    <Form<SendFormValues> form={form} layout="vertical">
      <Form.Item
        name="channelTypes"
        label="通知渠道"
        rules={[{ required: true, type: 'array', min: 1, message: '请选择至少一个通知渠道' }]}
      >
        <Select
          mode="multiple"
          aria-label="通知渠道"
          allowClear={false}
          loading={dictLoading}
          disabled={!templateDetail}
          options={channelOptions}
          placeholder={templateDetail ? '请选择通知渠道' : '请先选择通知模板'}
          showSearch
        />
      </Form.Item>

      {includesWecomTargetChannel ? (
        <Form.Item
          name={['channelTargetIds', WECOM_CHANNEL]}
          label="企业微信群机器人目标"
          rules={[{ required: true, message: '请选择企业微信群机器人目标' }]}
        >
          <Select
            aria-label="企业微信群机器人目标"
            loading={targetLoading}
            options={channelTargets
              .filter((target) => target.channelType === WECOM_CHANNEL)
              .map((target) => ({
                value: target.id,
                label: target.targetName,
              }))}
            placeholder="请选择企业微信群机器人目标"
            showSearch={{ optionFilterProp: 'label' }}
          />
        </Form.Item>
      ) : null}

      {includesFeishuTargetChannel ? (
        <Form.Item
          name={['channelTargetIds', FEISHU_CHANNEL]}
          label="飞书群机器人目标"
          rules={[{ required: true, message: '请选择飞书群机器人目标' }]}
        >
          <Select
            aria-label="飞书群机器人目标"
            loading={targetLoading}
            options={channelTargets
              .filter((target) => target.channelType === FEISHU_CHANNEL)
              .map((target) => ({
                value: target.id,
                label: target.targetName,
              }))}
            placeholder="请选择飞书群机器人目标"
            showSearch={{ optionFilterProp: 'label' }}
          />
        </Form.Item>
      ) : null}

      {includesDingTalkTargetChannel ? (
        <Form.Item
          name={['channelTargetIds', DINGTALK_CHANNEL]}
          label="钉钉群机器人目标"
          rules={[{ required: true, message: '请选择钉钉群机器人目标' }]}
        >
          <Select
            aria-label="钉钉群机器人目标"
            loading={targetLoading}
            options={channelTargets
              .filter((target) => target.channelType === DINGTALK_CHANNEL)
              .map((target) => ({
                value: target.id,
                label: target.targetName,
              }))}
            placeholder="请选择钉钉群机器人目标"
            showSearch={{ optionFilterProp: 'label' }}
          />
        </Form.Item>
      ) : null}

      <Form.Item
        name="templateId"
        label="通知模板"
        rules={[{ required: true, message: '请选择通知模板' }]}
      >
        <Select
          aria-label="通知模板"
          allowClear
          showSearch={{ optionFilterProp: 'label' }}
          loading={templateLoading}
          disabled={templates.length === 0}
          placeholder="选择启用的通知模板"
          options={templates.map((template) => ({
            value: template.id,
            label: `${template.templateName} (${template.templateCode})`,
          }))}
          onChange={(templateId: string | undefined) => void loadTemplateDetail(templateId)}
        />
      </Form.Item>

      {templateDetailLoading && form.getFieldValue('templateId') ? <Spin size="small" /> : null}
      {templateDetail ? (
        <Typography.Paragraph type="secondary">
          已加载模板：{templateDetail.templateName} ({templateDetail.templateCode})
        </Typography.Paragraph>
      ) : null}
      {selectedTargetIds.length > 0 ? (
        <Typography.Paragraph type={schemaErrorTargetIds.length > 0 ? 'danger' : 'secondary'}>
          {schemaLoading
            ? '正在加载所选渠道目标的受控消息 schema…'
            : schemaErrorTargetIds.length > 0
              ? '受控消息 schema 加载失败，typed 消息发送已禁用。'
              : `已加载受控 schema：${selectedSchemas.length} 个（仅展示平台中立能力，不包含 endpoint 或凭据）`}
        </Typography.Paragraph>
      ) : null}
      {typedTemplateVariants.length > 0 && selectedTargetIds.length === 0 ? (
        <Typography.Paragraph type="warning">该模板包含受控消息；请选择渠道目标后才能校验并发送，旧 TEXT 模板不受影响。</Typography.Paragraph>
      ) : null}

      {variables.map((variable) => (
        <Form.Item
          key={variable.name}
          name={['templateParams', variable.name]}
          label={variable.label}
          rules={[{ required: variable.required, message: `请输入模板参数 ${variable.name}` }]}
        >
          <Input aria-label={variable.name} placeholder={variable.placeholder ?? `输入 ${variable.name}`} />
        </Form.Item>
      ))}

      {includesUserRecipientChannel ? (
        <Form.Item label="接收对象" required>
          <ReceiverSelector service={authService} value={receiverItems} onChange={setReceiverItems} />
        </Form.Item>
      ) : null}

      <Access permission="NOTIFY_SEND" fallback={null}>
        <Button type="primary" icon={<SendOutlined />} onClick={() => void previewSend()}>
          预览并发送
        </Button>
      </Access>
    </Form>
  );

  return (
    <Flex vertical gap="large">
      {showCard ? <Card title="发送通知">{formContent}</Card> : formContent}
      <SendResultTable results={results} />
      <SendConfirmationModal
        open={confirmationOpen}
        plan={pendingPlan}
        confirming={sending}
        onConfirm={() => void confirmSend()}
        onCancel={() => {
          setConfirmationOpen(false);
          setPendingPlan(undefined);
        }}
      />
    </Flex>
  );
}
