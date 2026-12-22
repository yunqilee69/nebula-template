const authPagePrefixes = ['/login', '/profile/bind-callback', '/register', '/forgot-password', '/invitations/accept', '/redirect'];
const validationOrigin = 'https://login.invalid';

export function normalizeAuthReturnPath(returnPath: string | undefined): string {
  if (!returnPath?.startsWith('/') || returnPath.startsWith('//') || /[\\\s]/.test(returnPath)) return '/';
  try {
    const target = new URL(returnPath, validationOrigin);
    const decodedPath = decodeURIComponent(target.pathname);
    if (target.origin !== validationOrigin || decodedPath.startsWith('//') || decodedPath.includes('\\')) return '/';
    const pathname = new URL(decodedPath, validationOrigin).pathname.toLowerCase();
    if (authPagePrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) return '/';
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return '/';
  }
}

export function getCurrentAuthReturnPath(): string {
  if (typeof window === 'undefined') return '/';
  return normalizeAuthReturnPath(`${window.location.pathname}${window.location.search}${window.location.hash}` || '/');
}

export function createLoginRedirectPath(loginPath: string, returnPath: string): string {
  const separator = loginPath.includes('?') ? '&' : '?';
  return `${loginPath}${separator}redirect=${encodeURIComponent(normalizeAuthReturnPath(returnPath))}`;
}
