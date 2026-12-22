import { afterEach, describe, expect, it, vi } from 'vitest';
import { getAccountOnlyPerson, setAccountOnlyPassword } from './account-only';

describe('account-only API', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads the person summary using only the supplied restricted bearer', async () => {
    const person = { id: 'person-1', username: 'alice', status: 'ACTIVE', passwordSet: false };
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ code: '0', data: person }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(getAccountOnlyPerson('account-access')).resolves.toEqual(person);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(`${window.location.origin}/api/auth/account/person`, expect.objectContaining({
      method: 'GET',
      headers: { Authorization: 'Bearer account-access' },
      credentials: 'omit',
      redirect: 'error',
      mode: 'same-origin',
      signal: expect.any(AbortSignal),
    }));
  });

  it('sets a password without consulting the shared tenant request client', async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ code: 0, data: null }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(setAccountOnlyPassword('account-access', { newPassword: 'global-password-2026' })).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(`${window.location.origin}/api/auth/account/person/password`, expect.objectContaining({
      method: 'PUT',
      headers: { Authorization: 'Bearer account-access', 'Content-Type': 'application/json' },
      body: JSON.stringify({ newPassword: 'global-password-2026' }),
      credentials: 'omit',
      redirect: 'error',
      mode: 'same-origin',
      signal: expect.any(AbortSignal),
    }));
  });

  it('does not expose backend error text when a restricted request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ code: 'auth.10001', message: 'echo account-access' })));

    await expect(getAccountOnlyPerson('account-access')).rejects.toThrow('个人账号请求失败');
    await expect(setAccountOnlyPassword('account-access', { newPassword: 'global-password-2026' }))
      .rejects.toThrow('个人账号请求失败');
  });
});
