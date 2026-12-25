import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Card, Form, Input, Modal, Select, Switch, Tabs, Typography } from 'antd';
import type { FormInstance } from 'antd';
import { DictLabel } from '@/components/dict-select';
import type { NotifyCategoryOption } from '../notify-category-options';
import type { NotifyMessageSchemaDto, NotifySchemaFieldDto } from '@/types/notify';
import type { NotifyDeliveryTarget } from '@/services/notify-delivery-target';
import type { NotifyTemplateFormState, NotifyTemplateFormValues } from './template-page-helpers';
import { ALL_CHANNEL_TYPES, CANONICAL_ATTACHMENT_FIELD, NOTIFY_CHANNEL_TYPE, canonicalPayloadFromFields, createDefaultVariants, isCanonicalAttachmentFileId, isSupportedCanonicalSchemaField, isValidTemplateFieldCode } from './template-page-helpers';
import { BuiltinVariableHelp, TemplateUsageGuide, WeComWebhookHelp, FeishuWebhookHelp, DingTalkWebhookHelp } from './template-variable-panel';

interface TemplateFormModalProps {
  readonly form: FormInstance<NotifyTemplateFormValues>;
  readonly formState: NotifyTemplateFormState;
  readonly open: boolean;
  readonly submitting: boolean;
  readonly detailLoading: boolean;
  readonly categoryOptions: readonly NotifyCategoryOption[];
  readonly deliveryTargets?: readonly NotifyDeliveryTarget[];
  /** Schemas are server-owned and may be scoped to a selected tenant target. */
  readonly schemasByChannel?: Readonly<Record<string, readonly NotifyMessageSchemaDto[]>>;
  readonly schemaLoading?: boolean;
  readonly schemaErrors?: readonly string[];
  readonly onSubmit: () => void;
  readonly onCancel: () => void;
}

function sectionTitle(title: string) {
  return (
    <div className="flex items-center gap-2">
      <span>{title}</span>
      <BuiltinVariableHelp />
    </div>
  );
}

function isWebhookChannel(channelType: string): boolean {
  return channelType === 'WECOM_GROUP_WEBHOOK'
    || channelType === 'FEISHU_GROUP_WEBHOOK'
    || channelType === 'DINGTALK_GROUP_WEBHOOK';
}

function contentPlaceholder(channelType: string): string {
  switch (channelType) {
    case 'WECOM_GROUP_WEBHOOK':
    case 'DINGTALK_GROUP_WEBHOOK':
      return '传统文本模板仍可用；结构化消息请在下方选择受控消息类型。';
    case 'FEISHU_GROUP_WEBHOOK':
      return '传统文本模板仍可用；结构化消息请在下方选择受控消息类型。';
    default:
      return '例如：您好 [(${userName})]，订单 [(${orderNo})] 已于 [(${notify.currentDateTime})] 通过。';
  }
}

export function schemaComponent(field: NotifySchemaFieldDto) {
  if (field.name === CANONICAL_ATTACHMENT_FIELD
    && ['attachment-list', 'file-picker', 'file-list', 'file-id-list'].includes(field.component)
    && ['string', 'string[]', 'strings', 'array', 'list', 'fileIds', 'file-ids', 'attachmentFileIds', 'attachments'].includes(field.valueType)) {
    return (
      <Select
        mode="tags"
        aria-label="附件文件 ID"
        tokenSeparators={['\n']}
        options={[]}
        placeholder="输入已授权的文件 ID 后回车（不接受 URL）"
        maxCount={field.maxLength > 0 ? field.maxLength : undefined}
        onInputKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          const input = event.currentTarget.value;
          if (input && !isCanonicalAttachmentFileId(input)) event.preventDefault();
        }}
      />
    );
  }
  if (field.component === 'textarea' && field.valueType === 'string') {
    return <Input.TextArea rows={4} maxLength={field.maxLength > 0 ? field.maxLength : undefined} />;
  }
  if (field.component === 'mention-list' && field.valueType === 'segments' && field.segmentType === 'MENTION') {
    return <Select mode="tags" tokenSeparators={[',']} options={[]} />;
  }
  if (field.component === 'rich-block-list' && field.valueType === 'blocks' && field.blockType === 'TEXT') {
    return <Input.TextArea rows={6} maxLength={field.maxLength > 0 ? field.maxLength : undefined} placeholder="每行一个文本块；不支持未声明的 block 类型" />;
  }
  return null;
}

