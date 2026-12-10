/**
 * `common.*` 覆写的影响面。
 *
 * <p>`common` 是跨模块共享词条，改一条会影响所有引用处（例如把「删除」改成「移除」）。
 * 管理层必须在编辑前提示，并尽量列出实际受影响的模块，避免客户改完一个按钮后发现全站都变了。
 * 映射按调用点人工核对维护；未收录的 key 退回「全站所有模块」，宁可提示范围大，也不漏提示。</p>
 */
const COMMON_KEY_IMPACT: Readonly<Record<string, readonly string[]>> = {
  'common.actions.confirm': ['定时任务', '存储管理', '个人资料', '用户选择', '组织选择'],
  'common.actions.cancel': ['定时任务', '存储管理', '个人资料', '在线用户', '用户选择', '组织选择'],
  'common.pagination.total': ['图标选择', '用户选择', '组织选择'],
  'common.notProvided': ['在线用户', '登录日志'],
  'common.iconPicker.title': ['图标选择（菜单、按钮等全部图标入口）'],
  'common.iconPicker.searchPlaceholder': ['图标选择（菜单、按钮等全部图标入口）'],
  'common.iconPicker.inputPlaceholder': ['图标选择（菜单、按钮等全部图标入口）'],
  'common.iconPicker.empty': ['图标选择（菜单、按钮等全部图标入口）'],
  'common.iconPicker.triggerAriaLabel': ['图标选择（菜单、按钮等全部图标入口）'],
  'common.tooltip.clientTypeSource': ['在线用户', '登录日志'],
  'common.tooltip.userAgent': ['在线用户', '登录日志'],
  'common.empty.noModules': ['全局空态'],
};

const ALL_MODULES_LABEL = '全站所有模块';

/** 只对 `common.*` 返回影响面；其它 namespace 返回 null，不打扰用户。 */
export function getCommonKeyImpact(messageKey: string): readonly string[] | null {
  if (!messageKey.startsWith('common.')) return null;
  return COMMON_KEY_IMPACT[messageKey] ?? [ALL_MODULES_LABEL];
}

export function isCommonMessageKey(messageKey: string): boolean {
  return messageKey.startsWith('common.');
}