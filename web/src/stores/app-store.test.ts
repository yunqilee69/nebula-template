import { beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from './app-store';

describe('sidebar preference scopes', () => {
  beforeEach(() => localStorage.clear());

  it('restores each scope without overriding a manual collapse choice', () => {
    useAppStore.getState().activateSiderScope('user-a:tenant-1', true);
    expect(useAppStore.getState().siderCollapsed).toBe(true);
    useAppStore.getState().setSiderCollapsed(false);
    useAppStore.getState().activateSiderScope('user-b:tenant-2', true);
    expect(useAppStore.getState().siderCollapsed).toBe(true);
    useAppStore.getState().activateSiderScope('user-a:tenant-1', false);
    expect(useAppStore.getState().siderCollapsed).toBe(false);
  });

  it('forces collapsed preference even when the scope had persisted expanded state', () => {
    useAppStore.getState().setSiderPreference('user-a:tenant-1', false);
    useAppStore.getState().setSiderPreference('user-a:tenant-1', true);

    expect(useAppStore.getState().siderCollapsed).toBe(true);
    expect(localStorage.getItem('nebula-sidebar:user-a:tenant-1')).toBe('true');
  });
});
