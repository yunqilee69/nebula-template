const LOGIN_SELECTION_KEY = 'nebula-web.login-tenant-selection';

/** 只恢复当前标签页在统一登录流程中明确选择的目标，不读取业务租户缓存。 */
export function getLoginTenantSelection(): string | undefined {
  try {
    return window.sessionStorage.getItem(LOGIN_SELECTION_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

export function setLoginTenantSelection(tenantCode?: string): void {
  try {
    if (tenantCode) window.sessionStorage.setItem(LOGIN_SELECTION_KEY, tenantCode);
    else window.sessionStorage.removeItem(LOGIN_SELECTION_KEY);
  } catch {
    // 禁用存储时仅保留当前页面的选择。
  }
}
