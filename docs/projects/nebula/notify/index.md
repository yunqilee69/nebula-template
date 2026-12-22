---
title: Nebula Notify 模块
date: 2026-10-02 10:00
tags: [nebula, notify, guide]
---

# Nebula Notify 模块

本目录说明 `nebula-notify` 模块定位、既有能力与规划中的投递设计。投递设计文档定义未来 API/数据模型，不表示投递目标、计划 worker、批次历史或 UNKNOWN 运维流程已经实现。

`nebula-notify` 是 Nebula 中台的统一消息中心，收录**公告、通知模板、模板渠道变体、通知类别、站内信、发送记录、订阅偏好、移动推送与设备注册**等能力。

## 文档清单

| 文档 | 说明 |
| --- | --- |
| [模块总览](./overview) | 模块定位与边界、包结构、三种载体、通道模型、模板 + 变体机制、当前不提供的能力 |
| [设计与实现](./design-and-implementation) | 模板/变体/记录三层数据关系、渠道分发、偏好判定优先级、类别数据模型、推送扇出与 APNs 发送器 |
| [投递领域语言](./domain-language) | Auth/Notify 与调用方共用的收件人、投递目标、批次和状态词汇 |
| [投递设计](./delivery-design) | 选人方案、投递目标、覆盖发送、批次/人员/消息/设备明细、计划发送与历史树 |
| [业务功能](./business-capabilities) | 按能力逐条列出能做什么、不能做什么、接口组与权限码 |
| [使用方式](./usage-guide) | 建模板与变体 → 配 HTML → 管类别 → 发通知 → 查记录 → 站内信/公告 → 偏好设置 → 设备注册 |
| [模板语法与变量](./template-reference) | Thymeleaf 语法、15 个内置变量、字段编码约束、各渠道差异、`${key}` 迁移 |
| [配置说明](./configuration) | `nebula.notify.*`、`nebula.template.*`、邮件系统参数、APNs 凭据环境变量 |
| [建表语句](./ddl) | 13 张表的结构、字段与索引 |

## 推荐阅读顺序

1. [模块总览](./overview)
2. [业务功能](./business-capabilities)
3. [使用方式](./usage-guide)
4. [模板语法与变量](./template-reference)
5. [配置说明](./configuration)
6. [设计与实现](./design-and-implementation)
7. [投递设计](./delivery-design)
8. [建表语句](./ddl)
