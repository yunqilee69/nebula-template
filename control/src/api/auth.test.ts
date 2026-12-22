import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authApi } from './auth';
import { request } from '@/lib/http';

vi.mock('@/lib/http', () => ({
  request: vi.fn(),
}));

describe('authApi platform login', () => {
  beforeEach(() => vi.clearAllMocks());

  it('posts platform credentials without control authorization', async () => {
    vi.mocked(request).mockResolvedValue({ accessToken: 'platform-access' });

    await authApi.login({ username: 'superadmin', password: 'password' });

    expect(request).toHaveBeenCalledWith('/api/auth/platform-login', {
      method: 'POST',
      body: { username: 'superadmin', password: 'password' },
      auth: false,
    });
  });
});
