import {
  AUTH_ENDPOINTS,
  type AcceptPersonInvitationReq,
  type TenantInvitationResp,
} from '../../../packages/client-sdk/index.ts';
import { translate } from '../i18n/index.ts';
import type { RequestConfig } from '../request/types.ts';

type Request = <T>(config: RequestConfig) => Promise<T>;

/** Accept an invitation with the explicitly supplied restricted account credential. */
export async function acceptInvitationForPerson(
  request: Request,
  accountAccessToken: string,
  token: string,
): Promise<TenantInvitationResp> {
  const normalizedAccountAccessToken = accountAccessToken.trim();
  const normalizedInvitationToken = token.trim();
  if (!normalizedAccountAccessToken) throw new Error(translate('mobile.auth.errors.accountCredentialRequired'));
  if (!normalizedInvitationToken) throw new Error(translate('mobile.auth.errors.invitationTokenRequired'));

  const result = await request<TenantInvitationResp>({
    method: 'POST',
    url: AUTH_ENDPOINTS.acceptInvitationForPerson,
    data: { token: normalizedInvitationToken } satisfies AcceptPersonInvitationReq,
    headers: { Authorization: `Bearer ${normalizedAccountAccessToken}` },
    skipAuthorization: true,
    skipAuthRefresh: true,
    skipTenantHeader: true,
  });
  if (result?.status !== 'ACCEPTED') throw new Error(translate('mobile.auth.errors.invitationNotAccepted'));
  return result;
}
