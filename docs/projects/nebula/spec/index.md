---
title: 项目规范
---

# 项目规范

`docs/spec/` 是 Nebula 开发规范与硬性约束的唯一来源。规范内容与代码一起评审、一起演进，为避免站点副本与仓库正文漂移，这里不复制全文，直接给出仓库入口。

> 规范中的「禁止」条目为硬性约束，代码变更必须遵守。规范冲突时，具体规范优先于通用规范，业务模块规范优先于基础模块规范。

## 规范清单

| 序号 | 规范 | 内容 |
| ---: | --- | --- |
| 01 | [架构设计规范](https://github.com/yunqilee69/nebula/blob/master/docs/spec/01-architecture.md) | 模块划分、聚合结构、接入形态与运行模式 |
| 02 | [分层规范](https://github.com/yunqilee69/nebula/blob/master/docs/spec/02-layering.md) | api / core / local / remote / service 的职责边界 |
| 03 | [命名规范](https://github.com/yunqilee69/nebula/blob/master/docs/spec/03-naming.md) | Controller / Service / DAO 的参数对象与后缀约定 |
| 04 | [数据库规范](https://github.com/yunqilee69/nebula/blob/master/docs/spec/04-database.md) | 建表、字段、索引、脚本组织与升级约定 |
| 05 | [接口设计规范](https://github.com/yunqilee69/nebula/blob/master/docs/spec/06-api-design.md) | 分页、响应结构与接口边界 |
| 06 | [异常处理规范](https://github.com/yunqilee69/nebula/blob/master/docs/spec/07-exception.md) | 错误码分段、i18n 与异常转换 |
| 07 | [日志规范](https://github.com/yunqilee69/nebula/blob/master/docs/spec/08-logging.md) | 日志级别、脱敏与链路信息 |
| 08 | [安全规范](https://github.com/yunqilee69/nebula/blob/master/docs/spec/09-security.md) | 权限码、接口面准入、凭据与落库加密 |
| 09 | [配置规范](https://github.com/yunqilee69/nebula/blob/master/docs/spec/10-config.md) | 配置命名空间、层级与默认值 |
| 10 | [开发规范](https://github.com/yunqilee69/nebula/blob/master/docs/spec/11-development.md) | 依赖、测试、构建与交付要求 |
| 11 | [多租户规范](https://github.com/yunqilee69/nebula/blob/master/docs/spec/12-multitenancy.md) | 控制平面、数据平面、租户隔离与平台账号模型 |

## 运行代码规范检查

在主仓或完整模板仓根目录执行下列命令。需要 JDK 21、Maven 3.9、Node.js 22、pnpm、npm 和 Python 3。

```bash
(cd web && pnpm install --frozen-lockfile)
(cd mobile && npm ci)
bash scripts/quality-check.sh
```

Java 规则检查 Spring Controller 的 `Controller` 后缀与 `controller` 包位置（`nebula-auth-oauth2-provider-*` 的第三方登录回调 Controller 豁免包位置规则，见 `03-naming.md` §1.6），并以 Checkstyle 检查生产源码（`src/main/java`）的 Tab、120 字符行宽和通配符导入，测试源码不在自动扫描范围。Web 和移动端使用各自的 ESLint 配置，将 `react-hooks/rules-of-hooks` 与 `react-hooks/exhaustive-deps` 都作为 error 检查；移动端另以 warning 级别报告 `console` 调用。具体规则以 `web/eslint.config.mjs`、`mobile/eslint.config.mjs` 及插件 README 为准。入口会继续执行其余工具，最后汇总退出状态。控制台显示各端结果，`target/nebula-quality/quality-report.json` 记录汇总，报告中的运行目录保留各模块 JSON、ESLint 明细与工具日志。此为静态自动检查子集：出现违规时门禁会明确报告，不代表应忽略，须按规则修复。当前仓库基线已清空行宽和通配符导入违规，新增 error 级违规会在统一报告中标为 `failed`，warning 只计入报告不阻塞；构建/扫描工具错误标为 `tool-error`；无生产源码的模块标为 `EMPTY`，不视为失败。它也不意味着 `docs/spec/` 每项行为/设计要求都已自动化；契约、安全、数据库和集成行为仍需对应测试与代码审查。

Java 检查器由独立的 Maven 插件 JAR 交付，版本随 Nebula 发布。模板仓读取后端的 `nebula.version`，升级此版本即可使用新 Java 规则。Web 和移动端规则及锁文件随模板更新同步。使用开发快照时，Maven settings 需能解析 Nebula 私服中的依赖和插件。

## 相关入口

- 自动化检查规则、覆盖边界与后续计划：[规范与自动化检查覆盖矩阵](./quality-coverage.md)
- 数据库脚本组织与升级方式：[`docs/sql/README.md`](https://github.com/yunqilee69/nebula/blob/master/docs/sql/README.md)
- 文档目录与编写约定：[`docs/README.md`](https://github.com/yunqilee69/nebula/blob/master/docs/README.md)
