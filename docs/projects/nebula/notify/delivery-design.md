---
title: Nebula Notify 选人方案、投递目标与投递历史
tags: [nebula, notify, delivery, design]
---

# Nebula Notify 选人方案、投递目标与投递历史

## 配置职责

- **Auth 选人方案**（`auth_recipient_scheme` / `auth_recipient_scheme_rule`）：以当前租户为边界，对 USER、ROLE、ORG 规则求并集。组织规则可包含后代；解析只返回有效用户并去重，无效或跨租户引用不允许使用。方案可供 Notify 之外的模块复用。
- **Notify 投递目标**（`sys_notify_delivery_target` / `sys_notify_delivery_target_item`）：组合可选的选人方案及其站内信或用户邮件渠道、额外邮箱、群机器人渠道目标。群机器人端点仍在「渠道目标」维护。保存的投递目标不存内联选人规则。
- **通知模板**（`sys_notify_template.delivery_target_id`）：可选一个同租户默认投递目标。租户可覆盖平台模板的内容和默认目标；不继承平台作用域的投递对象。

## 同步发送合同

`POST /api/notify/send`、`INotifyService.sendNotify` 与 Notify Feign 共用 `deliveryTargets` 语义：

1. 列表非空时整体覆盖模板默认目标；省略或传空列表时使用模板默认目标。两边都没有则拒绝。
2. 每个元素要么只引用 `deliveryTargetId`，要么内联 `recipientSchemeId` 或 `recipientRules`（二选一），加上可选的 `userChannels`（仅 SITE、EMAIL）、`additionalEmails`、`webhookTargetIds`。用户渠道必须有受众；额外邮箱和群机器人目标不依赖受众。旧发送字段已删除，不提供转换或兼容层。
3. 模板存在启用的 PUSH 变体时，对已解析的用户额外按用户派生 PUSH 投递；此时内联受众可不选 SITE 或 EMAIL。PUSH 不作为可显式选择的目标；额外邮箱及群机器人不派生 PUSH。设备选择、偏好和测试推送仍走已有流程。
4. 发送前校验整批引用、目标及模板变体，并分别按「用户 ID × 渠道」、额外邮箱、群机器人渠道目标 ID 去重。按用户发送的 EMAIL 与显式邮箱是两类投递，前者参与用户偏好判定，后者不参与。配置无效时不创建批次；缺少用户邮箱等逐条失败写入发送记录，不阻止其他有效投递。

## 投递历史

一次通过校验的同步发送创建一个 `sys_notify_dispatch`，通过可空的 `sys_notify_record.dispatch_id` 关联逐条结果。发送接口仍返回逐条结果列表，每项包含 `dispatchId`。站内信和 PUSH 设备明细沿用 `record_id`；管理端的投递历史不展示站内信已读状态。升级前的历史行不回填、仍可通过已有记录接口和页面查询。

管理端通过 `POST /api/notify/dispatches/page` 分页查看批次、`GET /api/notify/dispatches/{id}` 查看汇总、`POST /api/notify/dispatches/{id}/records/page` 查看记录，使用 `NOTIFY_RECORD_VIEW`。计数按发送记录，不把设备数混入批次总数。

本设计不包含计划发送、队列、重试、取消、投递对账、配置版本或独立的批次人员记录。外部渠道调用仍不提供恰好一次送达保证。

见[接入示例](./usage-guide)及[管理权限](./business-capabilities)。
