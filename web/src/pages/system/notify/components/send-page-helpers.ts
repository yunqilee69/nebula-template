import type { NotifyDeliveryTargetSendReq, SendNotifyReq } from '@/types/notify';
import type { AuthManagementService } from '@/api/auth-management';
import type { UserResp } from '@/types/auth-management';
import type { ReceiverItem } from '@/types/notify';

export type ValidSendPlan = {
  readonly kind: 'VALID';
  readonly request: SendNotifyReq;
  readonly targetLabel: string;
};

export type SendTargetMode = 'default' | 'saved' | 'inline';

type SendPlanInput = NotifyDeliveryTargetSendReq & {
  readonly receiverItems?: readonly ReceiverItem[];
  readonly mode?: SendTargetMode;
  readonly defaultTargetId?: string;
  readonly targetLabel?: string;
  readonly templateCode: string;
  readonly templateParams: Readonly<Record<string, string>>;
};

export function extractCustomTemplateVariables(
  subjectTemplate: string | undefined,
  contentTemplate: string,
): readonly string[] {
  const variables: string[] = [];
  const seen = new Set<string>();
  const source = `${subjectTemplate ?? ''}\n${contentTemplate}`;

  for (const match of source.matchAll(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g)) {
    const name = match[1];
    if (!name || name.toLowerCase() === 'notify' || seen.has(name)) continue;
    seen.add(name);
    variables.push(name);
  }

  return variables;
}

export function createSendPlan(input: SendPlanInput): ValidSendPlan | { readonly kind: 'INVALID'; readonly message: string } {
  const request = {
    templateCode: input.templateCode,
    templateParams: input.templateParams,
  };
  const targetLabel = input.targetLabel ?? '即时配置';
  const mode = input.mode ?? (input.deliveryTargetId ? 'saved' : 'inline');
  if (mode === 'default') {
    if (!input.defaultTargetId) return { kind: 'INVALID', message: '此模板未设置默认投递目标' };
    return { kind: 'VALID', targetLabel, request };
  }
  if (mode === 'saved') {
    if (!input.deliveryTargetId) return { kind: 'INVALID', message: '请选择已保存的投递目标' };
    return { kind: 'VALID', targetLabel, request: { ...request, deliveryTargets: [{ deliveryTargetId: input.deliveryTargetId }] } };
  }
  const { recipientSchemeId, userChannels, additionalEmails, webhookTargetIds } = input;
  const recipientRules = input.recipientRules?.length ? input.recipientRules : (input.receiverItems?.length
    ? input.receiverItems.map((item) => ({ ruleType: item.sourceType, ruleId: item.sourceId }))
    : undefined);
  const hasRecipients = Boolean(recipientRules?.length || recipientSchemeId);
  if (userChannels?.length && !hasRecipients) return { kind: 'INVALID', message: '使用用户渠道时请选择接收对象' };
  if (!hasRecipients && !additionalEmails?.length && !webhookTargetIds?.length) {
    return { kind: 'INVALID', message: '请至少添加一个接收对象、邮箱或群机器人' };
  }
  return { kind: 'VALID', targetLabel, request: { ...request, deliveryTargets: [{
    ...(recipientRules?.length ? { recipientRules } : {}),
    ...(recipientSchemeId ? { recipientSchemeId } : {}),
    ...(userChannels?.length ? { userChannels } : {}),
    ...(additionalEmails?.length ? { additionalEmails } : {}),
    ...(webhookTargetIds?.length ? { webhookTargetIds } : {}),
  }] } };
}

export function mergeReceiverUsers(items: readonly ReceiverItem[]): readonly UserResp[] {
  const users = new Map<string, UserResp>();
  for (const item of items) for (const user of item.users) users.set(user.id, user);
  return [...users.values()];
}

export async function loadAllUsersForSource(
  service: Pick<AuthManagementService, 'pageUsers'>,
  source: { readonly sourceType: 'ROLE' | 'ORG'; readonly sourceId: string; readonly pageSize?: number },
): Promise<readonly UserResp[]> {
  const pageSize = source.pageSize ?? 100;
  const users: UserResp[] = [];
  let pageNum = 1;
  let total = 0;
  do {
    const filter = source.sourceType === 'ROLE' ? { roleId: source.sourceId } : { orgId: source.sourceId };
    const page = await service.pageUsers({ pageNum, pageSize, ...filter });
    users.push(...page.data);
    total = page.total;
    pageNum += 1;
  } while (users.length < total);
  return users;
}
