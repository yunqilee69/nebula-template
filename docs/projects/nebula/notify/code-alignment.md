---
title: Notify 与 Auth 代码和文档差异说明
tags: [nebula, notify, auth, alignment]
---

# Notify 与 Auth 代码和文档差异说明

本文记录按当前 `master` 代码核对 `docs/projects/nebula/` 后发现的文档差异、已修订口径，以及代码中明确不提供的能力，便于升级与接入时对照。

## 1. 文档差异与修订

| 位置 | 修订前 | 修订后（与代码一致） |
| --- | --- | --- |
| `notify/overview.md` §1 | 「旧 `/api/notify/send`」「当前无计划发送、取消、retry 或 UNKNOWN review」「legacy 发送记录查询」 | 发送走 `POST /api/notify/send` 与 `deliveryTargets`；批次历史通过 `sys_notify_dispatch` 与 `dispatch_id` 查询；明确不包含计划发送、队列、重试、取消、投递对账 |
| `notify/overview.md` §11 | 「已实现旧接口能力、规划中的投递 API」「13 张表结构」 | 改为已实现的投递目标/批次历史与权限边界，表结构以 `notify/ddl.md` 为准 |
| `notify/index.md` | 「13 张表」 | 通知模块共 16 张表（含投递目标、目标明细、投递批次）；Auth 侧另有 2 张选人方案表；新增本差异说明入口 |
| `notify/ddl.md` §1 | 表清单 13 张、含「本批」旧标签；未发版脚本只列到 `05` | 表清单 16 张并补 `delivery_target_id`、`dispatch_id`、索引；未发版清单补 `06`~`25` 与 `26-notify-delivery-targets.sql` |
| `notify/ddl.md` §6 | 缺少投递目标与批次表 | 补 `sys_notify_delivery_target`、`sys_notify_delivery_target_item`、`sys_notify_dispatch` 及菜单/权限说明 |
| `auth/ddl.md`、`auth/business-capabilities.md` | 未记录选人方案表与接口 | 补 `auth_recipient_scheme`、`auth_recipient_scheme_rule`、`/api/auth/recipient-schemes` 与权限码 |
| `release/changelog.md` | 已记录 `deliveryTargets` 破坏性变更 | 追加 Javadoc 规范补齐、文档差异修订与迁移脚本说明 |

## 2. 代码已实现、旧文档易混淆的口径

- **同步发送合同**：`INotifyService.sendNotify` 与 `POST /api/notify/send` 共用 `deliveryTargets`；非空时覆盖模板默认目标，省略或空列表时使用 `sys_notify_template.delivery_target_id`，两边都无则拒绝。旧字段 `channelTypes`、`receiverUserIds`、`channelTargetIds` 已删除，无兼容层。
- **选人方案**：Auth 侧 `auth_recipient_scheme` / `auth_recipient_scheme_rule` 对 USER、ROLE、ORG 规则求并集，组织规则可含后代；解析只返回有效用户并去重。接口 `/api/auth/recipient-schemes`，权限 `AUTH_RECIPIENT_SCHEME_VIEW` / `AUTH_RECIPIENT_SCHEME_MANAGE`。
- **投递目标**：`sys_notify_delivery_target` / `sys_notify_delivery_target_item` 引用选人方案、用户渠道、额外邮箱与群机器人渠道目标；群机器人端点仍在 `sys_notify_channel_target` 维护，不内联选人规则。
- **投递批次**：一次通过校验的同步发送创建一个 `sys_notify_dispatch`，逐条结果通过 `sys_notify_record.dispatch_id` 关联；批次计数按发送记录，不把设备数混入。历史记录 `dispatch_id` 可为空，升级前数据不回填。
- **迁移脚本**：`docs/sql/unreleased/{mysql,postgresql}/26-notify-delivery-targets.sql` 为选人方案与投递目标的未发版增量脚本，需在执行后使用新发送合同。

## 3. 当前明确不包含的能力

- 计划发送、队列、worker、重试、取消、投递对账、配置版本或独立批次人员记录。
- WebSocket / SSE：站内信与公告仍通过轮询接口获取。
- Android / 鸿蒙推送发送器：当前仅实现 iOS（APNs），`GET /api/frontend/init` 的 `push.vendors` 如实反映可用发送器。
- 外部渠道恰好一次送达保证：群机器人、邮件与推送依赖外部服务，发送记录反映本次投递尝试及结果。
