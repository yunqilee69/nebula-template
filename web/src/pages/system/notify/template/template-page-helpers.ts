import { NEBULA_TABLE_DEFAULT_PAGE_SIZE } from '@/components/nebula-pro-table/params';
import type { NebulaPageReq } from '@/components/nebula-pro-table/params';
import type { NotifyService } from '@/services/notify';
import type {
  ChannelType,
  CreateNotifyTemplateReq,
  NotifyTemplateFieldReq,
  NotifyTemplateDetailResp,
  NotifyMessageSchemaDto,
  NotifyTemplatePageReq,
  UpdateNotifyTemplateVariantReq,
  TemplateVariable,
  UpdateNotifyTemplateReq,
} from '@/types/notify';

export const NOTIFY_CHANNEL_TYPE = 'NOTIFY_CHANNEL_TYPE';

export const WECOM_WEBHOOK_HELP_LINK = 'https://developer.work.weixin.qq.com/document/path/99110';
export const FEISHU_WEBHOOK_HELP_LINK = 'https://open.feishu.cn/document/uAjLw4CM/ukTMukTMukTM/bot-v3/bot-overview';
export const DINGTALK_WEBHOOK_HELP_LINK = 'https://open.dingtalk.com/document/orgapp/custom-robot-access';

export const ALL_CHANNEL_TYPES: readonly ChannelType[] = [
  'SITE',
  'EMAIL',
  'WECOM_GROUP_WEBHOOK',
  'FEISHU_GROUP_WEBHOOK',
  'DINGTALK_GROUP_WEBHOOK',
  'PUSH',
];

export const DEFAULT_VARIANTS: readonly UpdateNotifyTemplateVariantReq[] = ALL_CHANNEL_TYPES.map((channelType) => ({
  channelType,
  contentTemplate: '',
  ...(channelType === 'EMAIL' ? { htmlContentTemplate: '' } : {}),
  enabled: false,
}));

/** 模板字段编码：必须是简单标识符，才能作为 Thymeleaf 顶层变量解析。 */
export const TEMPLATE_FIELD_CODE_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const RESERVED_TEMPLATE_VARIABLE = 'notify';

/** 生成一份全新的默认变体列表（每个渠道一个空占位），避免多个表单实例共享同一批对象。 */
export function createDefaultVariants(): UpdateNotifyTemplateVariantReq[] {
  return DEFAULT_VARIANTS.map((variant) => ({ ...variant }));
}

/**
 * 把详情里的变体与默认占位合并：保证每个渠道都有可编辑的页签。
 *
 * <p>模板可能是由接口按部分渠道创建的，或历史上只配置过少数渠道；直接以详情为准会让
 * 未配置的渠道连页签都看不到，等于事后无法补配。这里按渠道补齐空占位。</p>
 */
export function mergeVariantsWithDefaults(
  variants: readonly UpdateNotifyTemplateVariantReq[] | undefined,
): UpdateNotifyTemplateVariantReq[] {
  const byChannelType = new Map<string, UpdateNotifyTemplateVariantReq>();
  for (const variant of variants ?? []) {
    byChannelType.set(variant.channelType, variant);
  }
  return ALL_CHANNEL_TYPES.map((channelType) => byChannelType.get(channelType)
    ?? { channelType, contentTemplate: '', enabled: false, ...(channelType === 'EMAIL' ? { htmlContentTemplate: '' } : {}) });
}

export const SYSTEM_TIME_TEMPLATE_VARIABLES = [
  { kind: 'BUILTIN', name: 'notify.currentDateTime', description: '当前日期时间（yyyy-MM-dd HH:mm:ss）', builtin: true },
  { kind: 'BUILTIN', name: 'notify.currentDate', description: '当前日期（yyyy-MM-dd）', builtin: true },
  { kind: 'BUILTIN', name: 'notify.currentTime', description: '当前时间（HH:mm:ss）', builtin: true },
  { kind: 'BUILTIN', name: 'notify.timestamp', description: '当前毫秒时间戳', builtin: true },
  { kind: 'BUILTIN', name: 'notify.year', description: '当前年份，如 2026', builtin: true },
  { kind: 'BUILTIN', name: 'notify.month', description: '当前月份，两位（01-12）', builtin: true },
  { kind: 'BUILTIN', name: 'notify.day', description: '当前日，两位（01-31）', builtin: true },
  { kind: 'BUILTIN', name: 'notify.hour', description: '当前小时，两位（00-23）', builtin: true },
  { kind: 'BUILTIN', name: 'notify.minute', description: '当前分钟，两位（00-59）', builtin: true },
  { kind: 'BUILTIN', name: 'notify.second', description: '当前秒，两位（00-59）', builtin: true },
  { kind: 'BUILTIN', name: 'notify.dayOfWeek', description: '当前星期，英文（如 FRIDAY）', builtin: true },
] as const satisfies readonly TemplateVariable[];

