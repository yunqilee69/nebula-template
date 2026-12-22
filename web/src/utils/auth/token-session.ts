const accessTokenKey = 'nebula-web.access-token';
const refreshTokenKey = 'nebula-web.refresh-token';
const tenantCodeKey = 'nebula-web.tenant-code';
/** 自动登录偏好：local 表示持久登录，session 表示关闭浏览器后失效。 */
const persistenceKey = 'nebula-web.token-persistence';
const sessionIdKey = 'nebula-web.token-session-id';

export type TokenPersistence = 'local' | 'session';

export interface AuthTokenSnapshot {
  accessToken: string | null;
  refreshToken: string | null;
  tenantCode: string | null;
  sessionId: string | null;
}

interface SaveAuthTokensOptions {
  /**
   * 是否持久登录（勾选「自动登录」）。
   *
   * <p>不传时沿用上一次的选择，避免刷新令牌等后台流程把会话级登录悄悄升级为持久登录。</p>
   */
  persist?: boolean;
}

function getLocalStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function getSessionStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function resolvePersistence(persist: boolean | undefined): TokenPersistence {
  if (persist === true) return 'local';
  if (persist === false) return 'session';
  // 偏好存在 localStorage：即使当前是会话级登录，关闭浏览器后仍能记住默认值。
  return getLocalStorage()?.getItem(persistenceKey) === 'session' ? 'session' : 'local';
}

function getWriteStorage(persistence: TokenPersistence): Storage | null {
  return persistence === 'session' ? getSessionStorage() : getLocalStorage();
}

function readToken(key: string): string | null {
  return getSessionStorage()?.getItem(key) ?? getLocalStorage()?.getItem(key) ?? null;
}

export function getStoredAccessToken(): string | null {
  return readToken(accessTokenKey);
}

export function getStoredRefreshToken(): string | null {
  return readToken(refreshTokenKey);
}

export function getStoredTenantCode(): string | null {
  return getLocalStorage()?.getItem(tenantCodeKey) ?? null;
}

export function captureAuthTokenSnapshot(): AuthTokenSnapshot {
  return {
    accessToken: getStoredAccessToken(),
    refreshToken: getStoredRefreshToken(),
    tenantCode: getStoredTenantCode(),
    sessionId: getLocalStorage()?.getItem(sessionIdKey) ?? getSessionStorage()?.getItem(sessionIdKey) ?? null,
  };
}

function createSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object';
}

function getStringField(source: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'string' && value) return value;
  }
  return undefined;
}

function hasSupportedFlowStatus(source: Record<string, unknown>): boolean {
  return source.flowStatus === undefined || source.flowStatus === 'SESSION';
}

function resolveTokenSource(response: unknown): Record<string, unknown> | null {
  if (!isRecord(response)) return null;

  if (isRecord(response.data)) {
    return response.data;
  }

  if (isRecord(response.loginResult)) {
    return response.loginResult;
  }

  return response;
}

export function saveAuthTokens(response: unknown, options: SaveAuthTokensOptions = {}): void {
  const tokenSource = resolveTokenSource(response);
  if (!isRecord(response) || !hasSupportedFlowStatus(response) || !tokenSource || !hasSupportedFlowStatus(tokenSource)) return;

  const accessToken = getStringField(tokenSource, ['accessToken', 'access_token', 'token']);
  const refreshToken = getStringField(tokenSource, ['refreshToken', 'refresh_token']);
  if ((response.flowStatus === 'SESSION' || tokenSource.flowStatus === 'SESSION')
    && (!accessToken?.trim() || !refreshToken?.trim())) return;
  if (!accessToken && !refreshToken) return;

  const persistence = resolvePersistence(options.persist);
  const storage = getWriteStorage(persistence);
  if (!storage) return;
  const otherStorage = persistence === 'session' ? getLocalStorage() : getSessionStorage();

  // 两种存储互斥：切换自动登录选择后旧令牌不能留在另一处，否则读取顺序会读到过期值。
  otherStorage?.removeItem(accessTokenKey);
  otherStorage?.removeItem(refreshTokenKey);
  otherStorage?.removeItem(sessionIdKey);
  // 偏好固定存 localStorage：会话级登录关闭浏览器后令牌失效，但下次仍默认不勾选自动登录。
  getLocalStorage()?.setItem(persistenceKey, persistence);

  if (accessToken) {
    storage.setItem(accessTokenKey, accessToken);
  }

  if (refreshToken) {
    storage.setItem(refreshTokenKey, refreshToken);
  }
  storage.setItem(sessionIdKey, createSessionId());

  const tenantCode = getStringField(tokenSource, ['tenantCode']);
  if (tenantCode) {
    getLocalStorage()?.setItem(tenantCodeKey, tenantCode);
  }
}

export function clearAuthTokens(): void {
  for (const storage of [getLocalStorage(), getSessionStorage()]) {
    if (!storage) continue;
    storage.removeItem(accessTokenKey);
    storage.removeItem(refreshTokenKey);
    storage.removeItem(tenantCodeKey);
    storage.removeItem(sessionIdKey);
  }
  getLocalStorage()?.removeItem(persistenceKey);
}

export function isAuthTokenSnapshotCurrent(snapshot: AuthTokenSnapshot): boolean {
  const current = captureAuthTokenSnapshot();
  return current.accessToken === snapshot.accessToken && current.refreshToken === snapshot.refreshToken
    && current.tenantCode === snapshot.tenantCode && current.sessionId === snapshot.sessionId;
}

export function clearAuthTokensIfCurrent(snapshot: AuthTokenSnapshot): boolean {
  if (!isAuthTokenSnapshotCurrent(snapshot)) return false;
  clearAuthTokens();
  return true;
}
