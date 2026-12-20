import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildAcceptAttribute,
  buildStorageDownloadUrl,
  createStorageService,
  isExtensionAllowed,
  parseAllowedExtensions,
  parseStorageDownloadUrl,
  uploadFileWithPolicy,
} from './storage';

/** 2.5MB 文件 + 1MB 分片：切成 1MB/1MB/0.5MB 三片，覆盖「不足一片的尾片」。 */
function createChunkCase() {
  const policy = { maxFileSize: 100, chunkThreshold: 1, chunkSize: 1, allowedExtensions: '', tempRetentionDays: 14 };
  const file = new File([new Uint8Array(2.5 * 1024 * 1024)], 'big.bin', { type: 'application/octet-stream' });
  return { policy, file };
}

describe('createStorageService', () => {
  it('falls back to the server proxy upload when the backend does not support direct upload', async () => {
    const unsupported = Object.assign(new Error('不支持直传'), { code: 'storage.24041' });
    const request = vi
      .fn()
      .mockRejectedValueOnce(unsupported)
      .mockResolvedValueOnce({ id: 'task-1', fileName: 'a.txt', status: 'COMPLETED', taskMode: 'simple' });
    const service = createStorageService(request);
    const file = new File(['hello'], 'a.txt', { type: 'text/plain' });

    await expect(service.uploadSimpleFile(file)).resolves.toMatchObject({ id: 'task-1' });

    expect(request.mock.calls[0][0]).toMatchObject({ url: '/api/storage/upload-tasks/direct', method: 'post' });
    const proxyCall = request.mock.calls[1][0];
    expect(proxyCall).toMatchObject({
      url: '/api/storage/upload',
      method: 'post',
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    const data = proxyCall.data as FormData;
    expect(data.get('file')).toBe(file);
    expect(data.get('fileName')).toBe('a.txt');
  });

  it('uploads straight to object storage when the backend returns a direct upload ticket', async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce({
        taskId: 'task-direct',
        url: 'https://oss.example.com/bucket/quarantine/key?sig=1',
        method: 'PUT',
        headers: { 'x-oss-sign': 'abc' },
      })
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ id: 'task-direct', status: 'COMPLETED', taskMode: 'simple' });
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal('fetch', fetchMock);
    const service = createStorageService(request);
    const file = new File(['hello'], 'a.txt', { type: 'text/plain' });
    const onUploadProgress = vi.fn();

    await expect(service.uploadSimpleFile(file, { onUploadProgress })).resolves.toMatchObject({ id: 'task-direct' });

    expect(fetchMock).toHaveBeenCalledWith('https://oss.example.com/bucket/quarantine/key?sig=1', {
      method: 'PUT',
      headers: { 'x-oss-sign': 'abc' },
      body: file,
    });
    expect(request.mock.calls[1][0]).toMatchObject({
      url: '/api/storage/upload-tasks/task-direct/complete-direct',
      method: 'post',
    });
    expect(request.mock.calls[2][0]).toMatchObject({
      url: '/api/storage/upload-tasks/task-direct',
      method: 'get',
    });
    expect(onUploadProgress).toHaveBeenCalledWith({ loaded: file.size, total: file.size });
  });

  it.each(['storage.24040', 'other.24041'])('rethrows %s instead of silently retrying through the proxy', async (code) => {
    const failure = Object.assign(new Error('上传失败'), { code });
    const request = vi.fn().mockRejectedValueOnce(failure);
    const service = createStorageService(request);
    const file = new File(['hello'], 'a.txt', { type: 'text/plain' });

    await expect(service.uploadSimpleFile(file)).rejects.toBe(failure);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('reads the tenant storage quota', async () => {
    const request = vi.fn().mockResolvedValue({ limitBytes: 1024, usedBytes: 256, reservedBytes: 64 });
    const service = createStorageService(request);

    await expect(service.getQuota()).resolves.toMatchObject({ limitBytes: 1024, usedBytes: 256, reservedBytes: 64 });
    expect(request).toHaveBeenCalledWith({ url: '/api/storage/quota', method: 'get' });
  });

  it('omits sourceType when listing all files for a source', async () => {
    const request = vi.fn().mockResolvedValue([]);
    const service = createStorageService(request);

    await service.listFilesBySource({ sourceEntity: 'contract', sourceId: 'c-1', sourceType: '' });

    expect(request).toHaveBeenCalledWith({
      url: '/api/storage/files/list-by-source',
      method: 'post',
      data: { sourceEntity: 'contract', sourceId: 'c-1' },
    });
  });

  it('keeps sourceType when listing a specific source slot', async () => {
    const request = vi.fn().mockResolvedValue([]);
    const service = createStorageService(request);

    await service.listFilesBySource({ sourceEntity: 'contract', sourceId: 'c-1', sourceType: 'attachment' });

    expect(request).toHaveBeenCalledWith({
      url: '/api/storage/files/list-by-source',
      method: 'post',
      data: { sourceEntity: 'contract', sourceId: 'c-1', sourceType: 'attachment' },
    });
  });

  it('builds authenticated download URLs', () => {
    const service = createStorageService(vi.fn());

    expect(service.getDownloadUrl('file-1', '合同.pdf')).toBe('/api/storage/download?fileId=file-1&filename=%E5%90%88%E5%90%8C.pdf');
  });

  it('builds proxy download URLs with and without a filename', () => {
    expect(buildStorageDownloadUrl('file-1', 'avatar.png'))
      .toBe('/api/storage/download?fileId=file-1&filename=avatar.png');
    expect(buildStorageDownloadUrl('file-1')).toBe('/api/storage/download?fileId=file-1');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('resolves the download location before fetching through the proxy', async () => {
    const blob = new Blob(['avatar'], { type: 'image/png' });
    const request = vi.fn()
      .mockResolvedValueOnce([{ mode: 'PROXY', url: '/api/storage/download?fileId=file-1&filename=avatar.png' }])
      .mockResolvedValueOnce(blob);
    const service = createStorageService(request);

    await expect(service.downloadFile('file-1', 'avatar.png')).resolves.toBe(blob);

    expect(request).toHaveBeenNthCalledWith(1, {
      url: '/api/storage/download-location',
      method: 'get',
      params: { fileId: 'file-1', filename: 'avatar.png' },
    });
    expect(request).toHaveBeenNthCalledWith(2, {
      url: '/api/storage/download?fileId=file-1&filename=avatar.png',
      method: 'get',
      responseType: 'blob',
    });
  });

  it('fetches the object-storage direct link without Authorization when the server chooses DIRECT', async () => {
    const blob = new Blob(['avatar'], { type: 'image/png' });
    const request = vi.fn().mockResolvedValueOnce([{ mode: 'DIRECT', url: 'https://oss.example.com/hash/a.png?sig=1' }]);
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, blob: async () => blob });
    vi.stubGlobal('fetch', fetchMock);
    const service = createStorageService(request);

    await expect(service.downloadFile('file-1', 'avatar.png')).resolves.toBe(blob);

    expect(fetchMock).toHaveBeenCalledWith('https://oss.example.com/hash/a.png?sig=1');
    // 直链成功时不再发第二跳代理请求
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('falls back to the proxy when the direct link is unreachable', async () => {
    const blob = new Blob(['avatar'], { type: 'image/png' });
    const request = vi.fn()
      .mockResolvedValueOnce([{ mode: 'DIRECT', url: 'https://oss.example.com/hash/a.png?sig=1' }])
      .mockResolvedValueOnce(blob);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network')));
    const service = createStorageService(request);

    await expect(service.downloadFile('file-1', 'avatar.png')).resolves.toBe(blob);

    expect(request).toHaveBeenNthCalledWith(2, {
      url: '/api/storage/download?fileId=file-1&filename=avatar.png',
      method: 'get',
      responseType: 'blob',
    });
  });

  it('gets the download location from the server', async () => {
    const request = vi.fn().mockResolvedValue([{
      fileId: 'file-1',
      fileName: 'a.png',
      mode: 'DIRECT',
      url: 'https://oss.example.com/hash/a.png?sig=1',
      expiresAtEpochSecond: 1760000300,
    }]);
    const service = createStorageService(request);

    await expect(service.getDownloadLocation('file-1'))
      .resolves.toMatchObject([{ fileId: 'file-1', mode: 'DIRECT' }]);

    expect(request).toHaveBeenCalledWith({
      url: '/api/storage/download-location',
      method: 'get',
      params: { fileId: 'file-1', filename: undefined },
    });
  });

  it('resolves every attachment location of a business source in one call', async () => {
    const request = vi.fn().mockResolvedValue([
      { fileId: 'file-1', fileName: 'front.jpg', mode: 'DIRECT', url: 'https://oss.example.com/a.jpg?sig=1' },
      { fileId: 'file-2', fileName: 'back.jpg', mode: 'PROXY', url: '/api/storage/download?fileId=file-2' },
    ]);
    const service = createStorageService(request);

    await expect(service.getDownloadLocationsBySource(
      { sourceEntity: 'deliveryOrder', sourceId: '1870000000000000001', sourceType: 'signPhoto' },
    )).resolves.toHaveLength(2);

    expect(request).toHaveBeenCalledWith({
      url: '/api/storage/download-location',
      method: 'get',
      params: {
        sourceEntity: 'deliveryOrder',
        sourceId: '1870000000000000001',
        sourceType: 'signPhoto',
      },
    });
  });

  it('parses storage download URLs for preview loading', () => {
    expect(parseStorageDownloadUrl('/api/storage/download?fileId=file-1&filename=avatar.png')).toEqual({
      fileId: 'file-1',
      filename: 'avatar.png',
    });
    expect(parseStorageDownloadUrl('/api/storage/download?fileId=file-1')).toEqual({ fileId: 'file-1' });
    // 非 storage 下载地址（对象存储直链、外部 CDN）不参与解析，直接当图片地址用
    expect(parseStorageDownloadUrl('https://cdn.example.com/avatar.png')).toBeUndefined();
  });

  it('exposes no bind step: binding is done by the backend business save API', () => {
    const service = createStorageService(vi.fn());

    expect(Object.keys(service).filter((method) => method.toLowerCase().includes('bind'))).toEqual([]);
  });

  it('gets file detail by id', async () => {
    const request = vi.fn().mockResolvedValue({ id: 'file-1', fileName: 'a.txt' });
    const service = createStorageService(request);

    await service.getFileDetail('file-1');

    expect(request).toHaveBeenCalledWith({
      url: '/api/storage/files/file-1',
      method: 'get',
    });
  });

  it('deletes a file by id', async () => {
    const request = vi.fn().mockResolvedValue(undefined);
    const service = createStorageService(request);

    await service.deleteFile('file-1');

    expect(request).toHaveBeenCalledWith({
      url: '/api/storage/files/file-1',
      method: 'delete',
    });
  });

  it('uploads an upload-task part through PUT with the part number in the path', async () => {
    const request = vi.fn().mockResolvedValue({ id: 'task-1', fileName: 'a.bin', status: 'UPLOADING', taskMode: 'chunk' });
    const service = createStorageService(request);

    await service.uploadTaskPart('task-1', 2, new Blob(['part']));

    expect(request).toHaveBeenCalledWith({
      url: '/api/storage/upload-tasks/task-1/parts/2',
      method: 'put',
      data: expect.any(FormData),
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: undefined,
    });
  });

  it('creates an upload task with the server-computed chunk plan', async () => {
    const request = vi.fn().mockResolvedValue('task-1');
    const service = createStorageService(request);

    await service.createUploadTask({ fileName: 'a.bin', fileSize: 12 * 1024 * 1024, chunkSize: 5 * 1024 * 1024, chunkCount: 3 });

    expect(request).toHaveBeenCalledWith({
      url: '/api/storage/upload-tasks',
      method: 'post',
      data: { fileName: 'a.bin', fileSize: 12 * 1024 * 1024, chunkSize: 5 * 1024 * 1024, chunkCount: 3 },
    });
  });

});

describe('upload policy helpers', () => {
  it('parses comma separated extensions case-insensitively, with or without dots', () => {
    expect(parseAllowedExtensions('.JPG, png ,,JPEG')).toEqual(['jpg', 'png', 'jpeg']);
    expect(parseAllowedExtensions(undefined)).toEqual([]);
    expect(parseAllowedExtensions('   ')).toEqual([]);
  });

  it('treats a blank whitelist as unrestricted and a dotless file name as rejected', () => {
    expect(isExtensionAllowed('', 'a.txt')).toBe(true);
    expect(isExtensionAllowed(undefined, 'a.txt')).toBe(true);
    expect(isExtensionAllowed('jpg,png', 'avatar.PNG')).toBe(true);
    expect(isExtensionAllowed('.jpg,.png', 'avatar.gif')).toBe(false);
    expect(isExtensionAllowed('jpg,png', 'avatar')).toBe(false);
  });

  it('builds an accept attribute only when a whitelist is configured', () => {
    expect(buildAcceptAttribute('jpg,png')).toBe('.jpg,.png');
    expect(buildAcceptAttribute('')).toBeUndefined();
    expect(buildAcceptAttribute(undefined)).toBeUndefined();
  });
});

describe('uploadFileWithPolicy', () => {
  const policy = { maxFileSize: 100, chunkThreshold: 10, chunkSize: 5, allowedExtensions: '', tempRetentionDays: 14 };

  function createServiceStub() {
    return {
      uploadSimpleFile: vi.fn().mockResolvedValue({ id: 'task-simple' }),
      createUploadTask: vi.fn().mockResolvedValue('task-chunk'),
      uploadTaskPart: vi.fn().mockResolvedValue({ id: 'task-chunk' }),
      completeUploadTask: vi.fn().mockResolvedValue({ id: 'task-chunk' }),
    };
  }

  it('uploads small files in a single request', async () => {
    const service = createServiceStub();
    const file = new File(['small'], 'a.txt', { type: 'text/plain' });

    await expect(uploadFileWithPolicy(service, policy, file)).resolves.toMatchObject({ id: 'task-simple' });

    expect(service.uploadSimpleFile).toHaveBeenCalledWith(file, { onUploadProgress: expect.any(Function) });
    expect(service.createUploadTask).not.toHaveBeenCalled();
  });

  it('rejects a file outside the whitelist before spending band width', async () => {
    const service = createServiceStub();
    const file = new File(['x'], 'a.gif', { type: 'image/gif' });

    await expect(uploadFileWithPolicy(service, { ...policy, allowedExtensions: 'jpg,png' }, file))
      .rejects.toThrow('该文件类型不允许上传（允许：jpg、png）');
    expect(service.uploadSimpleFile).not.toHaveBeenCalled();
  });

  it('rejects a file above the size ceiling before spending band width', async () => {
    const service = createServiceStub();
    await expect(uploadFileWithPolicy(service, { ...policy, maxFileSize: 0.000001 }, new File(['x'.repeat(10)], 'a.png')))
      .rejects.toThrow('文件大小超出上限（最大 0.000001MB）');
    expect(service.uploadSimpleFile).not.toHaveBeenCalled();
  });

  it('slices files above the threshold into ordered parts and reports real progress', async () => {
    const service = createServiceStub();
    const { policy: chunkPolicy, file } = createChunkCase();
    const progress: number[] = [];

    await expect(uploadFileWithPolicy(service, chunkPolicy, file, { onProgress: (percent) => progress.push(percent) }))
      .resolves.toMatchObject({ id: 'task-chunk' });

    expect(service.createUploadTask).toHaveBeenCalledWith({ fileName: 'big.bin', fileSize: file.size, chunkSize: 1024 * 1024, chunkCount: 3 });
    expect(service.uploadTaskPart.mock.calls.map((call) => call[1])).toEqual([1, 2, 3]);
    expect(service.completeUploadTask).toHaveBeenCalledWith('task-chunk');
    expect(progress[progress.length - 1]).toBe(100);
  });

  it('retries a failing part with the same part number because re-uploading is idempotent server side', async () => {
    const service = createServiceStub();
    const { policy: chunkPolicy, file } = createChunkCase();
    service.uploadTaskPart
      .mockRejectedValueOnce(Object.assign(new Error('network'), { isAxiosError: true }))
      .mockResolvedValue({ id: 'task-chunk' });

    await uploadFileWithPolicy(service, chunkPolicy, file);

    expect(service.uploadTaskPart.mock.calls.map((call) => call[1])).toEqual([1, 1, 2, 3]);
  });

  it('does not retry business rejections returned with a 4xx response', async () => {
    const service = createServiceStub();
    const { policy: chunkPolicy, file } = createChunkCase();
    service.uploadTaskPart.mockRejectedValue(Object.assign(new Error('bad part'), { isAxiosError: true, response: { status: 400 } }));

    await expect(uploadFileWithPolicy(service, chunkPolicy, file)).rejects.toThrow('bad part');

    expect(service.uploadTaskPart).toHaveBeenCalledTimes(1);
  });
});