export const SYSTEM_CONTEXT_TEMPLATE_VARIABLES = [
  { kind: 'BUILTIN', name: 'notify.templateCode', description: '当前模板编码，自动注入', builtin: true },
  { kind: 'BUILTIN', name: 'notify.channelType', description: '当前发送渠道，如 EMAIL、SITE、PUSH', builtin: true },
  { kind: 'BUILTIN', name: 'notify.receiverUserId', description: '当前接收用户 ID，站内信/推送渠道有值', builtin: true },
  { kind: 'BUILTIN', name: 'notify.receiverEmail', description: '当前接收邮箱，仅邮件渠道有值', builtin: true },
] as const satisfies readonly TemplateVariable[];

export const SYSTEM_TEMPLATE_VARIABLES = [
  ...SYSTEM_TIME_TEMPLATE_VARIABLES,
  ...SYSTEM_CONTEXT_TEMPLATE_VARIABLES,
] as const satisfies readonly TemplateVariable[];

export const SYSTEM_TEMPLATE_VARIABLE_GROUPS = [
  { key: 'time', title: '时间相关', variables: SYSTEM_TIME_TEMPLATE_VARIABLES },
  { key: 'context', title: '发送上下文', variables: SYSTEM_CONTEXT_TEMPLATE_VARIABLES },
] as const;

/** 纯文本模板中引用变量的写法。 */
export function textTemplateVariableUsage(name: string): string {
  return '[(${' + name + '})]';
}

/** HTML 模板中引用变量的写法。 */
export function htmlTemplateVariableUsage(name: string): string {
  return 'th:text="${' + name + '}"';
}

export type NotifyTemplateService = Pick<
  NotifyService,
  | 'pageNotifyTemplates'
  | 'getNotifyTemplate'
  | 'createNotifyTemplate'
  | 'updateNotifyTemplate'
  | 'deleteNotifyTemplate'
  | 'pageNotifyChannelTargets'
  | 'listNotifyChannelTargetSchemas'
  | 'listNotifyCategories'
  | 'sendNotify'
>;

export interface NotifyTemplateTableQuery {
  readonly templateCode?: string;
  readonly templateName?: string;
  readonly channelType?: ChannelType;
}

export interface NotifyTemplateFormValues {
  readonly templateCode: string;
  readonly templateName: string;
  readonly remark?: string;
  readonly categoryCode?: string;
  readonly deliveryTargetId?: string;
  readonly fields?: readonly NotifyTemplateFieldReq[];
  readonly variants: readonly UpdateNotifyTemplateVariantReq[];
}

export type NotifyTemplateFormState =
  | Readonly<{ mode: 'create' }>
  | Readonly<{ mode: 'update'; templateId: string }>;

export function extractCustomTemplateVariables(
  subjectTemplate: string | undefined,
  contentTemplate: string,
): readonly TemplateVariable[] {
  const variables: TemplateVariable[] = [];
  const names = new Set<string>();
  const pattern = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

  for (const template of [subjectTemplate ?? '', contentTemplate]) {
    for (const match of template.matchAll(pattern)) {
      const name = match[1];
      if (!name || name.toLowerCase() === RESERVED_TEMPLATE_VARIABLE || names.has(name)) continue;
      names.add(name);
      variables.push({ kind: 'CUSTOM', name, builtin: false });
    }
  }

  return variables;
}

