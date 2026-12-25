import type { NebulaPageReq, NebulaPageResp } from '@/components/nebula-pro-table/params';
import { request } from '@/request/request';
import type {
  AnnouncementDetailResp,
  AnnouncementPageReq,
  AnnouncementResp,
  CreateAnnouncementReq,
  CreateNotifyCategoryReq,
  CreateNotifyChannelTargetReq,
  CreateNotifyTemplateReq,
  CurrentAnnouncementPageReq,
  CurrentAnnouncementResp,
  MarkAllSiteMessagesReadReq,
  NotifyCategoryPageReq,
  NotifyCategoryResp,
  NotifyChannelTargetPageReq,
  NotifyChannelTargetResp,
  NotifyDispatchDto,
  NotifyDispatchPageReq,
  NotifyMessageSchemaDto,
  NotifyRecordDetailResp,
  NotifyRecordPageReq,
  NotifyRecordResp,
  NotifySendResultList,
  NotifyTemplateDetailResp,
  NotifyTemplatePageReq,
  NotifyTemplateResp,
  SendNotifyReq,
  SiteMessageCategoryResp,
  SiteMessageReadStatusBatchReq,
  SiteMessagePageReq,
  TestEmailNotifyReq,
  SiteMessageResp,
  UnreadSiteMessageCount,
  UpdateAnnouncementReq,
  UpdateNotifyCategoryReq,
  UpdateNotifyChannelTargetReq,
  UpdateNotifyTemplateReq,
} from '@/types/notify';

export interface NotifyService {
  readonly createAnnouncement: (data: CreateAnnouncementReq) => Promise<string>;
  readonly updateAnnouncement: (id: string, data: UpdateAnnouncementReq) => Promise<string>;
  readonly deleteAnnouncement: (id: string) => Promise<void>;
  readonly getAnnouncement: (id: string) => Promise<AnnouncementDetailResp>;
  readonly pageAnnouncements: (data: AnnouncementPageReq) => Promise<NebulaPageResp<AnnouncementResp>>;
  readonly pageCurrentAnnouncements: (
    data: CurrentAnnouncementPageReq,
  ) => Promise<NebulaPageResp<CurrentAnnouncementResp>>;
  readonly listCurrentPopupAnnouncements: () => Promise<readonly CurrentAnnouncementResp[]>;
  readonly markAnnouncementRead: (id: string) => Promise<void>;
  readonly createNotifyTemplate: (data: CreateNotifyTemplateReq) => Promise<string>;
  readonly updateNotifyTemplate: (id: string, data: UpdateNotifyTemplateReq) => Promise<string>;
  readonly deleteNotifyTemplate: (id: string) => Promise<void>;
  readonly getNotifyTemplate: (id: string) => Promise<NotifyTemplateDetailResp>;
  readonly pageNotifyTemplates: (data: NotifyTemplatePageReq) => Promise<NebulaPageResp<NotifyTemplateResp>>;
  readonly createNotifyChannelTarget: (data: CreateNotifyChannelTargetReq) => Promise<string>;
  readonly updateNotifyChannelTarget: (id: string, data: UpdateNotifyChannelTargetReq) => Promise<string>;
  readonly deleteNotifyChannelTarget: (id: string) => Promise<void>;
  readonly getNotifyChannelTarget: (id: string) => Promise<NotifyChannelTargetResp>;
  readonly pageNotifyChannelTargets: (
    data: NotifyChannelTargetPageReq,
  ) => Promise<NebulaPageResp<NotifyChannelTargetResp>>;
  readonly listNotifyChannelTargetSchemas: (targetId: string) => Promise<readonly NotifyMessageSchemaDto[]>;
  readonly createNotifyCategory: (data: CreateNotifyCategoryReq) => Promise<string>;
  readonly updateNotifyCategory: (id: string, data: UpdateNotifyCategoryReq) => Promise<string>;
  readonly deleteNotifyCategory: (id: string) => Promise<void>;
  readonly getNotifyCategory: (id: string) => Promise<NotifyCategoryResp>;
  readonly pageNotifyCategories: (data: NotifyCategoryPageReq) => Promise<NebulaPageResp<NotifyCategoryResp>>;
  readonly listNotifyCategories: () => Promise<readonly NotifyCategoryResp[]>;
  readonly sendNotify: (data: SendNotifyReq) => Promise<NotifySendResultList>;
  readonly testEmailNotify: (data: TestEmailNotifyReq) => Promise<void>;
  readonly getNotifyRecord: (id: string) => Promise<NotifyRecordDetailResp>;
  readonly pageNotifyRecords: (data: NotifyRecordPageReq) => Promise<NebulaPageResp<NotifyRecordResp>>;
  readonly pageNotifyDispatches?: (data: NotifyDispatchPageReq) => Promise<NebulaPageResp<NotifyDispatchDto>>;
  readonly getNotifyDispatch?: (id: string) => Promise<NotifyDispatchDto>;
  readonly pageNotifyDispatchRecords?: (id: string, data: NebulaPageReq) => Promise<NebulaPageResp<NotifyRecordResp>>;
  /** 批量删除通知发送记录，返回实际删除条数 */
  readonly deleteNotifyRecords: (ids: readonly string[]) => Promise<number>;
  readonly pageSiteMessages: (data: SiteMessagePageReq) => Promise<NebulaPageResp<SiteMessageResp>>;
  readonly listSiteMessageCategories: () => Promise<readonly SiteMessageCategoryResp[]>;
  readonly markAllSiteMessagesRead: (data?: MarkAllSiteMessagesReadReq) => Promise<number>;
  readonly getUnreadSiteMessageCount: () => Promise<UnreadSiteMessageCount>;
  readonly markSiteMessageRead: (id: string) => Promise<void>;
  readonly markSiteMessageUnread: (id: string) => Promise<void>;
  readonly markSiteMessagesRead: (ids: readonly string[]) => Promise<void>;
  readonly markSiteMessagesUnread: (ids: readonly string[]) => Promise<void>;
  readonly deleteSiteMessage: (id: string) => Promise<void>;
  readonly removeSiteMessage: (id: string) => Promise<void>;
}

