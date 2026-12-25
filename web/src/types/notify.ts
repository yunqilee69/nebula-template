import type { NebulaPageReq } from '@/components/nebula-pro-table/params';
import type { UserResp } from '@/types/auth-management';

export type ChannelType = 'SITE' | 'EMAIL' | 'WECOM_GROUP_WEBHOOK' | 'FEISHU_GROUP_WEBHOOK' | 'DINGTALK_GROUP_WEBHOOK' | 'PUSH' | (string & Record<never, never>);
/** 订阅偏好只涉及用户维度渠道，群机器人不参与偏好判定。 */
export type NotifyPreferenceChannel = 'SITE' | 'EMAIL' | 'PUSH' | (string & Record<never, never>);
/**
 * 通知类别 code。类别由后端 `sys_notify_category` 下发，管理员可自行增删改，
 * 前端只按 code 展示与提交，不再维护固定枚举。空值表示未分类，读取与发送时一律归入 DEFAULT。
 */
export type NotifyCategoryCode = string;
export type AnnouncementStatus = 0 | 1 | 2;
export type AnnouncementTargetType = 'ALL' | 'USER' | 'ROLE' | 'ORG';
export type NotifySendStatus = 'SUCCESS' | 'FAILED';
/** 管理端合并视图的来源：平台内置 / 租户自建 / 租户覆盖平台默认。 */
export type NotifyConfigSource = 'PLATFORM' | 'TENANT' | 'OVERRIDDEN';
export type ReceiverSourceType = Exclude<AnnouncementTargetType, 'ALL'>;

export interface ReceiverItem {
  readonly sourceType: ReceiverSourceType;
  readonly sourceId: string;
  readonly sourceName: string;
  readonly users: readonly UserResp[];
}

export type TemplateVariable =
  | {
      readonly kind: 'CUSTOM';
      readonly name: string;
      readonly description?: string;
      readonly builtin: false;
    }
  | {
      readonly kind: 'BUILTIN';
      readonly name: string;
      readonly description: string;
      readonly builtin: true;
    };

export interface AnnouncementDto {
  readonly id: string;
  readonly title: string;
  readonly status: AnnouncementStatus;
  readonly publishTime: string;
  readonly expireTime?: string;
  readonly pinned: boolean;
  readonly sortNum: number;
  readonly popup: boolean;
  readonly targetType: AnnouncementTargetType;
  readonly targetValues: readonly string[];
  readonly createTime?: string;
  readonly updateTime?: string;
}

export interface AnnouncementDetailDto extends AnnouncementDto {
  readonly content: string;
}

export interface CurrentAnnouncementDto {
  readonly id: string;
  readonly title: string;
  readonly content: string;
  readonly publishTime: string;
  readonly expireTime?: string;
  readonly pinned: boolean;
  readonly sortNum: number;
  readonly popup: boolean;
  readonly readStatus: boolean;
  readonly readTime?: string;
  readonly createTime?: string;
  readonly updateTime?: string;
}

export interface AnnouncementPageReq extends NebulaPageReq {
  readonly title?: string;
  readonly status?: AnnouncementStatus;
  readonly targetType?: AnnouncementTargetType;
  readonly popup?: boolean;
  readonly pinned?: boolean;
}

export interface CurrentAnnouncementPageReq extends NebulaPageReq {
  readonly readStatus?: boolean;
  readonly popup?: boolean;
}

export interface CreateAnnouncementReq {
  readonly title: string;
  readonly content: string;
  readonly status?: AnnouncementStatus;
  readonly publishTime?: string;
  readonly expireTime?: string;
  readonly pinned?: boolean;
  readonly sortNum?: number;
  readonly popup?: boolean;
  readonly targetType: AnnouncementTargetType;
  readonly targetValues?: readonly string[];
}

export type UpdateAnnouncementReq = CreateAnnouncementReq | Pick<CreateAnnouncementReq, 'status'>;

export interface NotifyTemplateDto {
  readonly id: string;
  readonly templateCode: string;
  readonly templateName: string;
  readonly remark?: string;
  /** 通知类别 code，为空表示归入 DEFAULT 类别 */
  readonly categoryCode?: string;
  readonly deliveryTargetId?: string;
  /** 合并视图来源：PLATFORM 平台内置、TENANT 租户自建、OVERRIDDEN 租户覆盖平台默认。 */
  readonly source?: NotifyConfigSource;
  readonly platformTemplateId?: string;
  /** 租户覆盖行 id；存在时删除它会恢复平台默认。 */
  readonly overrideId?: string;
  readonly editable?: boolean;
  readonly deletable?: boolean;
  readonly resetable?: boolean;
  readonly createTime?: string;
  readonly updateTime?: string;
}