export function extractCustomTemplateVariablesFromVariants(
  variants: readonly Pick<UpdateNotifyTemplateVariantReq, 'subjectTemplate' | 'contentTemplate' | 'htmlContentTemplate' | 'payloadTemplate'>[],
): readonly TemplateVariable[] {
  const variables: TemplateVariable[] = [];
  const names = new Set<string>();
  const pattern = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

  for (const variant of variants) {
    for (const template of [variant.subjectTemplate ?? '', variant.contentTemplate ?? '', variant.htmlContentTemplate ?? '', variant.payloadTemplate ?? '']) {
      for (const match of template.matchAll(pattern)) {
        const name = match[1];
        if (!name || name.toLowerCase() === RESERVED_TEMPLATE_VARIABLE || names.has(name)) continue;
        names.add(name);
        variables.push({ kind: 'CUSTOM', name, builtin: false });
      }
    }
  }

  return variables;
}

export function buildNotifyTemplatePageReq(
  params: NotifyTemplateTableQuery & Partial<NebulaPageReq>,
): NotifyTemplatePageReq {
  const templateCode = normalizeOptionalText(params.templateCode);
  const templateName = normalizeOptionalText(params.templateName);

  return {
    pageNum: params.pageNum ?? 1,
    pageSize: params.pageSize ?? NEBULA_TABLE_DEFAULT_PAGE_SIZE,
    ...(templateCode ? { templateCode } : {}),
    ...(templateName ? { templateName } : {}),
    ...(params.channelType ? { channelType: params.channelType } : {}),
    ...(params.orderName ? { orderName: params.orderName } : {}),
    ...(params.orderType ? { orderType: params.orderType } : {}),
  };
}

export function toCreateNotifyTemplateReq(values: NotifyTemplateFormValues): CreateNotifyTemplateReq {
  return {
    templateCode: values.templateCode.trim(),
    templateName: values.templateName.trim(),
    variants: normalizeVariants(values.variants),
    fields: normalizeFields(values.fields),
    ...optionalTemplateFields(values),
  };
}

export function toUpdateNotifyTemplateReq(values: NotifyTemplateFormValues): UpdateNotifyTemplateReq {
  return {
    templateName: values.templateName.trim(),
    variants: normalizeVariants(values.variants),
    fields: normalizeFields(values.fields),
    ...optionalTemplateFields(values),
  };
}

export function toNotifyTemplateFormValues(
  detail: NotifyTemplateDetailResp,
): Partial<NotifyTemplateFormValues> {
  return {
    templateCode: detail.templateCode,
    templateName: detail.templateName,
    fields: detail.fields ?? [],
    variants: mergeVariantsWithDefaults(detail.variants).map((variant) => ({
      ...variant,
      ...(variant.payloadTemplate && variant.messageType
        ? { payloadFields: canonicalPayloadToFields(variant.messageType, variant.payloadTemplate) }
        : {}),
    })),
    ...(detail.remark ? { remark: detail.remark } : {}),
    ...(detail.categoryCode ? { categoryCode: detail.categoryCode } : {}),
    ...(detail.deliveryTargetId ? { deliveryTargetId: detail.deliveryTargetId } : {}),
  };
}

function optionalTemplateFields(
  values: NotifyTemplateFormValues,
): Pick<CreateNotifyTemplateReq, 'remark' | 'categoryCode' | 'deliveryTargetId'> {
  const remark = normalizeOptionalText(values.remark);
  const categoryCode = normalizeOptionalText(values.categoryCode);
  const deliveryTargetId = normalizeOptionalText(values.deliveryTargetId);
  return {
    ...(remark ? { remark } : {}),
    ...(categoryCode ? { categoryCode } : {}),
    ...(deliveryTargetId ? { deliveryTargetId } : {}),
  };
}

function normalizeFields(values: readonly NotifyTemplateFieldReq[] | undefined): readonly NotifyTemplateFieldReq[] | undefined {
  const fields = values
    ?.filter((field) => normalizeOptionalText(field.fieldCode) && normalizeOptionalText(field.fieldName))
    .map((field) => ({
      ...(field.id ? { id: field.id } : {}),
      fieldCode: field.fieldCode.trim(),
      fieldName: field.fieldName.trim(),
      requiredFlag: field.requiredFlag ?? false,
      ...optionalFieldValues(field),
    }));
  return fields && fields.length > 0 ? fields : undefined;
}

