const DEV_HANDOFF_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function buildPlatformHandoffUrl(baseUrl: string, ticket: string): string | null {
  try {
    const target = new URL(baseUrl);
    const isSecure = target.protocol === 'https:';
    const isLocalDev = target.protocol === 'http:' && DEV_HANDOFF_HOSTS.has(target.hostname.toLowerCase());
    if ((!isSecure && !isLocalDev) || target.username || target.password) return null;
    target.hash = `platform-handoff=${encodeURIComponent(ticket)}`;
    return target.toString();
  } catch {
    return null;
  }
}
