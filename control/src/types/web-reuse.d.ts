/**
 * 数据平面（web/）页面复用声明。
 *
 * <p>这些模块在运行时由 Vite 的 `nebula-web-source-alias` 插件解析到 `web/src`；
 * 类型检查由 web 自己的 typecheck 保证，control 侧用声明挡住跨工程源码解析。</p>
 */
declare module '@web/pages/system/config/dict' {
  export const DictManagementPage: (props: { service?: unknown; defaultPageSize?: number }) => JSX.Element;
}

declare module '@web/pages/system/config/param' {
  export const ParamManagementPage: (props: { service?: unknown }) => JSX.Element;
}