function normalizeVariants(values: readonly UpdateNotifyTemplateVariantReq[]): readonly UpdateNotifyTemplateVariantReq[] {
  return values.map((variant) => {
    const htmlContentTemplate = variant.channelType === 'EMAIL'
      ? normalizeOptionalText(variant.htmlContentTemplate)
      : undefined;
    return {
      ...(variant.id ? { id: variant.id } : {}),
      channelType: variant.channelType,
      contentTemplate: (variant.contentTemplate ?? '').trim(),
      ...(variant.messageType ? { messageType: variant.messageType } : {}),
      ...(variant.schemaVersion ? { schemaVersion: variant.schemaVersion } : {}),
      ...normalizePayloadTemplate(variant),
      ...(htmlContentTemplate ? { htmlContentTemplate } : {}),
      enabled: variant.enabled ?? false,
      ...optionalVariantValues(variant),
    };
  });
}

/** 字段编码校验：只允许标识符，且不能占用内置 notify 变量。 */
export function isValidTemplateFieldCode(fieldCode: string | undefined): boolean {
  const normalized = fieldCode?.trim();
  if (!normalized) return false;
  return TEMPLATE_FIELD_CODE_PATTERN.test(normalized)
    && normalized.toLowerCase() !== RESERVED_TEMPLATE_VARIABLE;
}

function normalizePayloadTemplate(
  variant: UpdateNotifyTemplateVariantReq,
): Pick<UpdateNotifyTemplateVariantReq, 'payloadTemplate' | 'payloadFields'> {
  if (!variant.messageType) return {};
  const existing = normalizeOptionalText(variant.payloadTemplate);
  if (variant.payloadFields !== undefined) {
    const payload = canonicalPayloadFromFields(variant.messageType, variant.payloadFields);
    if (!payload) return {};
    // The initial fields are a UI projection of the saved canonical payload.
    // If untouched, retain the original segment order, mention labels and optional data.
    if (existing) {
      const projectedFields = canonicalPayloadToFields(variant.messageType, existing);
      const fieldsMatch = projectedFields && Object.keys(projectedFields).length === Object.keys(variant.payloadFields).length
        && Object.entries(projectedFields).every(([key, value]) => JSON.stringify(value) === JSON.stringify(variant.payloadFields?.[key]));
      if (fieldsMatch && existing) {
        return { payloadTemplate: JSON.stringify(parseCanonicalPayload(existing, variant.messageType)) };
      }
    }
    return { payloadTemplate: JSON.stringify(payload) };
  }
  if (!existing) return {};
  // Stored payloads are accepted only when they already use the backend's
  // platform-neutral canonical keys; provider-native JSON or the old UI-only
  // {messageType,fields} shape is deliberately rejected on save.
  const parsed = parseCanonicalPayload(existing, variant.messageType);
  return { payloadTemplate: JSON.stringify(parsed) };
}

export const CANONICAL_ATTACHMENT_FIELD = 'attachmentFileIds';

const ATTACHMENT_FIELD_COMPONENTS = new Set(['attachment-list', 'file-picker', 'file-list', 'file-id-list']);
const ATTACHMENT_FIELD_VALUE_TYPES = new Set(['string', 'string[]', 'strings', 'array', 'list', 'fileIds', 'file-ids', 'attachmentFileIds', 'attachments']);

/**
 * Attachment references are deliberately file IDs only.  URLs, provider payloads,
 * and JSON fragments must never be accepted as canonical attachment references.
 */
