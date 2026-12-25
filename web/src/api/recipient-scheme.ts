import { request } from '@/request/request';
import type { PageResp } from '@/types/auth-management';
import type { RecipientSchemePageReq, RecipientSchemeReq, RecipientSchemeResp } from '@/types/recipient-scheme';

export interface RecipientSchemeService {
  readonly create: (data: RecipientSchemeReq) => Promise<string>;
  readonly update: (id: string, data: RecipientSchemeReq) => Promise<string>;
  readonly get: (id: string) => Promise<RecipientSchemeResp>;
  readonly remove: (id: string) => Promise<void>;
  readonly page: (data: RecipientSchemePageReq) => Promise<PageResp<RecipientSchemeResp>>;
}

export const recipientSchemeService: RecipientSchemeService = {
  create: (data) => request<string>({ method: 'POST', url: '/api/auth/recipient-schemes', data }),
  update: (id, data) => request<string>({ method: 'PUT', url: `/api/auth/recipient-schemes/${id}`, data }),
  get: (id) => request<RecipientSchemeResp>({ method: 'GET', url: `/api/auth/recipient-schemes/${id}` }),
  remove: (id) => request<void>({ method: 'DELETE', url: `/api/auth/recipient-schemes/${id}` }),
  page: (data) => request<PageResp<RecipientSchemeResp>>({ method: 'POST', url: '/api/auth/recipient-schemes/page', data }),
};
