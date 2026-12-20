import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  capturePlatformHandoffFromLocation,
  claimPlatformHandoffTicket,
  getCapturedPlatformHandoffTicket,
} from './platform-handoff';

describe('platform handoff ticket capture', () => {
  const ticket = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState({}, '', '/login');
  });

  it('preserves an existing session and refuses to auto-replace it with a handoff', () => {
    window.history.replaceState({}, '', `/login#platform-handoff=${ticket}`);
    localStorage.setItem('nebula-control.access-token', 'stale-access');

    capturePlatformHandoffFromLocation();

    expect(window.location.hash).toBe('');
    expect(localStorage.getItem('nebula-control.access-token')).toBe('stale-access');
    expect(getCapturedPlatformHandoffTicket()).toBe(ticket);
    expect(claimPlatformHandoffTicket(ticket)).toBe(true);
    expect(getCapturedPlatformHandoffTicket()).toBeNull();
  });

  it('ignores malformed handoff tickets without clearing an existing session', () => {
    window.history.replaceState({}, '', '/login#platform-handoff=not-a-ticket');
    localStorage.setItem('nebula-control.access-token', 'existing-access');

    capturePlatformHandoffFromLocation();

    expect(window.location.hash).toBe('');
    expect(localStorage.getItem('nebula-control.access-token')).toBe('existing-access');
    expect(getCapturedPlatformHandoffTicket()).toBeNull();
  });

  it('does not recapture a consumed ticket after the fragment was removed', () => {
    window.history.replaceState({}, '', `/login#platform-handoff=${ticket}`);
    capturePlatformHandoffFromLocation();
    expect(claimPlatformHandoffTicket(ticket)).toBe(true);

    capturePlatformHandoffFromLocation();

    expect(getCapturedPlatformHandoffTicket()).toBeNull();
  });

  it('does not make a consumed ticket available again after a module reload', async () => {
    window.history.replaceState({}, '', `/login#platform-handoff=${ticket}`);
    capturePlatformHandoffFromLocation();
    expect(claimPlatformHandoffTicket(ticket)).toBe(true);
    vi.resetModules();

    const reloadedHandoff = await import('./platform-handoff');
    reloadedHandoff.capturePlatformHandoffFromLocation();

    expect(window.location.hash).toBe('');
    expect(reloadedHandoff.getCapturedPlatformHandoffTicket()).toBeNull();
  });
});
