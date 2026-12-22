import type { AccountOnlyCredential } from './login-service.ts';
import { translate } from '../i18n/index.ts';

/** Hold a restricted token in memory only, discarding it permanently at expiry or clear. */
export function createAccountOnlyCredentialLease(credential: AccountOnlyCredential) {
  let current: AccountOnlyCredential | null = credential;

  return {
    get(now = Date.now()): AccountOnlyCredential | null {
      if (!current || now >= current.expiresAt) {
        current = null;
        return null;
      }
      return current;
    },
    clear(): void {
      current = null;
    },
  };
}

/** Serialize invitations made with a one-use screen credential and consume it after success. */
export function createAccountOnlyInvitationFlow(
  credential: AccountOnlyCredential,
  accept: (accessToken: string, invitationToken: string) => Promise<unknown>,
) {
  const lease = createAccountOnlyCredentialLease(credential);
  let accepting = false;

  return {
    getCredential(now = Date.now()): AccountOnlyCredential | null {
      return lease.get(now);
    },
    clear(): void {
      lease.clear();
    },
    async acceptInvitation(invitationToken: string, now = Date.now()): Promise<void> {
      if (accepting) throw new Error(translate('mobile.auth.errors.invitationInProgress'));
      const activeCredential = lease.get(now);
      if (!activeCredential) throw new Error(translate('mobile.auth.errors.accountCredentialRequired'));
      if (!invitationToken.trim()) throw new Error(translate('mobile.auth.errors.invitationTokenRequired'));
      accepting = true;
      try {
        await accept(activeCredential.accessToken, invitationToken.trim());
        lease.clear();
      } catch (error) {
        const status = error && typeof error === 'object' ? (error as { status?: unknown }).status : undefined;
        if (status === 401) lease.clear();
        throw error;
      } finally {
        accepting = false;
      }
    },
  };
}
