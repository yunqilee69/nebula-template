import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { TenantInvitation } from '@/types/auth';
import { AccountInvitation } from './index';

describe('AccountInvitation', () => {
  it('prefills a token handed off in router memory without exposing it as text', () => {
    render(<AccountInvitation initialToken="controlled-invitation-token" onAccept={vi.fn()} onAccepted={vi.fn()} onReturn={vi.fn()} />);

    expect(screen.getByLabelText('邀请令牌')).toHaveValue('controlled-invitation-token');
    expect(screen.getByLabelText('邀请令牌')).toHaveAttribute('type', 'password');
    expect(screen.queryByText('controlled-invitation-token')).not.toBeInTheDocument();
  });

  it('shows an unavailable message when no acceptance handler is provided', () => {
    render(<AccountInvitation onAccepted={vi.fn()} onReturn={vi.fn()} />);

    expect(screen.getByText('当前客户端不支持接受企业邀请。')).toBeInTheDocument();
    expect(screen.queryByLabelText('邀请令牌')).not.toBeInTheDocument();
  });

  it('submits only once while acceptance is pending', async () => {
    const user = userEvent.setup();
    const onAccept = vi.fn(() => new Promise<TenantInvitation | undefined>(() => undefined));
    render(<AccountInvitation onAccept={onAccept} onAccepted={vi.fn()} onReturn={vi.fn()} />);

    await user.type(screen.getByLabelText('邀请令牌'), 'invitation-token');
    const form = screen.getByLabelText('邀请令牌').closest('form');
    expect(form).not.toBeNull();
    await user.click(screen.getByRole('button', { name: /接受邀请/ }));
    fireEvent.submit(form!);
    fireEvent.submit(form!);

    expect(onAccept).toHaveBeenCalledOnce();
    expect(onAccept).toHaveBeenCalledWith('invitation-token');
    expect(screen.getByLabelText('邀请令牌')).toBeDisabled();
  });

  it('keeps an accepted invitation successful if local completion notification throws', async () => {
    const user = userEvent.setup();
    const onAccept = vi.fn().mockResolvedValue({ id: 'invite-1', tenantId: 'tenant-1', status: 'ACCEPTED' });
    render(<AccountInvitation onAccept={onAccept} onAccepted={() => { throw new Error('local callback failed'); }} onReturn={vi.fn()} />);

    await user.type(screen.getByLabelText('邀请令牌'), 'invitation-token');
    await user.click(screen.getByRole('button', { name: /接受邀请/ }));

    expect(await screen.findByText('邀请已接受')).toBeInTheDocument();
    expect(screen.queryByText('无法接受邀请')).not.toBeInTheDocument();
  });

  it('confirms the join without requiring the invitation to be exhausted', async () => {
    const user = userEvent.setup();
    const onAccept = vi.fn().mockResolvedValue({
      id: 'invite-1', tenantId: 'tenant-1', status: 'PENDING',
      acceptedAt: '2026-01-01T10:00:00', usedCount: 1, maxUses: 3,
    });
    const onAccepted = vi.fn();
    render(<AccountInvitation initialToken="AB12CD34" onAccept={onAccept} onAccepted={onAccepted} onReturn={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: /接受邀请/ }));

    expect(await screen.findByText('邀请已接受')).toBeInTheDocument();
    expect(onAccepted).toHaveBeenCalledOnce();
  });
});