export interface NotifyTemplateFieldDto {
  readonly id: string;
  readonly templateId: string;
  readonly fieldCode: string;
  readonly fieldName: string;
  readonly requiredFlag?: boolean;
  readonly defaultValue?: string;
  readonly exampleValue?: string;
  readonly remark?: string;
  readonly createTime?: string;
  readonly updateTime?: string;
}

export interface NotifyTemplateVariantDto {
  readonly id: string;
  readonly templateId: string;
  readonly channelType: ChannelType;
  readonly subjectTemplate?: string;
  /** Legacy TEXT v1 content. Typed variants may leave it empty. */
  readonly contentTemplate?: string;
  readonly messageType?: ChannelMessageType;
  readonly schemaVersion?: number;
  /** Platform-neutral structured payload template. */
  readonly payloadTemplate?: string;
  /** UI-only controlled values assembled from the server-owned schema. */
  readonly payloadFields?: Readonly<Record<string, string | readonly string[]>>;
  /** HTML 内容模板，仅邮件渠道使用；为空时只发纯文本 */
  readonly htmlContentTemplate?: string;
  readonly enabled: boolean;
  readonly remark?: string;
  readonly createTime?: string;
  readonly updateTime?: string;
}

export type ChannelMessageType = 'TEXT' | 'MARKDOWN' | 'RICH_TEXT';

export interface NotifySchemaFieldDto {
  readonly name: string;
  readonly component: string;
  readonly required: boolean;
  readonly maxLength: number;
  readonly label: string;
  readonly helpText?: string;
  readonly valueType: string;
  readonly segmentType?: string;
  readonly blockType?: string;
}

export interface NotifyMessageSchemaDto {
  readonly messageType: ChannelMessageType;
  readonly version: number;
  readonly displayName: string;
  readonly fields: readonly NotifySchemaFieldDto[];
  readonly richTextBlocks: readonly string[];
  readonly textSegments: readonly string[];
  readonly maxTextLength: number;
  readonly maxBlockCount: number;
  readonly attachmentsSupported: boolean;
}

export interface NotifyTemplateDetailDto extends NotifyTemplateDto {
  readonly fields?: readonly NotifyTemplateFieldDto[];
  readonly variants?: readonly NotifyTemplateVariantDto[];
}

export interface NotifyTemplatePageReq extends NebulaPageReq {
  readonly templateCode?: string;
  readonly templateName?: string;
  readonly channelType?: ChannelType;
}

export interface NotifyTemplateFieldReq {
  readonly id?: string;
  readonly fieldCode: string;
  readonly fieldName: string;
  readonly requiredFlag?: boolean;
  readonly defaultValue?: string;
  readonly exampleValue?: string;
  readonly remark?: string;
}

export interface CreateNotifyTemplateVariantReq {
  readonly channelType: ChannelType;
  readonly subjectTemplate?: string;
  readonly contentTemplate?: string;
  readonly messageType?: ChannelMessageType;
  readonly schemaVersion?: number;
  readonly payloadTemplate?: string;
  readonly payloadFields?: Readonly<Record<string, string | readonly string[]>>;
  /** HTML 内容模板，仅邮件渠道支持 */
  readonly htmlContentTemplate?: string;
  readonly enabled?: boolean;
  readonly remark?: string;
}

export interface UpdateNotifyTemplateVariantReq extends CreateNotifyTemplateVariantReq {
  readonly id?: string;
}

export interface CreateNotifyTemplateReq {
  readonly templateCode: string;
  readonly templateName: string;
  readonly remark?: string;
  /** 通知类别 code，可空。空值归入 DEFAULT 类别 */
  readonly categoryCode?: string;
  readonly deliveryTargetId?: string;
  readonly fields?: readonly NotifyTemplateFieldReq[];
  /** 渠道变体，可空。为空时由服务端按全部渠道生成空变体占位 */
  readonly variants?: readonly CreateNotifyTemplateVariantReq[];
}

export interface UpdateNotifyTemplateReq {
  readonly templateName: string;
  readonly remark?: string;
  /** 通知类别 code，可空。空值归入 DEFAULT 类别 */
  readonly categoryCode?: string;
  readonly deliveryTargetId?: string;
  readonly fields?: readonly NotifyTemplateFieldReq[];
  readonly variants: readonly UpdateNotifyTemplateVariantReq[];
}

export interface SendNotifyReq {
  readonly templateCode?: string;
  readonly templateParams?: Readonly<Record<string, string>>;
  readonly subject?: string;
  readonly content?: string;
  readonly extJson?: string;
  readonly deliveryTargets?: readonly NotifyDeliveryTargetSendReq[];
}

