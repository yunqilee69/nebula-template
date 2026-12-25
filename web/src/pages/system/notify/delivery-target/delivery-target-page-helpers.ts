import type { NotifyChannelTargetResp } from '@/types/notify';
import type { DeliveryUserChannel, NotifyDeliveryTarget, NotifyDeliveryTargetService, NotifyDeliveryTargetWriteReq } from '@/services/notify-delivery-target';

export interface RecipientSchemeOption {
  readonly id: string;
  readonly schemeName: string;
}

export interface DeliveryTargetOptions {
  readonly schemes: readonly RecipientSchemeOption[];
  readonly webhooks: readonly Pick<NotifyChannelTargetResp, 'id' | 'targetName' | 'channelType'>[];
  readonly schemeError?: boolean;
  readonly webhookError?: boolean;
}

export interface DeliveryTargetFormValues {
  readonly targetName: string;
  readonly remark?: string;
  readonly recipientSchemeId?: string;
  readonly userChannels: readonly DeliveryUserChannel[];
  readonly additionalEmails: string;
  readonly webhookTargetIds: readonly string[];
}

export type DeliveryTargetFormState = Readonly<{ mode: 'create' }> | Readonly<{ mode: 'edit'; id: string }>;
export type DeliveryTargetPageService = Pick<NotifyDeliveryTargetService,
  'pageNotifyDeliveryTargets' | 'getNotifyDeliveryTarget' | 'createNotifyDeliveryTarget' | 'updateNotifyDeliveryTarget' | 'deleteNotifyDeliveryTarget'>;

export interface DeliveryTargetTableQuery { readonly targetName?: string }

export const USER_CHANNEL_LABELS: Readonly<Record<DeliveryUserChannel, string>> = { SITE: '站内信', EMAIL: '邮件' };

export const WEBHOOK_CHANNEL_LABELS: Readonly<Partial<Record<string, string>>> = {
  WECOM_GROUP_WEBHOOK: '企业微信',
  FEISHU_GROUP_WEBHOOK: '飞书',
  DINGTALK_GROUP_WEBHOOK: '钉钉',
};

export function splitEmails(value: string | undefined): string[] {
  const emails = (value ?? '').split(/[;,\n\r]+/u).map((email) => email.trim()).filter(Boolean);
  return [...new Set(emails.map((email) => {
    const domainStart = email.lastIndexOf('@') + 1;
    return domainStart > 0 ? email.slice(0, domainStart) + email.slice(domainStart).toLowerCase() : email;
  }))];
}

export function toDeliveryTargetFormValues(target: NotifyDeliveryTarget): DeliveryTargetFormValues {
  return {
    targetName: target.targetName,
    remark: target.remark ?? '',
    recipientSchemeId: target.recipientSchemeId ?? undefined,
    userChannels: target.userChannels ?? [],
    additionalEmails: (target.additionalEmails ?? []).join(', '),
    webhookTargetIds: target.webhookTargetIds ?? [],
  };
}

export function toDeliveryTargetWriteReq(values: DeliveryTargetFormValues): NotifyDeliveryTargetWriteReq {
  const remark = values.remark?.trim();
  const additionalEmails = splitEmails(values.additionalEmails);
  return {
    targetName: values.targetName.trim(),
    ...(remark ? { remark } : {}),
    ...(values.recipientSchemeId ? { recipientSchemeId: values.recipientSchemeId } : {}),
    userChannels: [...(values.userChannels ?? [])],
    additionalEmails,
    webhookTargetIds: [...(values.webhookTargetIds ?? [])],
  };
}

export function deliveryTargetHasDestination(values: DeliveryTargetFormValues): boolean {
  return Boolean(values.userChannels?.length || splitEmails(values.additionalEmails).length || values.webhookTargetIds?.length);
}

export const EMPTY_DELIVERY_TARGET_FORM: DeliveryTargetFormValues = {
  targetName: '', remark: '', recipientSchemeId: undefined, userChannels: [], additionalEmails: '', webhookTargetIds: [],
};
