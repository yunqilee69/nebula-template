import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { LoginResp, UnifiedLoginResult } from '../types/auth.ts';

test('CLIENT-03: selection responses expose the server ticket and eligible tenant options', () => {
  const response: LoginResp = {
    flowStatus: 'TENANT_SELECTION',
    selectionTicket: 'ticket',
    expiresIn: 300,
    tenants: [{ tenantId: 'tenant-a', code: 'acme', name: 'Acme' }],
  };
  const result: UnifiedLoginResult = {
    flowStatus: 'TENANT_SELECTION',
    selectionTicket: response.selectionTicket!,
    expiresIn: response.expiresIn!,
    tenants: response.tenants!,
  };

  assert.equal(result.flowStatus, 'TENANT_SELECTION');
  if (result.flowStatus === 'TENANT_SELECTION') {
    assert.equal(result.tenants[0]?.code, 'acme');
  }
});
