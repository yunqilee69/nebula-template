import type { TenantInvitation } from '@/types/auth';

export function confirmsInvitationJoin(invitation: TenantInvitation | undefined): boolean {
  if (!invitation?.id || !invitation.tenantId) return false;
  // The acceptance endpoint updates acceptedAt and usedCount for a successful join,
  // but leaves the invitation pending while it has uses left.
  return invitation.status === 'ACCEPTED' || (
    invitation.status === 'PENDING'
    && typeof invitation.acceptedAt === 'string'
    && Boolean(invitation.acceptedAt.trim())
    && typeof invitation.usedCount === 'number'
    && Number.isInteger(invitation.usedCount)
    && invitation.usedCount > 0
  );
}