export type NotifyRecipientRuleType = 'USER' | 'ROLE' | 'ORG';
export interface NotifyRecipientRuleReq {
  readonly ruleType: NotifyRecipientRuleType;
  readonly ruleId: string;
  readonly includeDescendants?: boolean;
}
export interface NotifyDeliveryTargetSendReq {
  readonly deliveryTargetId?: string;
  readonly recipientSchemeId?: string;
  readonly recipientRules?: readonly NotifyRecipientRuleReq[];
  readonly userChannels?: readonly ('SITE' | 'EMAIL')[];
  readonly additionalEmails?: readonly string[];
  readonly webhookTargetIds?: readonly string[];
}

export interface TestEmailNotifyReq {
  readonly receiver: string;
  readonly subject: string;
  readonly content: string;
}

export interface NotifySendResultDto {
  readonly recordId: string;
  readonly siteMessageId?: string;
  readonly channelType: ChannelType;
  readonly receiver: string;
  readonly receiverUserId?: string;
  readonly sendStatus: NotifySendStatus;
  readonly failReason?: string;
  readonly dispatchId?: string;
}

export type NotifySendResultList = readonly NotifySendResultDto[];

export interface NotifyRecordDto {
  readonly id: string;
  readonly channelType: ChannelType;
  readonly templateCode?: string;
  readonly templateVariantId?: string;
  readonly templateVariantName?: string;
  readonly targetId?: string;
  readonly targetName?: string;
  readonly receiverUserId?: string;
  readonly receiverUserName?: string;
  readonly subjectText?: string;
  readonly receiver: string;
  readonly sendStatus: NotifySendStatus;
  readonly sendTime?: string;
  readonly createTime?: string;
  readonly updateTime?: string;
}

export interface NotifyRecordDetailDto extends NotifyRecordDto {
  readonly contentText: string;
  readonly messageType?: ChannelMessageType;
  readonly schemaVersion?: number;
  readonly payloadSnapshotJson?: string;
  readonly failReason?: string;
  readonly extJson?: string;
}

export interface NotifyRecordPageReq extends NebulaPageReq {
  readonly channelType?: ChannelType;
  readonly templateCode?: string;
  readonly sendStatus?: NotifySendStatus;
  readonly receiver?: string;
  readonly receiverUserId?: string;
}

export interface NotifyDispatchDto {
  readonly id: string;
  readonly templateCode: string;
  readonly recordCount: number;
  readonly successCount: number;
  readonly failedCount: number;
  readonly suppressedCount: number;
  readonly createTime?: string;
  readonly updateTime?: string;
}

export interface NotifyDispatchPageReq extends NebulaPageReq {
  readonly templateCode?: string;
}

export interface NotifyChannelTargetDto {
  readonly id: string;
  readonly targetName: string;
  readonly channelType: ChannelType;
  readonly endpointUrl: string;
  readonly configJson?: string;
  readonly remark?: string;
  readonly createTime?: string;
  readonly updateTime?: string;
}

export interface NotifyChannelTargetPageReq extends NebulaPageReq {
  readonly targetName?: string;
  readonly channelType?: ChannelType;
}

export interface CreateNotifyChannelTargetReq {
  readonly targetName: string;
  readonly channelType: ChannelType;
  readonly endpointUrl: string;
  readonly configJson?: string;
  readonly remark?: string;
}

export type UpdateNotifyChannelTargetReq = CreateNotifyChannelTargetReq;

/** 通知类别，对应后端 `NotifyCategoryDto`。 */
export interface NotifyCategoryDto {
  readonly id: string;
  /** 类别编码，创建后不可修改，模板与用户偏好都以它为键。 */
  readonly code: string;
  readonly name: string;
  readonly description?: string;
  /** 强制类别忽略用户偏好，始终放行。 */
  readonly mandatory?: boolean;
  /** 用户无偏好记录时的默认开关。 */
  readonly defaultEnabled?: boolean;
  readonly sort?: number;
  /** 该类别允许使用的用户维度渠道，如 SITE / EMAIL / PUSH。 */
  readonly allowedChannels?: readonly string[];
  /** 内置类别不可删除，编码不可修改。 */
  readonly builtin?: boolean;
  /** 合并视图来源：PLATFORM 平台内置、TENANT 租户自建、OVERRIDDEN 租户覆盖平台默认。 */
  readonly source?: NotifyConfigSource;
  readonly platformCategoryId?: string;
  /** 租户覆盖行 id；存在时删除它会恢复平台默认。 */
  readonly overrideId?: string;
  readonly editable?: boolean;
  readonly deletable?: boolean;
  readonly resetable?: boolean;
  /** 停用后不出现在消息设置页，也不能被新模板选中。 */
  readonly enabled?: boolean;
  readonly remark?: string;
  readonly createTime?: string;
  readonly updateTime?: string;
}

