const pollTokenPrefix = 'nebula-web.github-poll:';

interface GitHubLoginAttempt {
  pollToken: string;
  persist: boolean;
  tenantCode?: string;
}

export function rememberGitHubLoginAttempt(loginId: string, attempt: GitHubLoginAttempt): void {
  // Only one unified GitHub login may be resumed per tab. The provider redirect leaves the SPA.
  for (let index = sessionStorage.length - 1; index >= 0; index -= 1) {
    const key = sessionStorage.key(index);
    if (key?.startsWith(pollTokenPrefix)) sessionStorage.removeItem(key);
  }
  sessionStorage.setItem(`${pollTokenPrefix}${loginId}`, JSON.stringify(attempt));
}

export function readGitHubLoginAttempt(loginId: string): GitHubLoginAttempt | null {
  try {
    const stored = sessionStorage.getItem(`${pollTokenPrefix}${loginId}`);
    if (!stored) return null;
    const value = JSON.parse(stored) as Partial<GitHubLoginAttempt> | null;
    return value && typeof value.pollToken === 'string' && value.pollToken && typeof value.persist === 'boolean'
      && (value.tenantCode === undefined || typeof value.tenantCode === 'string') ? value as GitHubLoginAttempt : null;
  } catch {
    return null;
  }
}

export function clearGitHubLoginAttempt(loginId: string): void {
  try {
    sessionStorage.removeItem(`${pollTokenPrefix}${loginId}`);
  } catch {
    // Storage may have become unavailable after starting login.
  }
}
