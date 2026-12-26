import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { HeaderUserMenu } from './header-user-menu';
import { useAuthStore } from '@/stores/auth-store';
import { useThemeStore } from '@/stores/theme-store';
import { frontendPreferencesService } from '@/services/preferences';

vi.mock('@/services/preferences', () => ({ frontendPreferencesService: { getPreferences: vi.fn(), updatePreferences: vi.fn(), getThemes: vi.fn() } }));
vi.mock('@/providers/login-badge-provider', () => ({ useNebulaLoginBadge: () => ({ loginPath: '/login', authService: undefined }) }));
vi.mock('@/hooks/use-nebula-i18n', () => ({ useNebulaI18n: () => ({ locale: 'zh-CN', setLocale: vi.fn(), t: (key: string) => key.split('.').at(-1) }) }));

describe('HeaderUserMenu preferences', () => {
  beforeEach(() => {
    localStorage.clear();
    useAuthStore.getState().setUser({ id: 'prefs-user', name: 'Ada', roles: [], permissions: [] });
    useThemeStore.setState({ mode: 'light', compactMode: false });
    vi.clearAllMocks();
  });

  it('does not carry local theme choices into a tenant without saved preferences', () => {
    render(<MemoryRouter><HeaderUserMenu onOpenProfile={() => undefined} /></MemoryRouter>);

    act(() => {
      useThemeStore.getState().setMode('dark');
      useThemeStore.getState().setCompactMode(true);
    });
    act(() => {
      useAuthStore.getState().setUser({ id: 'prefs-user', tenantCode: 'other', name: 'Ada', roles: [], permissions: [] });
    });
    expect(useThemeStore.getState()).toMatchObject({ mode: 'light', compactMode: false });

    act(() => {
      useAuthStore.getState().setUser({ id: 'prefs-user', name: 'Ada', roles: [], permissions: [] });
    });
    expect(useThemeStore.getState()).toMatchObject({ mode: 'dark', compactMode: true });
  });

  it('offers theme mode, navigation and sidebar draft controls', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><HeaderUserMenu onOpenProfile={() => undefined} /></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: 'Ada' }));
    await user.click(screen.getByRole('menuitem', { name: 'preferences' }));

    expect(screen.getByRole('radio', { name: /system/i })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /sideNavigation/i })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /doubleSidebar/i })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: /compactLabel/i })).toBeInTheDocument();
    expect(frontendPreferencesService.updatePreferences).not.toHaveBeenCalled();
  });
});
