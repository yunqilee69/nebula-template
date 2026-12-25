import { afterEach, describe, expect, it, vi } from 'vitest';
import { request } from '@/request/request';
import { listNotifyDeliveryTargets, notifyDeliveryTargetService } from './notify-delivery-target';

vi.mock('@/request/request', () => ({ request: vi.fn() }));

const mockedRequest = vi.mocked(request);

afterEach(() => vi.clearAllMocks());

describe('notifyDeliveryTargetService', () => {
  it('pages all delivery targets and exposes the target name as the selector label', async () => {
    mockedRequest
      .mockResolvedValueOnce({ data: [{ id: 'one', targetName: 'Ops' }], total: 2 })
      .mockResolvedValueOnce({ data: [{ id: 'two', targetName: 'Release' }], total: 2 });

    await expect(listNotifyDeliveryTargets()).resolves.toEqual([
      { id: 'one', targetName: 'Ops', name: 'Ops', userChannels: [], additionalEmails: [], webhookTargetIds: [] },
      { id: 'two', targetName: 'Release', name: 'Release', userChannels: [], additionalEmails: [], webhookTargetIds: [] },
    ]);
    expect(mockedRequest).toHaveBeenNthCalledWith(1, {
      method: 'POST', url: '/api/notify/delivery-targets/page', data: { pageNum: 1, pageSize: 100 },
    });
    expect(mockedRequest).toHaveBeenNthCalledWith(2, {
      method: 'POST', url: '/api/notify/delivery-targets/page', data: { pageNum: 2, pageSize: 100 },
    });
  });

  it('uses the delivery-target CRUD endpoint conventions', async () => {
    mockedRequest.mockResolvedValue(undefined);
    await notifyDeliveryTargetService.deleteNotifyDeliveryTarget('target-a');
    expect(mockedRequest).toHaveBeenCalledWith({ method: 'DELETE', url: '/api/notify/delivery-targets/target-a' });
  });
});
