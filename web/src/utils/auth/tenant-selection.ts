import type { LoginResp, UnifiedLoginTenant } from '@/types/auth';

export interface PendingTenantSelection {
  selectionTicket: string;
  tenants: UnifiedLoginTenant[];
  returnPath: string;
  persist: boolean;
  expiresAt: number;
}

let pending: { key: string; selection: PendingTenantSelection } | undefined;

/** Router history contains only an opaque lookup key, never the exchange ticket. */
export function beginTenantSelection(result: LoginResp, returnPath: string, persist: boolean): string | undefined {
  if (typeof result.selectionTicket !== 'string' || !result.selectionTicket.trim() || !Array.isArray(result.tenants)
    || !result.tenants.length || !result.tenants.every((tenant) => tenant && typeof tenant.tenantId === 'string'
      && tenant.tenantId && typeof tenant.code === 'string' && tenant.code && typeof tenant.name === 'string')
    || !result.expiresIn || !Number.isFinite(result.expiresIn) || result.expiresIn <= 0) return undefined;
  const key = window.crypto.randomUUID();
  pending = { key, selection: {
    selectionTicket: result.selectionTicket,
    tenants: result.tenants,
    returnPath,
    persist,
    expiresAt: Date.now() + result.expiresIn * 1000,
  } };
  return key;
}

export function readTenantSelection(key: unknown): PendingTenantSelection | undefined {
  return pending?.key === key && pending && pending.selection.expiresAt > Date.now() ? pending.selection : undefined;
}

export function clearTenantSelection(key: unknown): void {
  if (pending?.key === key) pending = undefined;
}