export function TemplateFormModal({
  form,
  formState,
  open,
  submitting,
  detailLoading,
  categoryOptions,
  deliveryTargets = [],
  schemasByChannel = {},
  schemaLoading = false,
  schemaErrors = [],
  onSubmit,
  onCancel,
}: TemplateFormModalProps) {
  const disabled = submitting || detailLoading;

  return (
    <Modal
      title={formState.mode === 'create' ? '新增通知模板' : '编辑通知模板'}
      open={open}
      width={900}
      confirmLoading={submitting}
      okText="保存"
      cancelText="取消"
      forceRender
      destroyOnHidden
      onOk={onSubmit}
      onCancel={onCancel}
    >
      <Form form={form} layout="vertical" disabled={disabled} initialValues={{ fields: [], variants: createDefaultVariants() }}>
        <div className="mb-4">
          <TemplateUsageGuide />
        </div>
        <div className="grid grid-cols-1 gap-x-4 md:grid-cols-2">
          <Form.Item
            name="templateCode"
            label="模板编码"
            rules={[{ required: true, whitespace: true, message: '模板编码不能为空' }]}
          >
            <Input disabled={formState.mode === 'update'} placeholder="请输入模板编码" />
          </Form.Item>
          <Form.Item
            name="templateName"
            label="模板名称"
            rules={[{ required: true, whitespace: true, message: '模板名称不能为空' }]}
          >
            <Input placeholder="请输入模板名称" />
          </Form.Item>
          <Form.Item
            name="categoryCode"
            label="通知类别"
            extra="决定用户能否在消息设置里按类别关闭这类通知；不选则归入「其他通知」"
          >
            <Select allowClear placeholder="请选择通知类别" options={[...categoryOptions]} />
          </Form.Item>
          <Form.Item name="deliveryTargetId" label="默认投递目标" extra="发送时可选择此目标；留空则由发送面板提供接收对象。">
            <Select allowClear showSearch={{ optionFilterProp: 'label' }} placeholder="不设置默认目标" options={deliveryTargets.map((target) => ({ value: target.id, label: target.name }))} />
          </Form.Item>
        </div>

        <Form.List name="fields">
          {(fieldItems, { add, remove }) => (
            <Card
              size="small"
              title={sectionTitle('参数定义')}
              extra={<Button type="link" icon={<PlusOutlined />} onClick={() => add({ requiredFlag: false })}>新增字段</Button>}
              className="mb-4"
            >
              {fieldItems.length === 0 ? (
                <Typography.Text type="secondary">
                  暂无参数定义。模板中使用的自定义变量需要先在这里声明字段编码，否则发送时无法传入。
                </Typography.Text>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[920px] border-separate border-spacing-0 text-sm">
                    <thead>
                      <tr className="text-left text-[var(--nebula-color-text-secondary)]">
                        <th className="border-b border-solid border-[var(--nebula-color-border)] px-2 py-2 font-medium">字段编码</th>
                        <th className="border-b border-solid border-[var(--nebula-color-border)] px-2 py-2 font-medium">字段名称</th>
                        <th className="border-b border-solid border-[var(--nebula-color-border)] px-2 py-2 font-medium">默认值</th>
                        <th className="border-b border-solid border-[var(--nebula-color-border)] px-2 py-2 font-medium">示例值</th>
                        <th className="border-b border-solid border-[var(--nebula-color-border)] px-2 py-2 font-medium">必填</th>
                        <th className="border-b border-solid border-[var(--nebula-color-border)] px-2 py-2 font-medium">备注</th>
                        <th className="border-b border-solid border-[var(--nebula-color-border)] px-2 py-2 font-medium">操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fieldItems.map((fieldItem) => (
                        <tr key={fieldItem.key}>
                          <td className="border-b border-solid border-[var(--nebula-color-border)] px-2 py-2 align-top">
                            <Form.Item name={[fieldItem.name, 'id']} hidden><Input /></Form.Item>
                            <Form.Item
                              name={[fieldItem.name, 'fieldCode']}
                              rules={[
                                { required: true, whitespace: true, message: '字段编码不能为空' },
                                {
                                  validator: async (_rule, value: string | undefined) => {
                                    if (value && !isValidTemplateFieldCode(value)) {
                                      throw new Error('字段编码只能包含字母、数字、下划线，且不能以数字开头或使用 notify');
                                    }
                                  },
                                },
                              ]}
                              className="mb-0"
                            >
                              <Input aria-label="字段编码" placeholder="如 orderNo" />
                            </Form.Item>
                           </td>
                           <td className="border-b border-solid border-[var(--nebula-color-border)] px-2 py-2 align-top">
                            <Form.Item
                              name={[fieldItem.name, 'fieldName']}
                              rules={[{ required: true, whitespace: true, message: '字段名称不能为空' }]}
                              className="mb-0"
                            >
                              <Input aria-label="字段名称" placeholder="如 订单号" />
                            </Form.Item>
                          </td>
                          <td className="border-b border-solid border-[var(--nebula-color-border)] px-2 py-2 align-top">
                            <Form.Item name={[fieldItem.name, 'defaultValue']} className="mb-0">
                              <Input aria-label="默认值" placeholder="可选默认值" />
                            </Form.Item>
                          </td>                          <td className="border-b border-solid border-[var(--nebula-color-border)] px-2 py-2 align-top">
                            <Form.Item name={[fieldItem.name, 'exampleValue']} className="mb-0">
                              <Input aria-label="示例值" placeholder="可选示例值" />
                            </Form.Item>
                          </td>
                          <td className="border-b border-solid border-[var(--nebula-color-border)] px-2 py-2 align-top">
                            <Form.Item name={[fieldItem.name, 'requiredFlag']} valuePropName="checked" className="mb-0">
                              <Switch aria-label="是否必填" />
                           </Form.Item>
                          </td>
                          <td className="border-b border-solid border-[var(--nebula-color-border)] px-2 py-2 align-top">
                            <Form.Item name={[fieldItem.name, 'remark']} className="mb-0">
                             <Input aria-label="备注" placeholder="字段说明" />
                            </Form.Item>
                          </td>
                          <td className="border-b border-solid border-[var(--nebula-color-border)] px-2 py-2 align-top">
                            <Button danger type="link" icon={<DeleteOutlined />} aria-label="删除字段" onClick={() => remove(fieldItem.name)}>删除</Button>
                          </td>
                         </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
           </Card>
          )}
        </Form.List>

        <Card
          size="small"
          title="渠道变体"
          className="mb-4"
        >
          <Tabs
            type="card"
            className="[&_.ant-tabs-tab-active]:!bg-[var(--nebula-color-bg-container)] [&_.ant-tabs-tab]:bg-[var(--nebula-color-bg-layout)] [&_.ant-tabs-nav]:mb-0"
            items={ALL_CHANNEL_TYPES.map((channelType, index) => ({
              key: channelType,
              // 每个渠道的字段都要注册，否则未激活页签的变体会在保存时被丢掉
              forceRender: true,
              label: <DictLabel dictCode={NOTIFY_CHANNEL_TYPE} value={channelType} showTag={false} />,
              children: (
                <div className="rounded-b-md border border-t-0 border-solid border-[var(--nebula-color-border)] p-3">
                  <div className="flex items-center gap-4 mb-3">
                    <Form.Item name={['variants', index, 'channelType']} hidden><Input /></Form.Item>
                    <Form.Item name={['variants', index, 'id']} hidden><Input /></Form.Item>
                    <Form.Item
                      name={['variants', index, 'enabled']}
                      valuePropName="checked"
                      className="mb-0"
                    >
                      <Switch checkedChildren="启用" unCheckedChildren="禁用" />
                    </Form.Item>
                  </div>
                  <Form.Item
                    name={['variants', index, 'subjectTemplate']}
                    label="主题模板"
                    extra="支持自定义参数与内置变量，例如 [(${orderNo})]。"
                  >
                    <Input.TextArea rows={2} placeholder={'例如：订单 [(${orderNo})] 已通过'} />
                  </Form.Item>
                  {isWebhookChannel(channelType) && (
                    <Form.Item
                      name={['variants', index, 'messageType']}
                      label="受控消息类型"
                      extra="只允许使用当前租户目标返回的 schema；不接受 provider-native JSON。"
                    >
                      <Select
                        allowClear
                        loading={schemaLoading}
                        placeholder={schemaLoading ? '正在加载当前租户 schema' : '可选：选择受支持的消息类型'}
                        options={(schemasByChannel[channelType] ?? []).map((schema) => ({
                          value: `${schema.messageType}:${schema.version}`,
                          label: `${schema.displayName} (v${schema.version})`,
                        }))}
                        value={(() => {
                          const type = form.getFieldValue(['variants', index, 'messageType']) as string | undefined;
                          const version = form.getFieldValue(['variants', index, 'schemaVersion']) as number | undefined;
                          return type ? `${type}:${version ?? 1}` : undefined;
                        })()}
                        onChange={(key: string | undefined) => {
                          const [messageType, versionText] = key?.split(':') ?? [];
                          form.setFieldsValue({ variants: form.getFieldValue('variants').map((variant: NotifyTemplateFormValues['variants'][number], variantIndex: number) => variantIndex === index
                            ? { ...variant, messageType: messageType as NotifyTemplateFormValues['variants'][number]['messageType'], schemaVersion: Number(versionText) || undefined, payloadFields: undefined, payloadTemplate: undefined }
                            : variant) });
                        }}
                      />
                    </Form.Item>
                  )}
                  <Form.Item
                    name={['variants', index, 'contentTemplate']}
                    dependencies={[
                      ['variants', index, 'enabled'],
                      ['variants', index, 'messageType'],
                      ['variants', index, 'payloadFields'],
                    ]}
                    label={<span className="flex items-center gap-2">内容模板 {channelType === 'WECOM_GROUP_WEBHOOK' && <WeComWebhookHelp />}{channelType === 'FEISHU_GROUP_WEBHOOK' && <FeishuWebhookHelp />}{channelType === 'DINGTALK_GROUP_WEBHOOK' && <DingTalkWebhookHelp />}</span>}
                    extra={isWebhookChannel(channelType)
                      ? '传统文本消息使用此模板；受控消息请填写下方 schema 字段，二者可单独使用。'
                      : '支持自定义参数与内置变量；换行会按纯文本原样发送。'}
                    rules={[{
                      validator: async (_rule, value: string | undefined) => {
                        const messageType = form.getFieldValue(['variants', index, 'messageType']) as NotifyTemplateFormValues['variants'][number]['messageType'];
                         const payloadFields = form.getFieldValue(['variants', index, 'payloadFields']) as Readonly<Record<string, string | readonly string[]>> | undefined;
                         const hasTypedPayload = Boolean(messageType && canonicalPayloadFromFields(messageType, payloadFields ?? {}));
                         if (form.getFieldValue(['variants', index, 'enabled']) && !value?.trim() && !hasTypedPayload) {
                          throw new Error('启用后至少需要填写文本内容或完整的受控消息');
                        }
                      },
                    }]}
                  >
                    <Input.TextArea rows={5} placeholder={contentPlaceholder(channelType)} />
                  </Form.Item>
                  {isWebhookChannel(channelType) && (
                    <Typography.Paragraph type="secondary">受控消息 schema 可通过渠道目标配置后加载；未加载时不会保存 provider JSON。</Typography.Paragraph>
                  )}
                  {isWebhookChannel(channelType) && (
                    <Form.Item
                      noStyle
                      shouldUpdate={(prev, next) => prev.variants?.[index]?.messageType !== next.variants?.[index]?.messageType
                        || prev.variants?.[index]?.schemaVersion !== next.variants?.[index]?.schemaVersion
                         || prev.variants?.[index]?.payloadFields !== next.variants?.[index]?.payloadFields}
                    >
                      {({ getFieldValue }) => {
                        const messageType = getFieldValue(['variants', index, 'messageType']) as string | undefined;
                        const schemas = schemasByChannel[channelType] ?? [];
                        const schemaVersion = Number(getFieldValue(['variants', index, 'schemaVersion']) ?? 1);
                         const schema = schemas.find((item) => item.messageType === messageType && item.version === schemaVersion);
                        if (!messageType) return null;
                        if (!schema) return <Typography.Text type="danger">当前消息类型或版本不可用，已阻止保存。</Typography.Text>;
                         if (schema.fields.some((field) => !isSupportedCanonicalSchemaField(field, schema.attachmentsSupported))) return <Typography.Text type="danger">当前 schema 含有不受支持的字段，已阻止保存。</Typography.Text>;
                        return (
                          <>
                            <Form.Item name={['variants', index, 'schemaVersion']} hidden>
                              <Input />
                            </Form.Item>
                            {schema.fields.map((field) => {
                              const control = schemaComponent(field);
                              if (!control) return <Typography.Text key={field.name} type="danger">字段 {field.name} 不受支持，已阻止保存。</Typography.Text>;
                              return (
                                <Form.Item
                                  key={field.name}
                                  name={['variants', index, 'payloadFields', field.name]}
                                  label={field.label}
                                  extra={field.helpText}
                                  rules={[
                                    { required: field.required, message: `${field.label}不能为空` },
                                    ...(field.name === CANONICAL_ATTACHMENT_FIELD ? [{
                                      validator: async (_rule: unknown, value: unknown) => {
                                        if (value === undefined || value === null || value === '') return;
                                        if (!Array.isArray(value)) throw new Error('附件必须按文件 ID 列表填写');
                                        if (value.length > field.maxLength && field.maxLength > 0) throw new Error(`附件最多 ${field.maxLength} 个`);
                                        if (value.some((id) => typeof id !== 'string' || !isCanonicalAttachmentFileId(id))) {
                                          throw new Error('附件只接受正式文件 ID，不接受 URL 或上传任务 ID');
                                        }
                                        if (new Set(value).size !== value.length) throw new Error('附件文件 ID 不能重复');
                                      },
                                    }] : []),
                                  ]}
                                >
                                  {control}
                                </Form.Item>
                              );
                            })}
                          </>
                        );
                      }}
                    </Form.Item>
                  )}
                  {channelType === 'EMAIL' && (
                    <Form.Item
                      name={['variants', index, 'htmlContentTemplate']}
                      label="HTML 内容模板（可选）"
                      extra="仅邮件渠道；支持 th:text、th:if，th:text 默认自动转义变量；留空时只发送纯文本正文。"
                    >
                      <Input.TextArea rows={6} placeholder={'<p>您好，<span th:text="${userName}">用户</span>：</p>'} />
                    </Form.Item>
                  )}
                </div>
              ),
            }))}
          />
        </Card>

        <Form.Item name="remark" label="备注">
          <Input.TextArea rows={2} placeholder="请输入备注" />
        </Form.Item>
      </Form>
</Modal>
  );
}
