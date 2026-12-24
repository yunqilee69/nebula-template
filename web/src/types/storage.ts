export type UploadTaskStatus = 'INIT' | 'UPLOADING' | 'COMPLETED' | 'FAILED';

/**
 * 临时上传任务详情。
 *
 * <p>上传只产生临时任务：正式文件由后端业务保存接口按 `taskId` 绑定，前端只提交 taskId。</p>
 */
export interface UploadTaskDetailResp {
  id: string;
  /** API responses may include this when tasks are listed for management. */
  bound?: boolean;
  taskMode: string;
  fileName: string;
  fileExtension?: string;
  fileMimeType?: string;
  fileSize?: number;
  fileHash?: string;
  chunkSize?: number | null;
  chunkCount?: number;
  uploadedChunkCount?: number;
  status: UploadTaskStatus;
  uploadUserId?: string;
  lastChunkTime?: string;
  createTime?: string;
  updateTime?: string;
}

export interface CreateUploadTaskReq {
  fileName: string;
  /** 文件总大小（字节） */
  fileSize: number;
  /** 分片大小（字节），必须与参数中心 storage.upload.chunk-size 一致 */
  chunkSize: number;
  /** 分片总数，服务端会按配置重算并覆盖 */
  chunkCount: number;
}

export interface ListStorageFilesBySourceReq {
  sourceEntity: string;
  sourceId: string;
  sourceType?: string;
}

export interface StorageFileResp {
  id: string;
  fileName: string;
  fileExtension?: string;
  fileMimeType?: string;
  fileSize?: number;
  sourceEntity?: string;
  sourceId?: string;
  sourceType?: string;
  createTime?: string;
}

export interface StorageFileDetailResp extends StorageFileResp {
  fileHash?: string;
  uploadTaskId?: string;
  uploadUserId?: string;
  updateTime?: string;
}

export interface StorageSignedDownloadResp {
  fileId: string;
  fileName: string;
  expireAtEpochSecond: number;
  maxDownloadCount?: number;
  signature: string;
  url: string;
}

/** 对象存储直传凭证：拿到 URL 后由浏览器直接 PUT，再回调 complete 做 HEAD 复核。 */
export interface DirectUploadTicket {
  taskId: string;
  url: string;
  method?: string;
  headers?: Record<string, string>;
  expireAt?: string;
  objectKey?: string;
}

/** 租户存储配额视图。 */
export interface StorageQuotaView {
  /** 是否启用配额上限校验；false 时仍记录用量，但不做超限拦截。 */
  limited: boolean;
  /** 配额上限，0 表示不限制。 */
  limitBytes: number;
  /** 正式文件占用。 */
  usedBytes: number;
  /** 兼容字段：临时上传不预留，当前固定为 0。 */
  reservedBytes: number;
}
