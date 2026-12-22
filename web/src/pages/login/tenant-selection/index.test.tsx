import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, type To } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuthService } from '@/api/auth';
import { NebulaProvider } from '@/providers/nebula-provider';
import { saveAuthTokens } from '@/utils/auth/token-session';
import { beginTenantSelection } from '@/utils/auth/tenant-selection';
import { TenantSelectionPage } from './index';

vi.mock('@/utils/auth/token-session', () => ({
  saveAuthTokens: vi.fn(),
  getStoredAccessToken: vi.fn(() => null),
  getStoredRefreshToken: vi.fn(() => null),
  clearAuthTokens: vi.fn(),
}));

function renderTenantSelection(authService: Partial<AuthService>, initialEntry: To | { pathname: string; state: unknown } = '/login/tenant-selection') {
  const page = (nextAuthService: Partial<AuthService>) => (
    <MemoryRouter initialEntries={[initialEntry]}>
      <NebulaProvider loginBadge={{ authService: nextAuthService as AuthService }}>
        <Routes>
          <Route path="/login/tenant-selection" element={<TenantSelectionPage />} />
          <Route path="/login" element={<div>Login page</div>} />
          <Route path="/reports" element={<div>Reports destination</div>} />
          <Route path="/" element={<div>Home destination</div>} />
        </Routes>
      </NebulaProvider>
    </MemoryRouter>
  );
  const view = render(page(authService));
  return {
    ...view,
    replaceAuthService: (nextAuthService: Partial<AuthService>) => view.rerender(page(nextAuthService)),
  };
}

afterEach(() => {
  window.history.replaceState(null, '', '/');
  vi.clearAllMocks();
});

describe('TenantSelectionPage', () => {
  it('does not exchange a ticket received in a legacy URL fragment', async () => {
    window.history.replaceState(window.history.state, '', '/login/tenant-selection#selectionTicket=ticket&tenantId=tenant-1&returnPath=https%3A%2F%2Fevil.example');
    const continueTenantSelection = vi.fn();

    renderTenantSelection({ continueTenantSelection });

    expect(screen.getByRole('alert')).toHaveTextContent('企业选择已失效');
    expect(window.location.hash).toBe('');
    expect(continueTenantSelection).not.toHaveBeenCalled();
  });

  it('exchanges the in-memory ticket on this host even if a primary domain is supplied', async () => {
    const user = userEvent.setup();
    const session = { flowStatus: 'SESSION' as const, accessToken: 'tenant-access', refreshToken: 'tenant-refresh', tenantCode: 'acme' };
    const continueTenantSelection = vi.fn().mockResolvedValue(session);
    const getCurrentUser = vi.fn().mockResolvedValue({ id: 'person-1', nickname: 'Alice', roleCodeList: [], permissionCodeList: [] });
    const key = beginTenantSelection({ flowStatus: 'TENANT_SELECTION', selectionTicket: 'ticket', expiresIn: 30,
      tenants: [{ tenantId: 'tenant-1', code: 'acme', name: 'Acme', primaryDomain: 'acme.example.com' }],
    }, '/reports', false);

    renderTenantSelection({ continueTenantSelection, getCurrentUser }, { pathname: '/login/tenant-selection', state: { key } });

    expect(continueTenantSelection).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /Acme/ }));
    await waitFor(() => expect(continueTenantSelection).toHaveBeenCalledWith({ selectionTicket: 'ticket', tenantId: 'tenant-1' }));
    expect(await screen.findByText('Reports destination')).toBeInTheDocument();
    expect(saveAuthTokens).toHaveBeenCalledWith(session, { persist: false });
  });

  it('ignores a late exchange result after the auth service is replaced', async () => {
    const user = userEvent.setup();
    let resolveExchange: ((value: { flowStatus: 'SESSION'; accessToken: string; refreshToken: string; tenantCode: string }) => void) | undefined;
    const continueTenantSelection = vi.fn(() => new Promise<{ flowStatus: 'SESSION'; accessToken: string; refreshToken: string; tenantCode: string }>((resolve) => {
      resolveExchange = resolve;
    }));
    const key = beginTenantSelection({ flowStatus: 'TENANT_SELECTION', selectionTicket: 'ticket', expiresIn: 30,
      tenants: [{ tenantId: 'tenant-1', code: 'acme', name: 'Acme' }],
    }, '/reports', true);
    const view = renderTenantSelection({ continueTenantSelection }, { pathname: '/login/tenant-selection', state: { key } });

    await user.click(screen.getByRole('button', { name: /Acme/ }));
    view.replaceAuthService({ continueTenantSelection: vi.fn() });
    resolveExchange?.({ flowStatus: 'SESSION', accessToken: 'stale-access', refreshToken: 'stale-refresh', tenantCode: 'acme' });

    await waitFor(() => expect(continueTenantSelection).toHaveBeenCalledOnce());
    expect(saveAuthTokens).not.toHaveBeenCalled();
    expect(screen.queryByText('Reports destination')).not.toBeInTheDocument();
  });

  it('does not let an old exchange overwrite a newer exchange for the same tenant', async () => {
    const user = userEvent.setup();
    let resolveOldExchange: ((value: { flowStatus: 'SESSION'; accessToken: string; refreshToken: string; tenantCode: string }) => void) | undefined;
    const oldContinueTenantSelection = vi.fn(() => new Promise<{ flowStatus: 'SESSION'; accessToken: string; refreshToken: string; tenantCode: string }>((resolve) => {
      resolveOldExchange = resolve;
    }));
    const newSession = { flowStatus: 'SESSION' as const, accessToken: 'new-access', refreshToken: 'new-refresh', tenantCode: 'acme' };
    const newContinueTenantSelection = vi.fn().mockResolvedValue(newSession);
    const getCurrentUser = vi.fn().mockResolvedValue({ id: 'person-1', nickname: 'Alice', roleCodeList: [], permissionCodeList: [] });
    const key = beginTenantSelection({ flowStatus: 'TENANT_SELECTION', selectionTicket: 'ticket', expiresIn: 30,
      tenants: [{ tenantId: 'tenant-1', code: 'acme', name: 'Acme' }],
    }, '/reports', true);
    const view = renderTenantSelection({ continueTenantSelection: oldContinueTenantSelection, getCurrentUser }, { pathname: '/login/tenant-selection', state: { key } });

    await user.click(screen.getByRole('button', { name: /Acme/ }));
    view.replaceAuthService({ continueTenantSelection: newContinueTenantSelection, getCurrentUser });
    await user.click(screen.getByRole('button', { name: /Acme/ }));
    await waitFor(() => expect(newContinueTenantSelection).toHaveBeenCalledOnce());
    resolveOldExchange?.({ flowStatus: 'SESSION', accessToken: 'old-access', refreshToken: 'old-refresh', tenantCode: 'acme' });

    await waitFor(() => expect(screen.getByText('Reports destination')).toBeInTheDocument());
    expect(saveAuthTokens).toHaveBeenCalledOnce();
    expect(saveAuthTokens).toHaveBeenCalledWith(newSession, { persist: true });
  });

  it('shows an expired-selection message when navigation state is absent', () => {
    renderTenantSelection({});

    expect(screen.getByRole('alert')).toHaveTextContent('企业选择已失效');
    expect(saveAuthTokens).not.toHaveBeenCalled();
  });
});
