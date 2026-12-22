import type { LoginResp } from '@/types/auth';

export function hasLoginTokenPair(result: LoginResp): boolean {
  return typeof result.accessToken === 'string' && Boolean(result.accessToken.trim())
    && typeof result.refreshToken === 'string' && Boolean(result.refreshToken.trim());
}

export function isBusinessLoginResult(result: LoginResp, requireTaggedSession: boolean): boolean {
  if (result.flowStatus === 'SESSION') return hasLoginTokenPair(result);
  return !requireTaggedSession && result.flowStatus === undefined;
}
