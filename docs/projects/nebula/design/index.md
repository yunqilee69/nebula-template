
# 设计说明

本目录用于沉淀 Nebula 项目的架构设计、分层设计与包组织约定。

## 文档列表

- [Nebula 分层设计](./layered-design.md) - 说明项目在聚合模块、能力模块、接入模式与运行形态上的分层方式。
- [Nebula 包设计](./package-design.md) - 说明模块内包结构、命名方式、对象分布与新增模块时的组织建议。
- [敏感字段落库加密](./crypto.md) - `nebula-base-crypto` 的威胁模型、信封格式、AAD 绑定、密钥轮换与回填方案。
- [服务间内部调用认证](./internal-service-auth.md) - 服务与服务的 HMAC 签名契约：头部、签名串、时间窗、密钥来源、fail-closed、内部端点前缀与网关拦截。
- [多租户实施计划（历史归档）](./multitenancy-plan.md) - 多租户改造的执行步骤与约束；当前行为以 `docs/spec/12-multitenancy.md` 为准。
- [事件观测与审计日志计划](./observability-plan.md) - 事件目录（事件与监听器查看）的实施计划，以及审计日志暂缓处理的待办事项。
- [国际化运行时改造（历史设计稿）](./i18n-runtime.md) - 双层资源模型（基线 + 租户覆写）、i18next 替换和菜单名称多语言。当前业务错误码契约以 `docs/spec/07-exception.md` 为准。
- [国际化运行时改造实施计划（历史归档）](./i18n-runtime-plan.md) - 设计稿的执行版：模块归属、任务清单（B1–B18 / F1–F12 / S1–S4）、波次依赖、风险与验收映射。
