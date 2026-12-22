import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAccountOnlyCredentialLease, createAccountOnlyInvitationFlow } from '../src/auth/account-only-credential.ts';

test('CLIENT-02: ACCOUNT_ONLY lease exposes a credential only until its absolute expiry', () => {
  const lease = createAccountOnlyCredentialLease({ accessToken: 'account-token', expiresAt: 1_500 });

  assert.equal(lease.get(1_000)?.accessToken, 'account-token');
  assert.equal(lease.get(1_500), null);
  assert.equal(lease.get(1_100), null, 'expiry permanently clears the lease');
});

test('CLIENT-02: ACCOUNT_ONLY lease clear discards the credential immediately', () => {
  const lease = createAccountOnlyCredentialLease({ accessToken: 'account-token', expiresAt: 1_500 });

  lease.clear();

  assert.equal(lease.get(1_000), null);
});

test('CLIENT-02: invitation flow serializes acceptance and consumes the credential on success', async () => {
  let finishAcceptance: (() => void) | undefined;
  const calls: string[] = [];
  const flow = createAccountOnlyInvitationFlow(
    { accessToken: 'account-token', expiresAt: 1_500 },
    async (accessToken, invitationToken) => {
      calls.push(`${accessToken}:${invitationToken}`);
      await new Promise<void>((resolve) => { finishAcceptance = resolve; });
    },
  );
  const accepted = flow.acceptInvitation('invite-a', 1_000);
  await assert.rejects(
    () => flow.acceptInvitation('invite-b', 1_000),
    /邀请正在处理中|An invitation acceptance is already in progress/,
  );
  assert.deepEqual(calls, ['account-token:invite-a']);

  finishAcceptance?.();
  await accepted;

  assert.equal(flow.getCredential(1_000), null);
});

test('CLIENT-02: failed invitation acceptance keeps an unexpired credential available', async () => {
  const flow = createAccountOnlyInvitationFlow(
    { accessToken: 'account-token', expiresAt: 1_500 },
    async () => { throw new Error('invitation rejected'); },
  );

  await assert.rejects(() => flow.acceptInvitation('invite-a', 1_000), /invitation rejected/);

  assert.equal(flow.getCredential(1_000)?.accessToken, 'account-token');
});

test('CLIENT-02: unauthorized invitation acceptance clears the restricted credential', async () => {
  const flow = createAccountOnlyInvitationFlow(
    { accessToken: 'account-token', expiresAt: 1_500 },
    async () => { throw Object.assign(new Error('unauthorized'), { status: 401 }); },
  );

  await assert.rejects(() => flow.acceptInvitation('invite-a', 1_000), /unauthorized/);

  assert.equal(flow.getCredential(1_000), null);
});
