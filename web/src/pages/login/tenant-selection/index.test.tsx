import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuthService } from '@/api/auth';
import { NebulaProvider } from '@/providers/nebula-provider';
import { saveAuthTokens } from '@/utils/auth/token-session';
import { TenantSelectionPage } from './index';

vi.mock('@/utils/auth/token-session', () => ({
  saveAuthTokens: vi.fn(),
  getStoredAccessToken: vi.fn(() => null),
  getStoredRefreshToken: vi.fn(() => null),
  clearAuthTokens: vi.fn(),
}));

function renderTenantSelection(authService: Partial<AuthService>, initialEntry = '/login/tenant-selection') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <NebulaProvider loginBadge={{ authService: authService as AuthService }}>
        <Routes>
          <Route path="/login/tenant-selection" element={<TenantSelectionPage />} />
          <Route path="/login/unified" element={<div>Unified login</div>} />
          <Route path="/reports" element={<div>Reports destination</div>} />
          <Route path="/" element={<div>Home destination</div>} />
        </Routes>
      </NebulaProvider>
    </MemoryRouter>,
  );
}

afterEach(() => {
  window.history.replaceState(null, '', '/');
  vi.clearAllMocks();
});

describe('TenantSelectionPage', () => {
  it('rejects a handoff fragment returnPath that is not a local path', async () => {
    window.history.replaceState(window.history.state, '', '/login/tenant-selection#selectionTicket=ticket&tenantId=tenant-1&returnPath=https%3A%2F%2Fevil.example');
    const user = userEvent.setup();
    const continueTenantSelection = vi.fn().mockResolvedValue({ flowStatus: 'SESSION', accessToken: 'tenant-access' });
    const getCurrentUser = vi.fn().mockResolvedValue({ id: 'person-1', nickname: 'Alice', roleCodeList: [], permissionCodeList: [] });

    renderTenantSelection({ continueTenantSelection, getCurrentUser });

    expect(screen.getByRole('button', { name: '确认并进入企业' })).toBeInTheDocument();
    expect(continueTenantSelection).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: '确认并进入企业' }));
    await waitFor(() => expect(continueTenantSelection).toHaveBeenCalledWith({ selectionTicket: 'ticket', tenantId: 'tenant-1' }));
    expect(await screen.findByText('Home destination')).toBeInTheDocument();
  });

  it('clears the handoff fragment before exchange and returns to the local destination', async () => {
    window.history.replaceState(null, '', '/login/tenant-selection#selectionTicket=ticket&tenantId=tenant-1&returnPath=%2Freports');
    const user = userEvent.setup();
    const continueTenantSelection = vi.fn(async () => {
      expect(window.location.hash).toBe('');
      return { flowStatus: 'SESSION' as const, accessToken: 'tenant-access' };
    });
    const getCurrentUser = vi.fn().mockResolvedValue({ id: 'person-1', nickname: 'Alice', roleCodeList: [], permissionCodeList: [] });

    renderTenantSelection({ continueTenantSelection, getCurrentUser });

    expect(window.location.hash).toBe('');
    expect(continueTenantSelection).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('可能替换当前登录状态');
    await user.click(screen.getByRole('button', { name: '确认并进入企业' }));
    expect(await screen.findByText('Reports destination')).toBeInTheDocument();
    expect(continueTenantSelection).toHaveBeenCalledOnce();
  });

  it('shows an expired-selection message when navigation state is absent', () => {
    renderTenantSelection({});

    expect(screen.getByRole('alert')).toHaveTextContent('企业选择已失效');
    expect(saveAuthTokens).not.toHaveBeenCalled();
  });
});
