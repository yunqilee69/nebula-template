import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequestClient } from '../src/request/client.ts';
import { createLoginService } from '../src/auth/login-service.ts';
import { acceptInvitationForPerson } from '../src/auth/person-invitation-service.ts';
import { createSessionManager } from '../src/session/session-manager.ts';
import { createInMemoryTokenStorage } from '../src/session/secure-storage.ts';
import type { TransportRequest } from '../src/request/types.ts';

test('CLIENT-02: invitation acceptance sends only the supplied ACCOUNT_ONLY token', async () => {
  const requests: TransportRequest[] = [];
  const storage = createInMemoryTokenStorage();
  const session = createSessionManager(storage);
  let refreshCalls = 0;
  const client = createRequestClient({
    transport: {
      async request(config) {
        requests.push(config);
        return {
          status: 200,
          headers: {},
          data: { code: '0', data: { id: 'inv-1', tenantId: 'tenant-1', status: 'ACCEPTED' } },
        };
      },
    },
    getAccessToken: () => 'stored-tenant-token',
    getTenantCode: () => 'stored-tenant',
    refreshAccessToken: async () => { refreshCalls += 1; return 'refreshed-token'; },
  });

  const service = createLoginService({ request: client.request, session });
  const result = await service.acceptInvitationForPerson(' account-only-token ', 'invite-1');

  assert.equal(result.status, 'ACCEPTED');
  assert.equal(requests.length, 1);
  assert.equal(requests[0]!.url, '/api/auth/invitations/accept-for-person');
  assert.equal(requests[0]!.headers.Authorization, 'Bearer account-only-token');
  assert.equal(requests[0]!.headers['X-Tenant-Code'], undefined);
  assert.deepEqual(requests[0]!.body, { token: 'invite-1' });
  assert.equal(refreshCalls, 0);
  assert.equal(session.get(), null);
  assert.equal(await storage.getItem('nebula.mobile.token-session'), null);
});

test('CLIENT-02: invitation acceptance fails closed for a non-accepted result', async () => {
  const client = createRequestClient({
    transport: {
      async request() {
        return {
          status: 200,
          headers: {},
          data: { code: '0', data: { id: 'inv-1', tenantId: 'tenant-1', status: 'PENDING' } },
        };
      },
    },
  });

  await assert.rejects(() => acceptInvitationForPerson(client.request, 'account-only-token', 'invite-1'));
});

test('CLIENT-02: invitation acceptance does not retry or refresh the supplied account credential', async () => {
  let requests = 0;
  let refreshCalls = 0;
  const client = createRequestClient({
    transport: {
      async request() {
        requests += 1;
        return { status: 401, headers: {}, data: { code: 'auth.10006', message: 'unauthorized' } };
      },
    },
    refreshAccessToken: async () => { refreshCalls += 1; return 'refreshed-token'; },
  });

  await assert.rejects(() => acceptInvitationForPerson(client.request, 'account-only-token', 'invite-1'));
  assert.equal(requests, 1);
  assert.equal(refreshCalls, 0);
});


test('CLIENT-02: invitation acceptance rejects missing credentials before transport', async () => {
  let requests = 0;
  const client = createRequestClient({
    transport: {
      async request() {
        requests += 1;
        return { status: 200, headers: {}, data: { code: '0', data: { status: 'ACCEPTED' } } };
      },
    },
  });

  await assert.rejects(() => acceptInvitationForPerson(client.request, ' ', 'invite-1'));
  await assert.rejects(() => acceptInvitationForPerson(client.request, 'account-only-token', ' '));
  assert.equal(requests, 0);
});