export function isCanonicalAttachmentFileId(value: string): boolean {
  const normalized = value.trim();
  return normalized.length > 0
    && normalized === value
    && !/[\s"'{}[\]\\]/.test(normalized)
    && !/^[a-z][a-z0-9+.-]*:\/\//i.test(normalized)
    && !/^(https?|ftp|file|blob|data):/i.test(normalized)
    && !normalized.includes('/');
}

export function isSupportedAttachmentSchemaField(
  field: NotifyMessageSchemaDto['fields'][number],
  attachmentsSupported = true,
): boolean {
  return attachmentsSupported
    && field.name === CANONICAL_ATTACHMENT_FIELD
    && ATTACHMENT_FIELD_COMPONENTS.has(field.component)
    && ATTACHMENT_FIELD_VALUE_TYPES.has(field.valueType);
}

export function isCanonicalPayloadSupported(
  messageType: UpdateNotifyTemplateVariantReq['messageType'],
  payloadTemplate: string,
  schema: NotifyMessageSchemaDto,
): boolean {
  if (!messageType || schema.messageType !== messageType) return false;
  try {
    const payload = parseCanonicalPayload(payloadTemplate, messageType);
    const schemaFields = new Map(schema.fields.map((field) => [field.name, field]));
    const attachmentField = schemaFields.get(CANONICAL_ATTACHMENT_FIELD);
    const supplied = new Set<string>();
    if (messageType === 'TEXT' || messageType === 'MARKDOWN') {
      if (payload.text !== undefined) supplied.add('text');
      if (Array.isArray(payload.segments)) {
        if (payload.segments.some((segment) => (segment as Record<string, unknown>).type === 'TEXT')) supplied.add('text');
        if (payload.segments.some((segment) => (segment as Record<string, unknown>).type === 'MENTION')) supplied.add('mentions');
      }
    } else if (messageType === 'RICH_TEXT') {
      supplied.add('blocks');
    }
    if (payload.attachmentFileIds !== undefined) supplied.add(CANONICAL_ATTACHMENT_FIELD);
    if (payload.attachmentFileIds !== undefined && (!schema.attachmentsSupported || !attachmentField)) return false;
    if (attachmentField && !isSupportedAttachmentSchemaField(attachmentField, schema.attachmentsSupported)) return false;
    if (payload.attachmentFileIds !== undefined) {
      if (!Array.isArray(payload.attachmentFileIds)
        || payload.attachmentFileIds.some((value) => typeof value !== 'string' || !isCanonicalAttachmentFileId(value))
        || new Set(payload.attachmentFileIds).size !== payload.attachmentFileIds.length) return false;
      if (attachmentField?.maxLength && payload.attachmentFileIds.length > attachmentField.maxLength) return false;
    }
    const knownFields = new Set(schemaFields.keys());
    if (Object.keys(payload).some((key) => key === 'text' ? !knownFields.has('text')
      : key === 'segments' ? (Array.isArray(payload.segments) && payload.segments.some((segment) => (segment as Record<string, unknown>).type === 'TEXT') && !knownFields.has('text'))
        || (Array.isArray(payload.segments) && payload.segments.some((segment) => (segment as Record<string, unknown>).type === 'MENTION') && !knownFields.has('mentions'))
        : key === 'blocks' ? !knownFields.has('blocks') : key === CANONICAL_ATTACHMENT_FIELD ? !knownFields.has(CANONICAL_ATTACHMENT_FIELD) : true)) return false;
    if (Array.isArray(payload.segments) && payload.segments.some((segment) => !schema.textSegments.includes(String((segment as Record<string, unknown>).type)))) return false;
    if (Array.isArray(payload.blocks)) {
      const attachments = new Set(Array.isArray(payload.attachmentFileIds) ? payload.attachmentFileIds as string[] : []);
      if (payload.blocks.length > schema.maxBlockCount || payload.blocks.some((block) => {
        const richBlock = block as Record<string, unknown>;
        if (!schema.richTextBlocks.includes(String(richBlock.type))) return true;
        if (richBlock.type === 'IMAGE' && !attachments.has(String(richBlock.fileId))) return true;
        if (richBlock.type === 'TEXT' && Array.isArray(richBlock.segments)) {
          return richBlock.segments.some((segment) => !schema.textSegments.includes(String((segment as Record<string, unknown>).type)))
            || richBlock.segments.some((segment) => (segment as Record<string, unknown>).type === 'MENTION') && !schemaFields.has('mentions');
        }
        return false;
      })) return false;
    }
    if ([...supplied].some((fieldName) => !schemaFields.has(fieldName) && fieldName !== 'attachmentFileIds')) return false;
    for (const field of schema.fields) {
      if (!isSupportedCanonicalSchemaField(field, schema.attachmentsSupported)) return false;
      const suppliedValue = field.name === 'text' ? payload.text ?? (Array.isArray(payload.segments)
        ? payload.segments.filter((segment) => (segment as Record<string, unknown>).type === 'TEXT')
          .map((segment) => String((segment as Record<string, unknown>).text ?? '')).join('') || undefined
        : undefined)
        : field.name === 'mentions' ? (Array.isArray(payload.segments)
          ? payload.segments.filter((segment) => (segment as Record<string, unknown>).type === 'MENTION') : undefined)
          : field.name === 'blocks' ? payload.blocks
            : field.name === 'attachmentFileIds' ? payload.attachmentFileIds : undefined;
      if (field.required && (suppliedValue === undefined
        || (field.name === 'text' && Array.isArray(payload.segments) && payload.segments.length === 0)
        || (typeof suppliedValue === 'string' && !suppliedValue.trim())
        || (Array.isArray(suppliedValue) && suppliedValue.length === 0))) return false;
      if (field.name === 'text' && typeof suppliedValue === 'string' && field.maxLength > 0 && suppliedValue.length > field.maxLength) return false;
      if (field.name === 'text' && Array.isArray(payload.segments) && field.maxLength > 0) {
        const textLength = payload.segments.reduce((length, segment) => length + ((segment as Record<string, unknown>).type === 'TEXT'
          ? String((segment as Record<string, unknown>).text ?? '').length
          : String((segment as Record<string, unknown>).displayName ?? '').length), 0);
        if (textLength > field.maxLength) return false;
      }
      if (field.name === 'blocks' && Array.isArray(suppliedValue) && schema.maxBlockCount > 0 && suppliedValue.length > schema.maxBlockCount) return false;
      if (field.name === 'mentions' && Array.isArray(suppliedValue) && field.maxLength > 0 && suppliedValue.length > field.maxLength) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function isSupportedCanonicalSchemaField(
  field: NotifyMessageSchemaDto['fields'][number],
  attachmentsSupported = true,
): boolean {
  return (field.name === 'text' && field.component === 'textarea' && field.valueType === 'string'
    && field.segmentType === 'TEXT' && field.blockType == null)
    || (field.name === 'mentions' && field.component === 'mention-list' && field.valueType === 'segments'
      && field.segmentType === 'MENTION' && field.blockType == null)
    || (field.name === 'blocks' && field.component === 'rich-block-list' && field.valueType === 'blocks'
      && field.blockType === 'TEXT' && field.segmentType == null)
    || isSupportedAttachmentSchemaField(field, attachmentsSupported);
}

export function canonicalPayloadFromFields(
  messageType: UpdateNotifyTemplateVariantReq['messageType'],
  fields: Readonly<Record<string, string | readonly string[]>>,
): Record<string, unknown> | undefined {
  if (!messageType) return undefined;
  try {
    const rawText = asText(fields.text);
    // Preserve edge whitespace inside ordered segments; it may separate text from an adjacent mention.
    const text = rawText?.trim() ? rawText : undefined;
    const mentions = normalizeMentions(fields.mentions);
    const blocks = normalizeBlocks(fields.blocks);
    const attachmentFileIds = normalizeAttachmentFileIds(fields.attachmentFileIds);
    switch (messageType) {
      case 'TEXT':
      case 'MARKDOWN': {
        if (!text && mentions.length === 0) return undefined;
        const payload: Record<string, unknown> = {};
        // The backend accepts a plain text body or an ordered segment body, never both.
        if (mentions.length > 0) payload.segments = buildSegments(text, mentions);
        else if (text) payload.text = text;
        if (attachmentFileIds.length > 0) payload.attachmentFileIds = attachmentFileIds;
        return payload;
      }
      case 'RICH_TEXT': {
        const richBlocks = [...blocks];
        if (mentions.length > 0) {
          let textBlockIndex = -1;
          for (let index = richBlocks.length - 1; index >= 0; index -= 1) {
            if (richBlocks[index]?.type === 'TEXT') {
              textBlockIndex = index;
              break;
            }
          }
          if (textBlockIndex >= 0) {
            const textBlock = richBlocks[textBlockIndex] as Record<string, unknown>;
            richBlocks[textBlockIndex] = { ...textBlock, segments: [...(textBlock.segments as readonly Record<string, unknown>[]), ...mentions] };
          } else {
            richBlocks.push({ type: 'TEXT', segments: mentions });
          }
        }
        if (richBlocks.length === 0) return undefined;
        const payload: Record<string, unknown> = { blocks: richBlocks };
        if (attachmentFileIds.length > 0) payload.attachmentFileIds = attachmentFileIds;
        return payload;
      }
      default:
        return undefined;
    }
  } catch {
    return undefined;
  }
}

function canonicalPayloadToFields(
  messageType: UpdateNotifyTemplateVariantReq['messageType'],
  payloadTemplate: string,
): Readonly<Record<string, string | readonly string[]>> | undefined {
  try {
    const payload = parseCanonicalPayload(payloadTemplate, messageType);
    if (messageType === 'RICH_TEXT') {
      return {
        blocks: JSON.stringify(payload.blocks ?? []),
        ...(Array.isArray(payload.attachmentFileIds) ? { attachmentFileIds: payload.attachmentFileIds as string[] } : {}),
      };
    }
    const segments = Array.isArray(payload.segments) ? payload.segments as readonly Record<string, unknown>[] : [];
    const mentions = segments
      .filter((segment) => segment.type === 'MENTION')
      .map((segment) => `${String(segment.mentionIdType ?? 'USER_ID')}:${String(segment.mentionId ?? '')}`)
      .filter((mention) => !mention.endsWith(':'));
    const segmentText = segments.filter((segment) => segment.type === 'TEXT').map((segment) => String(segment.text ?? '')).join('');
    return {
      ...(typeof payload.text === 'string' ? { text: payload.text } : segmentText ? { text: segmentText } : {}),
      ...(mentions.length > 0 ? { mentions } : {}),
      ...(Array.isArray(payload.attachmentFileIds) ? { attachmentFileIds: payload.attachmentFileIds as string[] } : {}),
    };
  } catch {
    return undefined;
  }
}

function parseCanonicalPayload(
  payloadTemplate: string,
  messageType?: UpdateNotifyTemplateVariantReq['messageType'],
): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(payloadTemplate);
  } catch {
    throw new Error('受控消息 payloadTemplate 不是有效 JSON');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('受控消息 payloadTemplate 必须是 JSON 对象');
  const payload = parsed as Record<string, unknown>;
  const allowed = new Set(['text', 'segments', 'blocks', 'attachmentFileIds']);
  if (Object.keys(payload).some((key) => !allowed.has(key))) throw new Error('受控消息 payloadTemplate 含有不受支持的字段');
  if (payload.text !== undefined && typeof payload.text !== 'string') throw new Error('text 必须是字符串');
  if (payload.segments !== undefined && (!Array.isArray(payload.segments) || !payload.segments.every(isCanonicalSegment))) throw new Error('segments 格式无效');
  if (payload.blocks !== undefined && (!Array.isArray(payload.blocks) || !payload.blocks.every(isCanonicalBlock))) throw new Error('blocks 格式无效');
  if (payload.attachmentFileIds !== undefined && (!Array.isArray(payload.attachmentFileIds)
    || !payload.attachmentFileIds.every((id: unknown) => typeof id === 'string' && isCanonicalAttachmentFileId(id))
    || new Set(payload.attachmentFileIds).size !== payload.attachmentFileIds.length)) {
    throw new Error('attachmentFileIds 格式无效');
  }
  if (messageType === 'TEXT' || messageType === 'MARKDOWN') {
    if (payload.blocks !== undefined || (payload.text !== undefined && payload.segments !== undefined)) throw new Error('文本消息 body 格式无效');
    if (!(typeof payload.text === 'string' && payload.text.trim()) && !(Array.isArray(payload.segments) && payload.segments.length > 0)) throw new Error('文本消息不能为空');
  }
  if (messageType === 'RICH_TEXT' && (!Array.isArray(payload.blocks) || payload.blocks.length === 0 || payload.text !== undefined || payload.segments !== undefined)) throw new Error('富文本消息 blocks 格式无效');
  return payload;
}

function isCanonicalSegment(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const segment = value as Record<string, unknown>;
  if (segment.type === 'TEXT') return Object.keys(segment).every((key) => key === 'type' || key === 'text')
    && typeof segment.text === 'string' && segment.text.trim().length > 0;
  if (segment.type === 'MENTION') return Object.keys(segment).every((key) => ['type', 'mentionIdType', 'mentionId', 'displayName'].includes(key))
    && typeof segment.mentionIdType === 'string' && segment.mentionIdType.trim().length > 0
    && typeof segment.mentionId === 'string' && segment.mentionId.trim().length > 0
    && typeof segment.displayName === 'string' && segment.displayName.trim().length > 0;
  return false;
}

function isCanonicalBlock(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const block = value as Record<string, unknown>;
  if (!['TEXT', 'IMAGE', 'LINK'].includes(String(block.type))) return false;
  if (Object.keys(block).some((key) => !['type', 'segments', 'fileId', 'url', 'title'].includes(key))) return false;
  if (block.type === 'TEXT') {
    return Array.isArray(block.segments) && block.segments.length > 0 && block.segments.every(isCanonicalSegment)
      && block.fileId === undefined && block.url === undefined && block.title === undefined;
  }
  if (block.type === 'IMAGE') return typeof block.fileId === 'string' && block.fileId.trim().length > 0
    && block.segments === undefined && block.url === undefined && block.title === undefined;
  if (typeof block.url !== 'string' || typeof block.title !== 'string' || !block.title.trim()
      || block.segments !== undefined || block.fileId !== undefined) return false;
  try {
    const url = new URL(block.url);
    return (url.protocol === 'https:' || url.protocol === 'http:') && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

function asText(value: string | readonly string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function normalizeStringList(value: string | readonly string[] | undefined): string[] {
  const values = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
  return values.map((item) => String(item).trim()).filter(Boolean);
}

function normalizeAttachmentFileIds(value: string | readonly string[] | undefined): string[] {
  if (value === undefined || value === '') return [];
  const values: string[] = typeof value === 'string'
    ? value.split('\n')
    : [...value];
  if (values.some((fileId: string) => !isCanonicalAttachmentFileId(fileId))) {
    throw new Error('attachmentFileIds 只能包含文件 ID');
  }
  if (new Set(values).size !== values.length) {
    throw new Error('attachmentFileIds 不能重复');
  }
  return values;
}

type CanonicalMention = { type: 'MENTION'; mentionIdType: string; mentionId: string; displayName?: string };

function normalizeMentions(value: string | readonly string[] | undefined): CanonicalMention[] {
  return normalizeStringList(value).map((item) => {
    const separator = item.indexOf(':');
    const mentionIdType = separator > 0 ? item.slice(0, separator).toUpperCase() : 'USER_ID';
    const mentionId = separator > 0 ? item.slice(separator + 1).trim() : item;
    return { type: 'MENTION' as const, mentionIdType, mentionId, displayName: mentionId };
  }).filter((mention) => mention.mentionId.length > 0);
}

function buildSegments(text: string | undefined, mentions: readonly CanonicalMention[]): readonly Record<string, unknown>[] {
  const segments: Record<string, unknown>[] = [];
  if (text) segments.push({ type: 'TEXT', text });
  segments.push(...mentions);
  return segments;
}

function normalizeBlocks(value: string | readonly string[] | undefined): Record<string, unknown>[] {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (raw.startsWith('[')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw) as unknown;
    } catch {
      throw new Error('富文本 blocks 必须是有效的规范 JSON 数组');
    }
    if (!Array.isArray(parsed) || !parsed.every(isCanonicalBlock)) throw new Error('富文本 blocks 格式无效');
    return parsed as Record<string, unknown>[];
  }
  const values = Array.isArray(value)
    ? value.flatMap((item) => String(item).split(/\r?\n/)).map((item) => item.trim()).filter(Boolean)
    : typeof value === 'string'
      ? value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean)
      : [];
  return values.map((item) => {
    try {
      const parsed = JSON.parse(item) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        if (!isCanonicalBlock(parsed)) throw new Error('富文本 block 格式无效');
        return parsed as Record<string, unknown>;
      }
    } catch (error: unknown) {
      if (error instanceof Error && error.message === '富文本 block 格式无效') throw error;
      // Plain lines become canonical TEXT blocks, never provider-native JSON.
    }
    return { type: 'TEXT', segments: [{ type: 'TEXT', text: item }] };
  });
}

function optionalFieldValues(field: NotifyTemplateFieldReq): Pick<NotifyTemplateFieldReq, 'defaultValue' | 'exampleValue' | 'remark'> {
  const defaultValue = normalizeOptionalText(field.defaultValue);
  const exampleValue = normalizeOptionalText(field.exampleValue);
  const remark = normalizeOptionalText(field.remark);
  return {
    ...(defaultValue ? { defaultValue } : {}),
    ...(exampleValue ? { exampleValue } : {}),
    ...(remark ? { remark } : {}),
  };
}

function optionalVariantValues(
  variant: UpdateNotifyTemplateVariantReq,
): Pick<UpdateNotifyTemplateVariantReq, 'subjectTemplate' | 'remark'> {
  const subjectTemplate = normalizeOptionalText(variant.subjectTemplate);
  const remark = normalizeOptionalText(variant.remark);
  return {
    ...(subjectTemplate ? { subjectTemplate } : {}),
    ...(remark ? { remark } : {}),
  };
}

function normalizeOptionalText(value: string | undefined): string | undefined {
  const normalized = value?.trim();
  return normalized || undefined;
}
