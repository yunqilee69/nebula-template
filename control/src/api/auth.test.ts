import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authApi } from './auth';
import { request } from '@/lib/http';

vi.mock('@/lib/http', () => ({
  request: vi.fn(),
}));

describe('authApi platform handoff exchange', () => {
  beforeEach(() => vi.clearAllMocks());

  it('posts the one-time ticket without control authorization', async () => {
    vi.mocked(request).mockResolvedValue({ accessToken: 'platform-access' });

    await authApi.platformHandoffExchange('opaque-ticket');

    expect(request).toHaveBeenCalledWith('/api/auth/platform-login/handoff/exchange', {
      method: 'POST',
      body: { ticket: 'opaque-ticket' },
      auth: false,
    });
  });
});
