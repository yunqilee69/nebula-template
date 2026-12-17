---
title: 规范与自动化检查覆盖矩阵
---

# 规范与自动化检查覆盖矩阵

`docs/spec/` 是规范正文；本页只说明当前质量门禁能证明什么，避免把一次 `PASS` 误解为全部规范已实现。行为、数据安全和运行时隔离必须继续由测试与代码审查证明。

## 当前自动化检查

| 检查 | 规则标识 | 当前覆盖范围 |
|---|---|---|
| Java ArchUnit | `CONTROLLER_SUFFIX`、`CONTROLLER_PACKAGE` | 已编译生产类中的 Spring `@Controller` / `@RestController`（含元注解），检查 `Controller` 后缀和 `controller` 包段；Advice 类排除；`nebula-auth-oauth2-provider-*` 默认豁免包段检查（后缀仍检查），见 `03-naming.md` §1.6 |
| Java Checkstyle | `TAB_CHARACTER` | `src/main/java` 禁止 Tab |
| Java Checkstyle | `LINE_LENGTH` | `src/main/java` 每行最多 120 字符，包含 package/import 行 |
| Java Checkstyle | `AVOID_STAR_IMPORT` | `src/main/java` 禁止通配符导入 |
| Web ESLint | `react-hooks/rules-of-hooks`、`react-hooks/exhaustive-deps` | `web/src/**/*.{ts,tsx}` 的 Hooks 调用位置和依赖数组完整性 |
| Mobile ESLint | `react-hooks/rules-of-hooks`、`react-hooks/exhaustive-deps`、`no-console`（warning） | `mobile/src/**/*.{ts,tsx}` 的 Hooks 调用位置、依赖数组完整性与 `console` 调用；`no-console` 仅为 warning，诊断 logger 有明确例外 |

Java 规则只扫描生产源码 `src/main/java` 与生产编译产物，测试源码（`src/test/java`）不在自动扫描范围，仍须按 `docs/spec/11-development.md` 人工评审。统一入口是 [`scripts/quality-check.sh`](../../../../scripts/quality-check.sh)。它会继续执行各端检查并生成汇总报告：静态规则 error 级违规为 `failed`，warning 计入报告但不阻塞该端；构建、报告解析或检查器异常为 `tool-error`；无生产源码的模块为 `EMPTY`，不视为失败。主仓当前已清空 Java 行宽和通配符导入的存量违规，严格门禁应保持 `passed`；一旦重新出现违规即为本次变更引入的缺陷，须修复而不是用 `reportOnly` 隐藏。

## 按规范文件的覆盖边界

| 规范 | 可由当前门禁证明的内容 | 仍需专项测试或审查 |
|---|---|---|
| `01-architecture.md` | 暂无完整模块依赖图检查 | Maven 依赖方向、装配形态、配置优先级和启动行为 |
| `02-layering.md` | Controller 包位置是局部守卫（oauth2 provider 默认豁免，见 `03-naming.md` §1.6） | api/core/local/remote/service 的依赖方向、Req/Resp/DTO 边界、local/remote 互斥 |
| `03-naming.md` | Controller 后缀与包位置（oauth2 provider 默认豁免）；Java 基础行宽与导入 | Entity/DTO/Req/Resp/Service/DAO/Mapper 命名、MapStruct 约定、层间返回类型 |
| `04-database.md` | 暂无数据库语义检查 | 字段/索引/唯一键、SQL 方言、迁移可重复性和升级验证 |
| `06-api-design.md` | 暂无接口契约检查 | 分页 POST/body、路径格式、OpenAPI 注解、校验、Feign/文档同步和 Jackson 行为 |
| `07-exception.md` | 暂无异常/i18n 规则检查 | 错误码区间、`BusinessException` 用法、cause 保留、词条双语一致性和运行期覆写 |
| `08-logging.md` | 暂无 Java 日志语义检查；移动端仅有 console warning | 日志级别、占位符、敏感信息脱敏、链路字段和异常堆栈 |
| `09-security.md` | 暂无安全数据流检查 | 权限准入、凭据加密、OAuth state/过期、密码和 token 不落日志/响应 |
| `10-config.md` | 暂无配置注册检查 | `@ConfigurationProperties` 前缀/默认值、自动装配注册、密钥注入和配置优先级 |
| `11-development.md` | Tab、120 字符行宽、通配符导入、Hooks 结构和依赖数组规则 | 缩进/空行/注解顺序/Javadoc、编译测试、发布交付和集成门禁 |
| `12-multitenancy.md` | 当前不把“待实施”设计条目误报为已实现规则 | 租户隔离、控制/数据平面权限、绑定挑战、会话和跨租户数据泄露集成测试 |

## 前端范围说明

目前统一入口只执行 Web 和 Mobile ESLint。`control/` 与 `packages/client-sdk/` 尚未接入统一 ESLint；前者依靠 TypeScript 构建/类型检查，后者依靠严格 `tsconfig` 和自身测试。后续接入时应先建立各自配置和存量基线，再启用命名、分层导入、请求层限制等规则，避免把历史噪声伪装成合规。

## 后续实施顺序

1. 保持 Java 行宽、通配符导入零违规基线；新增代码不得引入违规。
2. 增加低误报的 Java 分层/类型命名和危险 API 守卫，每条规则配独立 fixture 测试。
3. 为接口注解、参数校验、异常/i18n 和配置注册增加契约测试或专用脚本。
4. 接入 control、client SDK 的 ESLint，并逐步收紧请求层导入和 `any` 规则。
5. 用 MockMvc、数据库迁移、OAuth/权限和多租户集成测试覆盖无法可靠静态判断的行为。

每次新增规则都应更新本页，并在模板同步前运行统一门禁和受影响测试。
