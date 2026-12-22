import type { AuthService } from '@/api/auth';
import { rememberGitHubLoginAttempt } from '@/utils/auth/github-poll-token';
import { getCurrentAuthReturnPath } from './auth-return-path';

export type OAuthRedirectProvider = 'github' | 'oidc';
export type OAuthRedirectScope = 'PLATFORM' | 'ENTERPRISE';

export { getCurrentAuthReturnPath as getCurrentReturnPath };

function assertNever(value: never): never {
  throw new Error(`Unsupported OAuth redirect provider: ${value}`);
}

export function getOAuthPrepareData(
  authService: AuthService,
  tenantCode?: string,
  returnPath?: string,
  scope: OAuthRedirectScope = 'PLATFORM',
) {
  return {
    redirectAfterLogin: returnPath ?? getCurrentAuthReturnPath(),
    ...(authService.unifiedCredentials ? { scope } : {}),
    ...(tenantCode ? { tenantCode } : {}),
  };
}

export async function prepareOAuthRedirect(
  provider: OAuthRedirectProvider,
  authService: AuthService,
  options: {
    tenantCode?: string;
    returnPath?: string;
    scope?: OAuthRedirectScope;
    persist?: boolean;
    isCurrent?: () => boolean;
  } = {},
): Promise<string> {
  const { tenantCode, returnPath, scope = 'PLATFORM', persist = true, isCurrent = () => true } = options;
  const data = provider === 'oidc'
    ? { redirectAfterLogin: returnPath ?? getCurrentAuthReturnPath(), scope: 'ENTERPRISE' as const, ...(tenantCode ? { tenantCode } : {}) }
    : getOAuthPrepareData(authService, tenantCode, returnPath, scope);
  switch (provider) {
    case 'github': {
      const result = await authService.prepareGitHubRedirect(data);
      if (authService.unifiedCredentials && isCurrent()) {
        if (!result.loginId || !result.pollToken) throw new Error('Missing GitHub polling credentials');
        rememberGitHubLoginAttempt(result.loginId, { pollToken: result.pollToken, persist, tenantCode });
      }
      return result.authorizeUrl;
    }
    case 'oidc': {
      if (!authService.prepareOidcRedirect) throw new Error('Enterprise OIDC login is unavailable');
      const result = await authService.prepareOidcRedirect(data);
      if (isCurrent()) {
        if (!result.loginId || !result.pollToken) throw new Error('Missing OIDC polling credentials');
        rememberGitHubLoginAttempt(result.loginId, { pollToken: result.pollToken, persist, tenantCode });
      }
      return result.authorizeUrl;
    }
    default:
      return assertNever(provider);
  }
}
