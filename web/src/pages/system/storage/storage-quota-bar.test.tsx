import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { NebulaProvider } from '@/providers/nebula-provider';
import { formatQuotaBytes, StorageQuotaBar } from './storage-quota-bar';

function renderBar(quota: { limited: boolean; limitBytes: number; usedBytes: number; reservedBytes: number }) {
  const service = { getQuota: vi.fn().mockResolvedValue(quota) };
  const translate = (key: string) => key;
  render(
    <NebulaProvider>
      <StorageQuotaBar service={service} translate={translate} />
    </NebulaProvider>,
  );
  return service;
}

describe('StorageQuotaBar', () => {
  it('formats byte counts across units', () => {
    expect(formatQuotaBytes(0)).toBe('0 B');
    expect(formatQuotaBytes(512)).toBe('512 B');
    expect(formatQuotaBytes(1536)).toBe('1.5 KB');
    expect(formatQuotaBytes(1024 * 1024 * 3)).toBe('3.0 MB');
  });

  it('shows used, reserved and the unlimited marker when the limit is zero', async () => {
    renderBar({ limited: true, limitBytes: 0, usedBytes: 2048, reservedBytes: 1024 });

    expect(await screen.findByText('storageManage.quota.title')).toBeInTheDocument();
    expect(screen.getByText(/storageManage.quota.used/)).toBeInTheDocument();
    expect(screen.getByText(/storageManage.quota.unlimited/)).toBeInTheDocument();
  });

  it('renders a progress indicator when a limit is configured', async () => {
    renderBar({ limited: true, limitBytes: 1024 * 1024, usedBytes: 512 * 1024, reservedBytes: 0 });

    expect(await screen.findByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
  });

  it('shows the unlimited marker when quota enforcement is disabled', async () => {
    renderBar({ limited: false, limitBytes: 1024 * 1024, usedBytes: 512 * 1024, reservedBytes: 0 });

    expect(await screen.findByText(/storageManage.quota.unlimited/)).toBeInTheDocument();
  });
});