function buildSiteMessageReadStatusBatchReq(ids: readonly string[]): SiteMessageReadStatusBatchReq {
  return { ids };
}

export const notifyService: NotifyService = {
  createAnnouncement: (data) =>
    request<string>({ method: 'POST', url: '/api/notify/announcements', data }),
  updateAnnouncement: (id, data) =>
    request<string>({ method: 'PUT', url: `/api/notify/announcements/${id}`, data }),
  deleteAnnouncement: (id) =>
    request<void>({ method: 'DELETE', url: `/api/notify/announcements/${id}` }),
  getAnnouncement: (id) =>
    request<AnnouncementDetailResp>({ method: 'GET', url: `/api/notify/announcements/${id}` }),
  pageAnnouncements: (data) =>
    request<NebulaPageResp<AnnouncementResp>>({ method: 'POST', url: '/api/notify/announcements/page', data }),
  pageCurrentAnnouncements: (data) =>
    request<NebulaPageResp<CurrentAnnouncementResp>>({
      method: 'POST',
      url: '/api/notify/announcements/current/page',
      data,
    }),
  listCurrentPopupAnnouncements: () =>
    request<readonly CurrentAnnouncementResp[]>({
      method: 'GET',
      url: '/api/notify/announcements/current/popup',
    }),
  markAnnouncementRead: (id) =>
    request<void>({ method: 'PUT', url: `/api/notify/announcements/${id}/read` }),
  createNotifyTemplate: (data) =>
    request<string>({ method: 'POST', url: '/api/notify/templates', data }),
  updateNotifyTemplate: (id, data) =>
    request<string>({ method: 'PUT', url: `/api/notify/templates/${id}`, data }),
  deleteNotifyTemplate: (id) =>
    request<void>({ method: 'DELETE', url: `/api/notify/templates/${id}` }),
  getNotifyTemplate: (id) =>
    request<NotifyTemplateDetailResp>({ method: 'GET', url: `/api/notify/templates/${id}` }),
  pageNotifyTemplates: (data) =>
    request<NebulaPageResp<NotifyTemplateResp>>({ method: 'POST', url: '/api/notify/templates/page', data }),
  createNotifyChannelTarget: (data) =>
    request<string>({ method: 'POST', url: '/api/notify/channel-targets', data }),
  updateNotifyChannelTarget: (id, data) =>
    request<string>({ method: 'PUT', url: `/api/notify/channel-targets/${id}`, data }),
  deleteNotifyChannelTarget: (id) =>
    request<void>({ method: 'DELETE', url: `/api/notify/channel-targets/${id}` }),
  getNotifyChannelTarget: (id) =>
    request<NotifyChannelTargetResp>({ method: 'GET', url: `/api/notify/channel-targets/${id}` }),
  pageNotifyChannelTargets: (data) =>
    request<NebulaPageResp<NotifyChannelTargetResp>>({
      method: 'POST',
      url: '/api/notify/channel-targets/page',
      data,
    }),
  listNotifyChannelTargetSchemas: (targetId) =>
    request<readonly NotifyMessageSchemaDto[]>({ method: 'GET', url: `/api/notify/channel-targets/${targetId}/schemas` }),
  createNotifyCategory: (data) =>
    request<string>({ method: 'POST', url: '/api/notify/categories', data }),
  updateNotifyCategory: (id, data) =>
    request<string>({ method: 'PUT', url: `/api/notify/categories/${id}`, data }),
  deleteNotifyCategory: (id) =>
    request<void>({ method: 'DELETE', url: `/api/notify/categories/${id}` }),
  getNotifyCategory: (id) =>
    request<NotifyCategoryResp>({ method: 'GET', url: `/api/notify/categories/${id}` }),
  pageNotifyCategories: (data) =>
    request<NebulaPageResp<NotifyCategoryResp>>({ method: 'POST', url: '/api/notify/categories/page', data }),
  listNotifyCategories: () =>
    request<readonly NotifyCategoryResp[]>({ method: 'GET', url: '/api/notify/categories/list' }),
  sendNotify: (data) =>
    request<NotifySendResultList>({ method: 'POST', url: '/api/notify/send', data }),
  testEmailNotify: (data) =>
    request<void>({ method: 'POST', url: '/api/notify/email/test', data }),
  getNotifyRecord: (id) =>
    request<NotifyRecordDetailResp>({ method: 'GET', url: `/api/notify/records/${id}` }),
  pageNotifyRecords: (data) =>
    request<NebulaPageResp<NotifyRecordResp>>({ method: 'POST', url: '/api/notify/records/page', data }),
  pageNotifyDispatches: (data) =>
    request<NebulaPageResp<NotifyDispatchDto>>({ method: 'POST', url: '/api/notify/dispatches/page', data }),
  getNotifyDispatch: (id) =>
    request<NotifyDispatchDto>({ method: 'GET', url: `/api/notify/dispatches/${id}` }),
  pageNotifyDispatchRecords: (id, data) =>
    request<NebulaPageResp<NotifyRecordResp>>({ method: 'POST', url: `/api/notify/dispatches/${id}/records/page`, data }),
  deleteNotifyRecords: (ids) =>
    request<number>({ method: 'DELETE', url: '/api/notify/records/batch', data: { ids } }),
  pageSiteMessages: (data) =>
    request<NebulaPageResp<SiteMessageResp>>({ method: 'POST', url: '/api/notify/site-messages/page', data }),
  listSiteMessageCategories: () =>
    request<readonly SiteMessageCategoryResp[]>({ method: 'GET', url: '/api/notify/site-messages/categories' }),
  markAllSiteMessagesRead: (data) =>
    request<number>({ method: 'PUT', url: '/api/notify/site-messages/read-all', data: data ?? {} }),
  getUnreadSiteMessageCount: () =>
    request<UnreadSiteMessageCount>({ method: 'GET', url: '/api/notify/site-messages/unread-count' }),
  markSiteMessageRead: (id) =>
    request<void>({ method: 'PUT', url: `/api/notify/site-messages/${id}/read` }),
  markSiteMessageUnread: (id) =>
    request<void>({ method: 'PUT', url: `/api/notify/site-messages/${id}/unread` }),
  markSiteMessagesRead: (ids) =>
    request<void>({ method: 'PUT', url: '/api/notify/site-messages/read', data: buildSiteMessageReadStatusBatchReq(ids) }),
  markSiteMessagesUnread: (ids) =>
    request<void>({ method: 'PUT', url: '/api/notify/site-messages/unread', data: buildSiteMessageReadStatusBatchReq(ids) }),
  deleteSiteMessage: (id) =>
    request<void>({ method: 'DELETE', url: `/api/notify/site-messages/${id}` }),
  removeSiteMessage: (id) =>
    request<void>({ method: 'DELETE', url: `/api/notify/site-messages/${id}` }),
};
