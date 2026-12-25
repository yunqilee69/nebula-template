import type { NebulaPageReq, NebulaPageResp } from '@/components/nebula-pro-table/params';
import { request } from '@/request/request';

export type DeliveryUserChannel = 'SITE' | 'EMAIL';

interface NotifyDeliveryTargetResp {
  readonly id: string;
  readonly targetName: string;
  readonly remark?: string;
  readonly recipientSchemeId?: string;
  readonly userChannels: readonly DeliveryUserChannel[];
  readonly additionalEmails: readonly string[];
  readonly webhookTargetIds: readonly string[];
  readonly createTime?: string;
  readonly updateTime?: string;
}

export interface NotifyDeliveryTarget extends NotifyDeliveryTargetResp {
  readonly name: string;
  readonly description?: string;
}

export interface NotifyDeliveryTargetPageReq extends NebulaPageReq {
  readonly targetName?: string;
}

export type NotifyDeliveryTargetWriteReq = Omit<NotifyDeliveryTarget, 'id' | 'name' | 'description' | 'createTime' | 'updateTime'>;

export interface NotifyDeliveryTargetService {
  readonly createNotifyDeliveryTarget: (data: NotifyDeliveryTargetWriteReq) => Promise<string>;
  readonly updateNotifyDeliveryTarget: (id: string, data: NotifyDeliveryTargetWriteReq) => Promise<string>;
  readonly deleteNotifyDeliveryTarget: (id: string) => Promise<void>;
  readonly getNotifyDeliveryTarget: (id: string) => Promise<NotifyDeliveryTarget>;
  readonly pageNotifyDeliveryTargets: (data: NotifyDeliveryTargetPageReq) => Promise<NebulaPageResp<NotifyDeliveryTarget>>;
  readonly listNotifyDeliveryTargets: () => Promise<NotifyDeliveryTarget[]>;
}

function toDeliveryTarget(target: NotifyDeliveryTargetResp): NotifyDeliveryTarget {
  return {
    ...target,
    name: target.targetName,
    ...(target.remark ? { description: target.remark } : {}),
    userChannels: target.userChannels ?? [],
    additionalEmails: target.additionalEmails ?? [],
    webhookTargetIds: target.webhookTargetIds ?? [],
  };
}

export const notifyDeliveryTargetService: NotifyDeliveryTargetService = {
  createNotifyDeliveryTarget: (data) => request<string>({ method: 'POST', url: '/api/notify/delivery-targets', data }),
  updateNotifyDeliveryTarget: (id, data) => request<string>({ method: 'PUT', url: `/api/notify/delivery-targets/${id}`, data }),
  deleteNotifyDeliveryTarget: (id) => request<void>({ method: 'DELETE', url: `/api/notify/delivery-targets/${id}` }),
  async getNotifyDeliveryTarget(id) {
    const target = await request<NotifyDeliveryTargetResp>({ method: 'GET', url: `/api/notify/delivery-targets/${id}` });
    return toDeliveryTarget(target);
  },
  async pageNotifyDeliveryTargets(data) {
    const page = await request<NebulaPageResp<NotifyDeliveryTargetResp>>({ method: 'POST', url: '/api/notify/delivery-targets/page', data });
    return { ...page, data: page.data.map(toDeliveryTarget) };
  },
  listNotifyDeliveryTargets,
};

export async function listNotifyDeliveryTargets(): Promise<NotifyDeliveryTarget[]> {
  const targets: NotifyDeliveryTarget[] = [];
  for (let pageNum = 1; ; pageNum += 1) {
    const page = await notifyDeliveryTargetService.pageNotifyDeliveryTargets({ pageNum, pageSize: 100 });
    targets.push(...page.data);
    if (targets.length >= page.total || page.data.length === 0) return targets;
  }
}
