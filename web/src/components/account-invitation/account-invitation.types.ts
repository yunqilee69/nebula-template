import type { TenantInvitation } from '@/types/auth';

export interface AccountInvitationProps {
  initialToken?: string;
  onAccept?: (token: string) => Promise<TenantInvitation | undefined>;
  onAccepted: () => void;
  onReturn: () => void;
}
