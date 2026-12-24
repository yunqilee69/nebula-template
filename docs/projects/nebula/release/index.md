---
title: 发布管理
tags: [java, spring-boot, ci-cd, deployment]
date: 2026-08-19 13:30
---

# 发布管理

本目录沉淀 Nebula 项目对外发布相关的文档：Maven Central 命名空间申请、GPG 签名密钥、发布流水线与验证方法。

## 文档列表

- [变更记录与升级注意](./changelog.md) - 按 Keep a Changelog 维护版本和破坏性变更；旧登录客户端迁移参见[多租户接入指南](../tenant/usage-guide.md)。
- [制品仓库与快照通道](./artifact-repositories.md) - 两条发布通道的分工：日常快照进内网 Nexus，正式版进 Maven Central；含 CI 流水线、消费端接入与排障。
- [发布到 Maven Central 完整流程](./maven-central-publish.md) - 从 `cn.cloudomni` 命名空间申请、GPG 密钥生成与上传，到 `mvn -P release deploy` 发布与消费端验证的完整操作手册。

## 使用建议

发布相关操作分两条通道：日常提交由内网 Jenkins 自动发快照（无需人工介入），只有发正式版才需要看 `maven-central-publish.md`：命名空间（一次性）→ GPG 密钥（一次性）→ settings.xml 凭据（一次性）→ 发布（每次发版）。