export interface NotifyCategoryPageReq extends NebulaPageReq {
  readonly code?: string;
  readonly name?: string;
  readonly enabled?: boolean;
}

export interface CreateNotifyCategoryReq {
  readonly code: string;
  readonly name: string;
  readonly description?: string;
  readonly mandatory?: boolean;
  readonly defaultEnabled?: boolean;
  readonly sort?: number;
  readonly allowedChannels: readonly string[];
  readonly enabled?: boolean;
  readonly remark?: string;
}

/** 更新请求不含 `code`：类别编码创建后不可修改。 */
export type UpdateNotifyCategoryReq = Omit<CreateNotifyCategoryReq, 'code'>;

export interface SiteMessageDto {
  readonly id: string;
  readonly recordId: string;
  readonly receiverUserId: string;
  /** 通知类别 code，服务端在站内信上冗余一份。 */
  readonly categoryCode?: string;
  /** 通知类别名称，服务端按类别缓存补齐；类别已停用时回落为 code 原文。 */
  readonly categoryName?: string;
  readonly title: string;
  readonly content: string;
  readonly readStatus: boolean;
  readonly readTime?: string;
  readonly createTime?: string;
  readonly updateTime?: string;
}

export interface SiteMessagePageReq extends NebulaPageReq {
  readonly receiverUserId?: string;
  /** 通知类别 code，为空表示不按类别过滤。 */
  readonly categoryCode?: string;
  readonly readStatus?: boolean;
  readonly createTimeFrom?: string;
  readonly createTimeTo?: string;
}

/** 当前用户站内信的类别聚合项，只包含实际收到过消息的类别。 */
export interface SiteMessageCategoryDto {
  readonly code: string;
  readonly name?: string;
  readonly totalCount?: number;
  readonly unreadCount?: number;
}

/** 一键全部已读请求，`categoryCode` 为空表示不限类别。 */
export interface MarkAllSiteMessagesReadReq {
  readonly categoryCode?: string;
}

export interface SiteMessageReadStatusBatchReq {
  readonly ids: readonly string[];
}

export type UnreadSiteMessageCount = number;

export type AnnouncementResp = AnnouncementDto;
export type AnnouncementDetailResp = AnnouncementDetailDto;
export type CurrentAnnouncementResp = CurrentAnnouncementDto;
export type NotifyTemplateResp = NotifyTemplateDto;
export type NotifyTemplateDetailResp = NotifyTemplateDetailDto;
export type NotifySendResultResp = NotifySendResultDto;
export type NotifyRecordResp = NotifyRecordDto;
export type NotifyRecordDetailResp = NotifyRecordDetailDto;
export type NotifyTemplateFieldResp = NotifyTemplateFieldDto;
export type NotifyTemplateVariantResp = NotifyTemplateVariantDto;
export type NotifyChannelTargetResp = NotifyChannelTargetDto;
export type NotifyCategoryResp = NotifyCategoryDto;
export type SiteMessageResp = SiteMessageDto;
export type SiteMessageCategoryResp = SiteMessageCategoryDto;

/** 类别下的渠道开关，对应后端 `NotifyChannelPreferenceResp`。 */
export interface NotifyChannelPreference {
  readonly channel: NotifyPreferenceChannel;
  readonly enabled?: boolean;
  /** 客户端必须据此置灰，不要自行判断 mandatory。 */
  readonly editable?: boolean;
}

/** 类别偏好状态，对应后端 `NotifyCategoryPreferenceResp`。 */
export interface NotifyCategoryPreference {
  readonly code: string;
  readonly name?: string;
  readonly description?: string;
  readonly mandatory?: boolean;
  readonly sort?: number;
  readonly channels?: readonly NotifyChannelPreference[];
}

/** 当前用户通知偏好。查询 / 更新 / 重置返回同一结构。 */
export interface NotifyPreferenceResp {
  readonly categories?: readonly NotifyCategoryPreference[];
}

/** 偏好单项请求（类别 × 渠道）。 */
export interface NotifyPreferenceItemReq {
  readonly categoryCode: string;
  readonly channel: string;
  readonly enabled: boolean;
}

/** 更新偏好请求；`items` 为空表示不改动任何开关。 */
export interface UpdateNotifyPreferenceReq {
  readonly items?: readonly NotifyPreferenceItemReq[];
}
