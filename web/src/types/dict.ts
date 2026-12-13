import type { PageReq } from './auth-management';

export interface DictTypeSourceFields {
  source?: 'PLATFORM' | 'TENANT' | 'OVERRIDDEN';
  platformTypeId?: string;
  overrideId?: string;
  builtin?: boolean;
  resetable?: boolean;
  deletable?: boolean;
}

export interface DictTypeDetailResp extends DictTypeSourceFields {
  id: string;
  code: string;
  name: string;
  remark?: string;
  createTime?: string;
  updateTime?: string;
}

export interface DictItemDetailResp extends DictItemSourceFields {
  id: string;
  dictCode: string;
  name: string;
  parentId?: string;
  path?: string;
  itemValue: string;
  sort: number;
  enabled: boolean;
  tagColor?: string;
  remark?: string;
  createTime?: string;
  updateTime?: string;
}

export interface DictItemSourceFields {
  source?: 'PLATFORM' | 'TENANT' | 'OVERRIDDEN';
  platformItemId?: string;
  overrideId?: string;
  editable?: boolean;
  deletable?: boolean;
  resetable?: boolean;
  hidden?: boolean;
}

export interface DictItemTreeResp extends DictItemSourceFields {
  id: string;
  dictCode: string;
  name: string;
  parentId?: string;
  itemValue: string;
  sort: number;
  enabled: boolean;
  tagColor?: string;
  remark?: string;
  createTime?: string;
  updateTime?: string;
  children?: DictItemTreeResp[];
}

export interface DictTypePageReq extends PageReq {
  code?: string;
  name?: string;
}

export interface DictItemPageReq extends PageReq {
  dictCode?: string;
  name?: string;
  enabled?: boolean;
}

export interface CreateDictTypeReq {
  code: string;
  name: string;
  remark?: string;
}

export interface UpdateDictTypeReq {
  name: string;
  remark?: string;
}

export interface CreateDictItemReq {
  dictCode: string;
  name: string;
  parentId?: string;
  itemValue: string;
  sort?: number;
  enabled?: boolean;
  tagColor?: string;
  remark?: string;
}

export interface UpdateDictItemReq {
  name: string;
  itemValue: string;
  sort?: number;
  enabled?: boolean;
  tagColor?: string;
  remark?: string;
}
