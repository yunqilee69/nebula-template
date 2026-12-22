import type { PersonSummary } from '@/types/auth';

interface AccountOnlyApiResult<T> {
  code?: unknown;
  data?: T;
}

type AccountOnlyRequestOptions = {
  method: 'GET' | 'PUT';
  data?: unknown;
};

async function accountOnlyRequest<T>(
  accessToken: string,
  path: string,
  options: AccountOnlyRequestOptions,
): Promise<T> {
  try {
    const response = await fetch(`${window.location.origin}${path}`, {
      method: options.method,
      headers: options.data === undefined
        ? { Authorization: `Bearer ${accessToken}` }
        : { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      ...(options.data === undefined ? {} : { body: JSON.stringify(options.data) }),
      credentials: 'omit',
      redirect: 'error',
      mode: 'same-origin',
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error('request failed');
    const result = await response.json() as AccountOnlyApiResult<T> | null;
    if (result?.code === '0' || result?.code === 0) return result.data as T;
  } catch {
    // Do not expose transport or backend details from restricted credential requests.
  }
  throw new Error('个人账号请求失败');
}

export function getAccountOnlyPerson(accessToken: string): Promise<PersonSummary> {
  return accountOnlyRequest<PersonSummary>(accessToken, '/api/auth/account/person', { method: 'GET' });
}

export function setAccountOnlyPassword(
  accessToken: string,
  data: { oldPassword?: string; newPassword: string },
): Promise<void> {
  return accountOnlyRequest<unknown>(accessToken, '/api/auth/account/person/password', {
    method: 'PUT',
    data,
  }).then(() => undefined);
}
