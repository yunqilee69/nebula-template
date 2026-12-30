import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/request/request', () => ({
  request: vi.fn(),
}));

import { request } from '@/request/request';
import { authService } from './auth';

const mockedRequest = vi.mocked(request);

beforeEach(() => {
  vi.clearAllMocks();
});

describe('invitation registration API', () => {
  it('sends an invitation verification code anonymously', async () => {
    mockedRequest.mockResolvedValueOnce(undefined);

    await authService.sendInvitationCode!('AB12CD34', { channel: 'EMAIL', contact: 'alice@example.com' });

    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'POST',
      url: '/api/auth/invitations/AB12CD34/send-code',
      data: { channel: 'EMAIL', contact: 'alice@example.com' },
      _nebulaAnonymous: true,
      _nebulaSkipAuthRefresh: true,
    });
  });

  it('registers an invited contact and returns explicit acceptance anonymously', async () => {
    const acceptance = { status: 'ACCEPTED' as const };
    mockedRequest.mockResolvedValueOnce(acceptance);

    await expect(authService.registerInvitation!('AB12CD34', {
      email: 'alice@example.com',
      emailCode: '123456',
      phone: '+8613800138000',
      phoneCode: '654321',
      displayName: 'Alice',
    })).resolves.toEqual(acceptance);

    expect(mockedRequest).toHaveBeenCalledWith({
      method: 'POST',
      url: '/api/auth/invitations/AB12CD34/register',
      data: { email: 'alice@example.com', emailCode: '123456', phone: '+8613800138000', phoneCode: '654321', displayName: 'Alice' },
      _nebulaAnonymous: true,
      _nebulaSkipAuthRefresh: true,
    });
  });
});
