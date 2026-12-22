import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AUTH_ENDPOINTS } from '../endpoints.ts';
import type { AcceptPersonInvitationReq, TenantInvitationResp } from '../types/auth.ts';

test('CLIENT-02: SDK invitation contract exposes the ACCOUNT_ONLY acceptance endpoint', () => {
  assert.equal(AUTH_ENDPOINTS.acceptInvitationForPerson, '/api/auth/invitations/accept-for-person');

  const request: AcceptPersonInvitationReq = { token: 'invitation-token' };
  const response: TenantInvitationResp = {
    id: 'invitation-1',
    tenantId: 'tenant-1',
    status: 'ACCEPTED',
  };

  assert.equal(request.token, 'invitation-token');
  assert.equal(response.status, 'ACCEPTED');
});
