import { beforeEach, describe, expect, it } from 'vitest';
import { discardLegacyPlatformHandoffFragment } from './platform-handoff';

describe('legacy platform handoff link cleanup', () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState({}, '', '/login');
  });

  it('drops even malformed handoff fragments without clearing an existing session', () => {
    window.history.replaceState({ page: 'home' }, '', '/?source=legacy#platform-handoff=%E0%A4');
    localStorage.setItem('nebula-control.access-token', 'existing-access');

    discardLegacyPlatformHandoffFragment();

    expect(window.location.pathname).toBe('/');
    expect(window.location.search).toBe('?source=legacy');
    expect(window.location.hash).toBe('');
    expect(window.history.state).toEqual({ page: 'home' });
    expect(localStorage.getItem('nebula-control.access-token')).toBe('existing-access');
  });

  it('leaves non-handoff links intact', () => {
    window.history.replaceState({}, '', '/login#help');
    discardLegacyPlatformHandoffFragment();

    expect(window.location.hash).toBe('#help');
  });
});
