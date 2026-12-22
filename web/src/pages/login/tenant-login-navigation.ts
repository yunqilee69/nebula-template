/**
 * 跳转到后端生成的企业专属登录页。测试通过 mock 此模块断言目标地址。
 */
export function redirectToTenantLogin(loginUrl: string): void {
  window.location.assign(loginUrl);
}
