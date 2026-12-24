# Nebula 多租户

本目录说明 Nebula 如何解析租户、用全局个人账号与企业成员关联完成认证，以及如何按租户隔离数据、缓存、异步任务和文件存储。

多租户是跨模块能力，代码主要落在 `nebula-base-*` 与 `nebula-auth`，并联动 `nebula-dict`、`nebula-param`、`nebula-notify`、`nebula-storage`、`nebula-scheduler`、`nebula-audit`、`nebula-event`、`nebula-frontend`、`web`、`mobile` 与 `packages/client-sdk`。

## 文档清单

| 文档 | 说明 |
| --- | --- |
| [模块总览](./overview.md) | 多租户定位、身份模型、核心概念、隔离范围与能力边界 |
| [设计与实现](./design-and-implementation.md) | 租户解析、全局认证与企业成员关联、隔离和租户生命周期 |
| [业务功能](./business-capabilities.md) | 租户管理、全局登录、邀请成员、企业切换和租户 OAuth |
| [使用方式](./usage-guide.md) | 后端与 Web / Mobile 接入、登录接口替换、错误码和上线检查 |
| [配置说明](./configuration.md) | 配置项、网关约束、平台作用域与版本升级边界 |
| [建表与数据模型](./ddl.md) | 新增表、改造表、G/T 分类、唯一键与初始化数据 |

## 推荐阅读顺序

1. 先看 [模块总览](./overview.md)，理解身份与租户隔离的基本概念
2. 再看 [设计与实现](./design-and-implementation.md)，理解请求如何解析租户、登录结果如何判定、隔离如何实现
3. 需要对接时看 [使用方式](./usage-guide.md)
4. 准备开启多租户时看 [配置说明](./configuration.md) 与 [建表与数据模型](./ddl.md)

## 重要前提

- 多租户默认**关闭**：`nebula.tenant.enabled=false`，业务会话固定使用默认租户，仍须校验有效成员关联；租户拦截器仍然生效
- 多租户下，明确登录目标时仅校验该企业；未指定企业时按可用关联返回企业会话、租户选择或受限个人会话
- 平台管理员使用独立控制面登录，不进入业务租户选择；内置 `platformadmin` 不绑定任何租户，单租户模式下没有租户数据可见性，默认租户管理员 `admin` 则只能登录数据平面
