---
title: Nebula Notify 投递目标、计划发送与投递历史设计
date: 2026-12-22 15:30
tags: [nebula, notify, delivery, design]
---

# Nebula Notify 投递目标、计划发送与投递历史设计

## 1. 目标与范围

本设计把通知发送从“调用方自行拼接接收用户和 webhook ID”提升为可复用的投递领域能力：

- `nebula-auth` 维护可复用的选人方案，负责把用户、角色、组织规则解析为当前租户的有效租户用户；
- `nebula-notify` 维护投递目标，负责把选人方案与 webhook 渠道目标组合，并让模板引用一个默认投递目标；
- 每次立即发送或计划发送执行都创建一个投递批次，批次下面保存人员/渠道目标、消息和 PUSH 设备的完整结果；
- 计划发送的执行时间持久化在 Notify 业务表中，由数据库 worker 可靠领取，Scheduler 只负责周期唤醒，不为每条通知创建独立 Cron；
- 前端提供投递历史批次列表和“人员 → 消息 → PUSH 设备”的树形详情。

本设计不改变现有模板变体、渠道发送器、通知偏好和移动设备注册的基本职责；新模型通过兼容字段和内部发送原语接入现有发送逻辑。

## 2. 领域语言

| 术语 | 定义 | 不应混用 |
| --- | --- | --- |
| 选人方案 | Auth 中维护的 USER/ROLE/ORG 规则集合 | 投递目标 |
| 收件人 | 选人方案在当前租户解析出的 `auth_user.id` | 平台 `auth_person.id` |
| 投递目标 | Notify 中的“选人方案 + webhook 渠道目标集合”配置 | 单个渠道目标 |
| 渠道目标 | 现有 webhook URL、密钥和渠道类型配置 | 投递目标 |
| 覆盖项 | 本次发送临时指定的 USER/ROLE/ORG/DELIVERY_TARGET/CHANNEL_TARGET | 追加项 |
| 投递批次 | 一次 API 调用或一次计划执行的父记录 | 消息明细 |
| 投递人员 | 批次内用户或非用户渠道目标的稳定聚合节点 | 用户账号本身 |
| 消息明细 | 某个投递人员经某渠道收到的一条渲染消息结果 | 批次 |
| 设备明细 | PUSH 消息扇出到单台设备的结果 | 设备 token |
| 计划投递 | 已持久化未来计划时间、等待 worker 执行的批次 | Cron 任务 |
| 抑制 | 有意不发送但持久化结果和原因 | 失败 |
| 取消状态 | `CANCELLED` 仅表示该节点的全部子项都因同一原因取消；与其他终态 outcome 并存时父节点汇总为 `PARTIAL_SUCCESS` 并清空自身取消原因 | 把租户停用原因写到仍有其他结果的父节点 |
| 受众解析时点 | 计划在执行时按当前关系解析；首次成功提交完整快照后，reclaim 只复用快照 | 每次重领都重新解析已冻结受众 |

人员标识统一使用当前租户的 `auth_user.id`。`auth_person.id` 只表示全局身份，不直接参与通知收件人解析。

## 3. Auth 选人方案

### 3.1 表模型

Auth 新增：

```text
auth_recipient_scheme
auth_recipient_scheme_rule
```

主表列合同：`id CHAR(32) NOT NULL PRIMARY KEY`、`tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> '')`、`scheme_name VARCHAR(100) NOT NULL`、`is_enabled` Boolean NOT NULL、`config_version BIGINT NOT NULL`、`remark VARCHAR(255) NULL`、`create_time/update_time` 毫秒时间 NOT NULL。规则表列合同：`id/tenant_id CHAR(32) NOT NULL`、`scheme_id/rule_id CHAR(32) NOT NULL`、`rule_type SMALLINT NOT NULL`、`is_include_descendants` Boolean NULL、`sort INT NOT NULL DEFAULT 0`、`is_enabled` Boolean NOT NULL、标准时间 NOT NULL。所有租户列禁止 DEFAULT。`is_enabled`、`is_include_descendants` 在 MySQL 为 `TINYINT(1)`、PostgreSQL 为 `BOOLEAN`，Java 均映射 Boolean；规则类型物理编码 `USER=10/ROLE=20/ORG=30`，由 Auth enum TypeHandler 双向映射。两表都建立 `UNIQUE(tenant_id,id)`；规则父子关联使用 `(tenant_id,scheme_id)` → scheme `(tenant_id,id)` 复合 FK，禁止级联删除。规则唯一键 `UNIQUE(tenant_id,scheme_id,rule_type,rule_id)`；必需索引为 `uk_recipient_scheme_name(tenant_id,scheme_name)`、`uk_recipient_scheme_tenant_id(tenant_id,id)`、`uk_recipient_scheme_rule(tenant_id,scheme_id,rule_type,rule_id)`、`idx_recipient_scheme_enabled(tenant_id,is_enabled)`、`idx_recipient_scheme_rule_scheme(tenant_id,scheme_id,is_enabled,sort,id)`。名称遵循 `docs/spec/04-database.md` 的索引命名形式，不在索引名重复 `auth_` 模块前缀。

规则表保存：

```text
scheme_id
rule_type       -- USER / ROLE / ORG
rule_id
is_include_descendants -- ORG 使用，USER/ROLE 为空
sort
is_enabled
tenant_id
```

主表同时包含 `is_enabled`。排序值相同以 rule id 稳定打破。管理端更新方案或规则时，Auth 在单个 Auth 数据库事务中锁定 scheme 行，以旧 `config_version` CAS +1，并原子写入其规则变化；规则唯一约束包含 `rule_type`，同一被选实体可作为不同类型的合法规则。Notify 不尝试跨服务锁 Auth 行，也不假设跨服务引用租约：Auth scheme 可以删除或停用，Notify 中保存的 scheme ID 因此可能成为悬空引用。创建/更新 delivery target 时调用 Auth 验证方案状态并记录版本；随后若 Auth 删除、停用或修改方案，下一次发送/计划执行必须由 resolver 重新校验并 fail-closed 拒绝，不得使用旧受众或退化为部分名单。Auth 删除不查询 Notify，也不承诺跨库保护；已冻结的历史快照不受影响。

一个方案允许多条规则。规则语义为 OR 并集：

- `USER`：直接选择指定租户用户；
- `ROLE`：选择当前租户中拥有指定角色的有效用户；
- `ORG`：选择组织中的有效用户；`is_include_descendants` 明确决定是否包含下级组织；
- 最终用户 ID 去重并按规则顺序及用户稳定排序返回。

规则引用的用户、角色、组织必须在当前租户存在且启用；USER 指向停用用户、ROLE/ORG 指向停用项、规则引用不存在或跨租户 ID 时，整个解析严格失败，不返回缩小后的受众。禁用的规则不参与解析，但方案必须至少有一条启用规则；启用规则合并后没有任何有效收件人同样失败，不能静默成功。

选人方案提供独立于发送者选择权限的 Auth 管理接口：`POST /api/auth/recipient-schemes`、`PUT /api/auth/recipient-schemes/{id}`、`GET /api/auth/recipient-schemes/{id}`、`POST /api/auth/recipient-schemes/page`、`DELETE /api/auth/recipient-schemes/{id}`。CRUD 使用独立 `AUTH_RECIPIENT_SCHEME_MANAGE` 管理权限，登记到 AuthButtonCodes/AuthApiCodes、菜单/按钮权限种子、MySQL/PostgreSQL 初始化与增量脚本和审计覆盖测试；`NOTIFY_RECIPIENT_SELECT` 只表示发送者可选择/使用方案，绝不授予方案管理权限。删除或停用已被 Notify 引用的方案不要求跨服务引用检查；Notify 保留悬空/不可用 ID，后续发送与计划执行由 Auth resolver fail-closed 拒绝。更新通过 `config_version` CAS。

### 3.2 公共契约

`nebula-auth-api` 提供一个深接口，Notify 不依赖 Auth DAO：

```java
RecipientResolveResult resolve(RecipientSelection selection, RecipientAuthorizationContext authorizationContext);
```

`RecipientSelection` 表示一个方案 ID 或一组直接规则，二者不可同时设置：

```text
schemeId nullable
rules: [{ type: USER | ROLE | ORG, id, includeDescendants（仅 ORG） }]
activeOnly（固定 true，不允许调用者放宽）
```

`RecipientAuthorizationContext` 至少包含 `actorUserId` 和 purpose（`SEND/PREVIEW/SCHEDULE_EXECUTE/RETRY`）；不接受 body 内 tenantId，租户只从已验签的 tenant-bound 内部请求上下文取得。`actorUserId` 由 Notify 从当前认证上下文生成，或在计划执行时从已保存的 `created_by_user_id` 生成，绝不透传不可信前端传入值。Auth resolver 必须校验 actor 在当前租户有效，并将完整解析用户集合按 actor 的 `AUTH_USER` 数据范围判定；任何一个用户越界即整体返回 `auth.16008`（RECIPIENT_SCOPE_DENIED），不返回部分名单。调用矩阵如下：`SEND` 使用当前登录用户，需 `NOTIFY_SEND + NOTIFY_RECIPIENT_SELECT` 与当前用户 scope；`PREVIEW` 使用当前登录用户，按与 SEND 相同权限和 scope 校验，但绝不产生副作用；`SCHEDULE_EXECUTE` 使用 dispatch 创建人，重新检查创建人当前状态、权限和 scope，不使用 Scheduler 身份；`RETRY` 使用当前手工重试操作者，需 `NOTIFY_SEND + NOTIFY_DISPATCH_RETRY` 并按该操作者当前 scope 校验，不回退到原创建人；`CANCEL` 不调用受众 resolver，使用独立 `NOTIFY_DISPATCH_CANCEL` 授权上下文。Auth 的 data-scope 只补充用户对象范围判定，不替代 Notify permission。

`RecipientResolveResult` 返回：

```text
按规则顺序稳定排序、去重的有效用户 briefs（auth_user.id、username/nickname；请求包含 EMAIL 渠道时同时返回 email contact snapshot）
```

EMAIL 联系方式与受众在同一 resolver 响应内返回，并绑定本次 resolution；不另由 Notify 按用户逐个回查。非 EMAIL 请求不返回 email。邮箱地址只在 Notify 内存中用于 preflight/render，写入 recipient/message 的投递负载时采用 `NebulaCryptoService` 加密，历史 DTO 仅返回脱敏地址。立即调用及计划到期解析得到的 email 是本次投递快照；重试仍使用原地址，但需由 Auth 以直接 USER selection 按当前 actor scope 重新检查用户状态和当前邮箱，邮箱缺失、无效或已变更均将该子项标记 FAILED，不向旧地址发送。

Auth 实现负责组织闭包、角色/组织反查、用户批量加载、状态过滤、稳定排序和租户隔离。硬性上限：单请求最多 200 条原始规则，最多返回 1,000 个唯一用户；超过时以 `auth.16009`（规则数超限）/`auth.16010`（结果数超限）失败，不分页返回、不截断、不部分成功。`auth.16006` 表示方案不存在/停用，`auth.16007` 表示规则不存在、停用、非法或跨租户，`auth.16008` 表示 actor/scope 拒绝，`auth.16011` 表示方案版本冲突；新增映射须同步 AuthErrorInfo、中英文 i18n 与契约测试。Notify 单批最多 1,000 个 recipient、6 种 channel type、200 个 webhook target、10,000 个 PUSH device attempts；任一上限超出则在 side effect 前拒绝/置计划 FAILED。Resolver 对不存在、禁用或跨租户规则 fail-closed，不返回“未解析项”供 Notify 忽略。

`IRecipientResolver` 是 Auth 领域解析能力，统一定义在 `nebula-auth-api`（含上述 actor-aware method）；Auth core 提供本地实现，Auth remote 提供远程 adapter，Notify core 只依赖这一个 Auth API 契约，不再另造含义重复的 Notify resolver/DTO。单体应用由 `nebula-app-starter` 的 `nebula-auth-local` 提供本地 bean；独立 `nebula-notify-service` 由现有 `nebula-auth-remote` 依赖提供远程 bean。两种模式的 bean 装配都要有 assembly test，且同一运行模式不得重复注册。Auth 的本地/远程 contract test 要覆盖 actor 租户校验、SELF/部门/下级/ALL/CUSTOM_DEPT 范围、USER 与 ROLE/ORG 展开、单条越界时 fail-closed，以及创建人权限被撤回后的拒绝。

远程模式增加 `/api/auth/internal/recipient-resolve` 批量端点，复用 `InternalUserController` 的原始请求体读取、固定 401 失败响应和日志脱敏方式；为新 endpoint 增加签名版本 `v2`，规范化 payload 固定包含 `METHOD\nPATH\nTIMESTAMP\nTENANT_ID\nCALLER_SERVICE_ID\nSHA256(rawBody)`。按 caller service ID 配置独立 HMAC credential/key ID（不得复用所有内部服务共享的同一 secret）；Auth 只允许 `nebula-notify` caller 调用该端点，签名覆盖 caller ID/tenant/path/body 并按时间窗校验。验签成功后再创建 TenantContext；旧内部端点 v1 签名格式保持兼容。篡改 header/body、伪造 caller、跨租户重放、缺少版本/租户/caller claim、重复 header 均须拒绝测试。调用方直连 Auth service，不能经 gateway；gateway 对 `/api/auth/internal/**` 继续直接 404，且不得注册本 endpoint 为外部路由。请求体不接受 tenantId，规则数量按上述硬上限限制。

### 3.3 权限

选人方案 CRUD 需要独立管理权限。新建一个 Notify recipient authorization policy，不假设当前业务 `IDataScopeService` 已经能授权选择 Auth 用户/角色/组织。交互发送身份是当前登录租户用户：除 `NOTIFY_SEND` 外，需通过 `NOTIFY_RECIPIENT_SELECT` 权限，并以新增 `AUTH_USER` data-scope resource 校验：USER 规则必须是调用者可见的用户；ROLE/ORG 先解析为有效用户，要求解析结果全部落在调用者对 `AUTH_USER` 的有效范围内，否则整批拒绝；DELIVERY_TARGET/CHANNEL_TARGET/TEMPLATE 必须同租户且启用。

计划创建时保存 `created_by_user_id`、requestId 和 authorization policy version（不保存权限/组织数据全文），创建时检查创建人的 `NOTIFY_SEND`、`NOTIFY_RECIPIENT_SELECT` 及 AUTH_USER data scope。worker 到期时，在 tenant ACTIVE 后按创建人 ID 重查其当前用户状态、permission 和 data scope，并重新解析动态受众；不得以 Scheduler 系统账号权限替代创建人。创建人已停用、丧失发送/选择权限或受众超出当前范围则计划以 FAILED 终结、不调用渠道。授权检查结果与创建人、策略版本进入审计。人工取消/重试只允许当前具备相应 Notify 管理权限且仍属于该租户的用户操作。

## 4. Notify 投递目标

### 4.1 表模型

Notify 新增：

```text
sys_notify_delivery_target
sys_notify_delivery_target_item
```

主表：

```text
id
tenant_id
target_name
recipient_scheme_id nullable
is_enabled
config_version BIGINT NOT NULL
remark
create_time
update_time
```

物理合同总则：新建业务表 PK `id CHAR(32) NOT NULL`（字符串 UUID v7），tenant 列 `tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> '')` 且无 DB DEFAULT；新表内部 ID FK 为 CHAR(32)。引用已有表的 FK 列必须保留与现有主键完全兼容的类型：当前模板、模板 variant、渠道目标、record 的 ID 均为 `VARCHAR(64)`，故指向它们的外键均为 `VARCHAR(64)`，不得为匹配新表 PK 而擅自改旧实体 ID。`create_time/update_time` 用 MySQL `DATETIME(3)` / PostgreSQL `TIMESTAMP(3)` 且 NOT NULL；现有 Notify 时间列迁移先审计精度与默认值，逐列迁移到毫秒精度并回填，不改变 UTC instant。所有字段明确 NULL/NOT NULL；sort 可 `INT NOT NULL DEFAULT 0`，所有其他初值（版本、计数、状态）由应用或迁移显式写入，避免未声明 DB default。Boolean 方言映射为 MySQL `TINYINT(1)`、PostgreSQL `BOOLEAN`。本设计新增的枚举状态列统一 `SMALLINT NOT NULL`，使用稳定 code 表和模块 enum TypeHandler 双向映射；SQL 中枚举名仅是伪代码，生产 SQL 绑定数值。例外：既有 `sys_notify_record.send_status` 和 `sys_notify_push_record_detail.send_status` 继续 `VARCHAR(20)`，不以新增整数编码与历史字符串混存。JSON 为 MySQL `JSON` / PostgreSQL `JSONB`；密文/自由文本为 TEXT 或旧列宽。复合 FK 父列显式有 `UNIQUE(tenant_id,id)` 或等价候选唯一键。建立 legacy 关联 FK 前先核查孤儿记录及 tenant 一致性，不能通过删除/跳过约束掩盖脏数据。

投递目标表字段合同：`sys_notify_delivery_target` 含 `id/tenant_id CHAR(32) NOT NULL`、`target_name VARCHAR(100) NOT NULL`、`recipient_scheme_id CHAR(32) NULL`（Auth 跨模块引用，无 DB FK）、`is_enabled BOOLEAN NOT NULL`、`config_version BIGINT NOT NULL`、`remark VARCHAR(255) NULL`、标准时间 NOT NULL；`sys_notify_delivery_target_item` 含 `id/tenant_id/delivery_target_id CHAR(32) NOT NULL`、`channel_type VARCHAR(32) NOT NULL`、`channel_target_id VARCHAR(64) NULL`（指向既存 channel target）、`sort INT NOT NULL DEFAULT 0`、`is_enabled BOOLEAN NOT NULL`、标准时间 NOT NULL。两表各有 `UNIQUE(tenant_id,id)`。item 的 `(tenant_id,delivery_target_id)` 复合 FK 指向 parent；非空 `(tenant_id,channel_target_id)` 复合 FK 指向 `sys_notify_channel_target(tenant_id,id)`；既存 channel target 新增 `UNIQUE(tenant_id,id)`，不改其 VARCHAR(64) 主键。既存模板新增 `delivery_target_id CHAR(32) NULL`（引用新 delivery-target PK）与 `config_version BIGINT NOT NULL`，新增 `UNIQUE(tenant_id,id)`；模板 `(tenant_id,delivery_target_id)` 复合 FK 指向 delivery target；仅平台模板 `tenant_id='0'` 且 delivery_target_id NULL。现存 channel target 新增的 `is_enabled BOOLEAN NOT NULL`、`config_version BIGINT NOT NULL` 显式回填 TRUE/1，无默认值。渠道类型与 channel_target_id NULL/非 NULL 的对应由 CHECK/服务端校验；跨模块 scheme 不建 FK。所有删除/停用使用同一模块内引用锁/版本 CAS，Auth 引用通过 Auth API 校验与 scheme version compare，不假设跨 DB 行锁。

item 唯一规则必须明确覆盖 NULL：用户渠道由 `UNIQUE(tenant_id,delivery_target_id,channel_type)` 约束且该类要求 channel_target_id NULL；webhook 由 `UNIQUE(tenant_id,delivery_target_id,channel_type,channel_target_id)` 约束且该类要求 channel_target_id NOT NULL。MySQL 对第二组可直接使用普通唯一键，对第一组亦可直接使用普通唯一键；额外用 CHECK 约束阻止类型/nullability 不匹配。PostgreSQL 同样用两条普通唯一键，若需按渠道类型收窄则使用等价 partial unique index。必需索引名为 `uk_notify_delivery_target_tenant_id(tenant_id,id)`、`uk_notify_delivery_target_name(tenant_id,target_name)`、`uk_notify_delivery_target_item_tenant_id(tenant_id,id)`、`uk_notify_delivery_target_item_user_channel(tenant_id,delivery_target_id,channel_type)`、`uk_notify_delivery_target_item_webhook(tenant_id,delivery_target_id,channel_type,channel_target_id)`、`idx_notify_delivery_target_item_target(tenant_id,delivery_target_id,is_enabled,sort,id)`、`uk_notify_channel_target_tenant_id(tenant_id,id)`、`uk_notify_template_tenant_id(tenant_id,id)`。同 sort 以 item ID tie-break。索引名前缀遵循 database spec，不重复表名中的 `sys_`。

子表：

```text
id
tenant_id
delivery_target_id
channel_type
channel_target_id nullable
sort
is_enabled
create_time
update_time
```

绑定约束：

- `SITE`、`EMAIL`、`PUSH` 是用户渠道，使用主表 `recipient_scheme_id` 解析人员，`channel_target_id` 必须为空。一个投递目标只支持一个共享用户方案，所选用户对请求中同时指定的所有用户渠道生效；不支持按用户渠道配置不同方案；
- `WECOM_GROUP_WEBHOOK`、`FEISHU_GROUP_WEBHOOK`、`DINGTALK_GROUP_WEBHOOK` 是 webhook 渠道，`channel_target_id` 必填，且引用当前租户同类型、启用的 `sys_notify_channel_target`；只有 webhook 渠道的目标允许 `recipient_scheme_id` 为空；
- 不复制邮箱、手机号、设备 token、webhook URL、配置 JSON 或签名密钥；
- 目标及所有子项必须属于当前租户；平台作用域模板不得引用租户选人方案或渠道目标。

当前 `sys_notify_channel_target` 没有启用状态列。为满足上述引用约束，本需求新增物理列 `is_enabled BOOLEAN NOT NULL`（方言映射遵循总则）；存量显式回填 TRUE，不建默认值。为可 CAS 引用 Auth 方案版本，本需求新增 `config_version BIGINT NOT NULL`，显式回填 1。版本 bump：channel target 配置/启停/凭据变化递增；delivery target scheme 引用或任一 item 增删、启停、渠道、目标、排序变化递增；template 字段/目标引用或任一 variant 新增、删除、启停、subject/content 变化递增。更新均用旧版本 CAS +1，不依赖数据库默认值。dispatch 的版本快照使用统一 `config_versions_json JSON/JSONB NOT NULL`，key 为 `template:{id}`、`recipientScheme:{id}`、`deliveryTarget:{id}`、`channelTarget:{id}`，包括 Auth resolver 原子返回的 scheme version；模板版本覆盖其所有 variant。立即发送在副作用前对所有当前版本复核，计划到期也复核创建时版本；任一漂移则失败。同步 DTO、Req/Resp、详情/分页、MySQL/PostgreSQL/init/H2/PG 结构。禁用后新发送与计划执行不再允许引用，历史快照仍可读。

一个投递目标可以同时包含用户渠道和多个 webhook 目标。只包含 webhook 的投递目标可将 `recipient_scheme_id` 置空；含任一用户渠道时必须引用同租户、启用的选人方案。渠道的最终可用性仍受发送请求的 `channelTypes` 限制。

### 4.2 模板引用

`sys_notify_template` 增加可空 `delivery_target_id`：

```text
一个模板 → 一个默认投递目标
```

平台模板 `tenant_id='0'` 的该字段必须为空。租户模板可以引用同租户启用的投递目标；`delivery_target_id=NULL` 表示该租户模板不配置默认目标，调用方可用旧显式接收人/渠道目标字段或新 overrides 指定目标，不继承平台模板字段且不因合并而清除请求目标。版本归属及更新规则见 4.1。计划保存创建时版本，立即发送保存 preflight 版本。执行前若当前版本不同则在渠道副作用前失败，避免模板、渠道或凭据静默漂移。计划创建时可临时解析受众以做创建人 scope 校验，但必须丢弃结果，不能冻结为计划受众；到期时再按当前有效关系解析并冻结。计划创建时冻结的是模板、目标、scheme 规则定义及渠道配置版本，不是 USER/ROLE/ORG 当前成员关系；关系在执行时重新解析，首次成功解析后才冻结受众快照，之后重领只使用该快照。

## 5. 发送请求与覆盖语义

### 5.1 请求字段

新的 `CreateNotifyDispatchCommand` 增加：

```text
scheduledAt nullable
idempotencyKey optional on create; required on manual retry
deliveryTargetOverrides nullable/list
```

`DeliveryTargetOverrideItem`：

```text
type: USER | ROLE | ORG | DELIVERY_TARGET | CHANNEL_TARGET
id
channelType optional
```

现有 `SendNotifyCommand`、`INotifyService.sendNotify`、Feign 和 Controller 都保持原契约。新的计划/批次能力使用独立 `CreateNotifyDispatchCommand` 和响应 DTO，不修改旧 `List<NotifySendResultDto>` 返回类型。旧字段仅在新 dispatch 请求中保留为兼容覆盖项：`receiverUserIds` 转为 USER，`channelTargetIds` 转为每渠道 CHANNEL_TARGET。只传旧字段时也完全覆盖模板默认目标。若新覆盖列表非空并且任一旧目标字段也非空，整次请求拒绝；空列表或空 map 不算传入，避免客户端默认序列化产生冲突。

### 5.2 优先级

覆盖列表的优先级是整体替代，不是追加：

```text
deliveryTargetOverrides == null 或空，且旧显式目标字段均为空
    → 使用模板 deliveryTargetId

deliveryTargetOverrides 非空
    → 完全忽略模板 deliveryTargetId 和旧默认目标

新覆盖列表为空，旧 receiverUserIds/channelTargetIds 非空
    → 旧字段转换为覆盖项，完全忽略模板默认目标

新覆盖列表非空，旧显式目标字段也非空
    → 拒绝歧义请求
```

覆盖项可以混合 `DELIVERY_TARGET` 与 `USER/ROLE/ORG/CHANNEL_TARGET`。所有项先统一解析为按渠道归一化的最终目标集合，再做去重和排序；覆盖项绝不与模板目标合并。

`channelTypes` 仍由调用方指定。对每个指定渠道，覆盖解析后必须至少有一个合法目标；若任一指定渠道没有目标、目标不存在、类型不匹配、停用或越权，整次请求预校验失败，零投递。空覆盖列表不能表达“显式发送给零人”；若产品需要取消默认目标，应使用取消/停用操作。

## 6. 投递批次和明细

### 6.1 层级

```text
sys_notify_dispatch
└── sys_notify_dispatch_recipient
    └── sys_notify_record
        └── sys_notify_push_record_detail
```

### 6.2 `sys_notify_dispatch`

一行表示一次立即发送调用或一次计划执行：

```text
id
tenant_id
tenant_guard_version
cancel_reason_code nullable -- USER_CANCELLED / TENANT_INACTIVE
template_id
template_code
delivery_target_id nullable
delivery_target_ids_json    -- 归一化后的目标 ID，不含凭据
target_snapshot_json        -- 目标名称/渠道类型快照，不含 URL/config/secret
config_versions_json        -- template/scheme/delivery-target/channel-target version snapshot
target_source       -- TEMPLATE / OVERRIDE / LEGACY
scheduled_at
started_at
ended_at
execution_status    -- WAITING/RUNNING/SUCCESS/PARTIAL_SUCCESS/FAILED/UNKNOWN/SUPPRESSED/CANCELLED
resolution_version  -- effective projection CAS version, independent from execution lease version
request_id
created_by_user_id
authorization_policy_version
terminal_error_code nullable
terminal_error_summary nullable -- 脱敏、截断
idempotency_key
request_fingerprint
request_fingerprint_key_id
request_payload_cipher      -- 加密必要计划请求快照，不能保存明文模板参数
audience_status             -- NOT_RESOLVED / FROZEN
resolved_at
execution_lease_token nullable
execution_lease_version
recipient_count
recipient_success_count
recipient_partial_success_count
recipient_failed_count
recipient_unknown_count
recipient_suppressed_count
recipient_cancelled_count
message_count
message_success_count
message_failed_count
message_unknown_count
message_suppressed_count
message_partial_success_count
message_cancelled_count
device_distinct_count
device_partial_success_count
device_attempt_count
device_success_count
device_failed_count
device_suppressed_count
device_unknown_count
device_cancelled_count
retry_of_dispatch_id nullable
create_time
update_time
```

逐列物理类型/nullability：`id CHAR(32) NOT NULL PK`；`tenant_id CHAR(32) NOT NULL`；`tenant_guard_version BIGINT NOT NULL`；`template_id VARCHAR(64) NOT NULL`（引用现有模板 ID）；`template_code VARCHAR(100) NOT NULL`；`delivery_target_id CHAR(32) NULL`（引用新 `sys_notify_delivery_target.id`）；`delivery_target_ids_json JSON/JSONB NOT NULL`；`target_snapshot_json JSON/JSONB NOT NULL`；`config_versions_json JSON/JSONB NOT NULL`；`target_source SMALLINT NOT NULL`（TEMPLATE=10/OVERRIDE=20/LEGACY=30）；`cancel_reason_code VARCHAR(64) NULL`；`scheduled_at DATETIME(3)/TIMESTAMP(3) NULL`；`started_at/ended_at DATETIME(3)/TIMESTAMP(3) NULL`；`execution_status SMALLINT NOT NULL`；`resolution_version BIGINT NOT NULL`（聚合 projection CAS version，独立于 lease version）；`request_id CHAR(32) NOT NULL`；`created_by_user_id CHAR(32) NOT NULL`；`authorization_policy_version BIGINT NOT NULL`；`terminal_error_code VARCHAR(64) NULL`；`terminal_error_summary VARCHAR(500) NULL`；`idempotency_key VARCHAR(128) NULL`；`request_fingerprint CHAR(64) NULL`；`request_fingerprint_key_id VARCHAR(64) NULL`；`request_payload_cipher TEXT NOT NULL`；`audience_status SMALLINT NOT NULL`；`resolved_at DATETIME(3)/TIMESTAMP(3) NULL`；`execution_lease_token CHAR(32) NULL`；`execution_lease_version BIGINT NOT NULL`；`execution_lease_expire_at DATETIME(3)/TIMESTAMP(3) NULL`；所有 count 列（含 `*_cancelled_count`）BIGINT NOT NULL 且应用写入 0；`retry_of_dispatch_id CHAR(32) NULL`；标准 create/update 时间 NOT NULL。除上述唯一列出的 sort 外无 DB default；计数/状态/版本初值由应用或迁移显式写入。状态代码：DispatchStatus WAITING=10/RUNNING=20/SUCCESS=30/PARTIAL_SUCCESS=40/FAILED=50/UNKNOWN=60/SUPPRESSED=70/CANCELLED=80；AudienceStatus NOT_RESOLVED=10/FROZEN=20；TargetSource 如上。对新写入行要求 `execution_status=CANCELLED ⇔ cancel_reason_code IS NOT NULL`；仅允许 USER_CANCELLED/TENANT_INACTIVE，非取消状态必须 NULL，legacy 非取消行保持 NULL。reducer 产生的混合取消/投递结果为 PARTIAL_SUCCESS 并清空父行原因；不得在非 CANCELLED dispatch 上保留租户停用原因。建立 `UNIQUE(tenant_id,id)`；非空幂等键建立 `UNIQUE(tenant_id,idempotency_key)`（空白先归一化为 NULL）。`(tenant_id,template_id)` 复合 FK 指向 `sys_notify_template(tenant_id,id)`；非空 `(tenant_id,delivery_target_id)` 复合 FK 指向 `sys_notify_delivery_target(tenant_id,id)`；`(tenant_id,retry_of_dispatch_id)` 复合 FK 自引用 dispatch，删除均为 RESTRICT。手工 retry 防重只依赖幂等键与 fingerprint，不声明被 `UNIQUE(tenant_id,id)` 支配的伪 retry 唯一键。`config_versions_json` 至少包含 `template:{id}`, `recipientScheme:{id}`, `deliveryTarget:{id}`, `channelTarget:{id}` 四类版本；立即发送、计划执行和 retry 在首次外呼前逐项 compare，retry 复制原快照并按原 key 重新确认当前有效性。

`recipient_count`/recipient 的分项数按用户或 webhook 目标节点统计；`recipient_unknown_count` 表示该节点存在 effective UNKNOWN 且没有任何成功消息的最终节点数。`message_count` 及其分项按 USER/CHANNEL_TARGET × channelType 最终渲染消息统计；message 计数增加 `message_unknown_count`。`device_distinct_count` 是受众快照中唯一设备数，`device_attempt_count` 与 SUCCESS/FAILED/SUPPRESSED/UNKNOWN/CANCELLED 分项按设备投递尝试行数统计；设备明细不持久化 PARTIAL_SUCCESS，每台设备当前结果取最新 attempt 的 effective outcome，device retry 子集仍按 device_attempt_count 逐次计数。`device_partial_success_count` 是当前 PUSH message 结果中含至少一个 SUCCESS 且同时含 FAILED/UNKNOWN/SUPPRESSED/CANCELLED 设备的 message 数，属于 message-level 派生数，非设备 attempt 行数；与 `message_partial_success_count` 中 PUSH 子集相同，用于 UI 直观显示。三层计数分别呈现，不相加为单一总数。批次和 UI 的“总数”主指标是 recipient_count。

`scheduled_at` 和所有数据库时间统一保存 UTC。幂等 key trim 后空白归 NULL，非空长度 1–128；canonical JSON 使用 UTF-8、递归排序对象 key、保持数组语义、明确区分缺省/null/空值，归一化时间为 UTC epoch millis，并排除 requestId、trace、接收时间等传输字段。摘要覆盖 templateCode、templateParams、subject/content、channelTypes、旧/新覆盖项、extJson 和 scheduledAt，使用 HMAC-SHA256。存储 `request_fingerprint_key_id`；重复请求按原记录 key ID 对应的保留密钥重算，密钥至少保留到对应幂等记录过期，轮换不得改变重放判断。相同 key+fingerprint 返回原批次，不同 fingerprint 返回完整错误码 `notify.22053`（`DISPATCH_IDEMPOTENCY_CONFLICT`）。全局唯一 `(tenant_id,idempotency_key)` 适用于 create；手工 retry 用同一个 tenant key 命名空间并在 canonical fingerprint 中覆盖 `retryOfDispatchId`，因此共享该唯一键即可防重复，不另建冲突的 retry 唯一键。

### 6.3 `sys_notify_dispatch_recipient`

一行表示批次内一个稳定展示节点：

```text
id
tenant_id
dispatch_id
recipient_key
node_type          -- USER / CHANNEL_TARGET
receiver_user_id nullable
channel_target_id nullable
receiver_name_snapshot
target_name_snapshot
receiver_email_cipher nullable -- 仅 EMAIL 渠道所需，CryptoScope 绑定 tenant+dispatch+recipient
execution_status     -- PENDING / RUNNING / SUCCESS / PARTIAL_SUCCESS / FAILED / SUPPRESSED / UNKNOWN / CANCELLED (effective projection)
resolution_version   -- effective projection CAS version, independent from dispatch lease version
cancel_reason_code nullable -- USER_CANCELLED / TENANT_INACTIVE
message_count
success_count
partial_success_count
failed_count
suppressed_count
unknown_count
cancelled_count
create_time
update_time
```

逐列合同：`id/tenant_id/dispatch_id CHAR(32) NOT NULL`；`recipient_key VARCHAR(100) NOT NULL`；`node_type SMALLINT NOT NULL`（USER=10/CHANNEL_TARGET=20）；`receiver_user_id CHAR(32) NULL`；`channel_target_id VARCHAR(64) NULL`（现有目标 ID）；名称快照 `VARCHAR(255) NULL`；`receiver_email_cipher TEXT NULL`；`execution_status SMALLINT NOT NULL`（PENDING=10/RUNNING=20/SUCCESS=30/PARTIAL_SUCCESS=40/FAILED=50/UNKNOWN=60/SUPPRESSED=70/CANCELLED=80）；`resolution_version BIGINT NOT NULL`（effective projection CAS version）；`cancel_reason_code VARCHAR(64) NULL`；`tenant_guard_version BIGINT NOT NULL`；各计数（含 `cancelled_count`）BIGINT NOT NULL、由应用显式写 0；标准时间 NOT NULL。CHECK 要求 USER 恰有 receiver_user_id、CHANNEL_TARGET 恰有 channel_target_id；`UNIQUE(tenant_id,id)`、`UNIQUE(tenant_id,dispatch_id,id)`、`UNIQUE(tenant_id,dispatch_id,recipient_key)`；`(tenant_id,dispatch_id)` 复合 FK 指向 dispatch。`channel_target_id` 对现有 channel target 使用 `(tenant_id,channel_target_id)` 复合 FK。所有新行要求 `execution_status=CANCELLED ⇔ cancel_reason_code IS NOT NULL`，非取消状态必须 NULL；迁移后的既有行在非取消状态保持 NULL，不因历史兼容设置默认取消原因。

`USER` 节点不能填写 `channel_target_id`；`CHANNEL_TARGET` 节点不能伪造 `receiver_user_id`。立即发送创建 dispatch 时在同一事务冻结已完成 preflight 的受众和 recipient；计划 `WAITING` 阶段不创建 recipient，到期授权与受众解析成功后在一个短事务中批量写入所有 recipient 并将 `audience_status` CAS 为 FROZEN。该事务由 queue lease token fencing；中途失败全回滚，尚未成功提交时允许新 lease 重新解析；一旦 FROZEN，所有重领只用数据库快照。recipient 使用 `recipient_key = U:{userId}` / `C:{channelTargetId}` 并建立租户+dispatch 唯一键。名称、目标名称、邮箱密文和用户/目标 ID 在解析成功时冻结。

### 6.4 `sys_notify_record`

保留原有“渠道 × 消息”语义。新增可空 `dispatch_id CHAR(32)`、`dispatch_recipient_id CHAR(32)`，二者必须同时为 NULL（legacy）或同时 NOT NULL（linked）；CHECK/服务端强校验 all-or-none。linked record 的 `(tenant_id,dispatch_id,dispatch_recipient_id)` 复合 FK 指向 recipient 的同三列候选唯一键，保证 dispatch 冗余值与 recipient 一致；`(tenant_id,dispatch_recipient_id)` 不单独作 nullable 部分 FK。新旧记录表 ID 及旧外键保持 VARCHAR(64)，与已发布 schema 对齐，新增 dispatch FK 使用 CHAR(32)。当前字段继续保存：

```text
channel_type
template_code
template_variant_id
target_id
receiver_user_id
receiver
subject_text
content_text
category_code
send_status
fail_reason
send_time
ext_json
rendered_payload_cipher nullable
source_record_id nullable
cancel_reason_code nullable -- USER_CANCELLED / TENANT_INACTIVE
resolution_version nullable -- linked effective projection CAS version
```

新写入记录必须关联投递人员；linked record 的 `request_payload_cipher` 与渲染密文均通过 `NebulaCryptoService` 加密，前者的 AAD/CryptoScope 至少绑定 `tenantId/dispatchId`，不得复用 fingerprint HMAC key；`rendered_payload_cipher TEXT NULL` 对 linked record 必须 NOT NULL，且使用 `NebulaCryptoService`，CryptoScope/AAD 绑定 `tenantId/dispatchId/dispatchRecipientId/recordId`；fingerprint HMAC key 与内容加密密钥必须分离。既有 linked record 的 `subject_text/content_text/receiver` 列若仍为 NOT NULL，只写空字符串占位（不得写入 PII 原文），读取以解密后的 cipher 为唯一真源；迁移也可将这些列改为可空，但不得让约束迫使明文回写。legacy record 保持旧列和 NULL cipher 的兼容行为。`cancel_reason_code VARCHAR(64) NULL` 仅在 `CANCELLED` 时非空；`source_record_id` 仅用于人工 retry lineage，非空时与同租户原记录关联。旧记录保持 `dispatch_id IS NULL AND dispatch_recipient_id IS NULL`，仍通过旧接口查询。批量删除 service 在事务内鎖定/校验整批候选並以 `DELETE ... WHERE dispatch_id IS NULL AND dispatch_recipient_id IS NULL` 条件删除；affected rows 与候选数不符则整体回滚并拒绝，不依赖先 count 后 delete。任何 linked record 禁止 legacy API 删除，保持 PUSH details 与批次计数稳定；legacy unlinked record 保持既有删除语义。Retention 仅可在独立事务按完整 dispatch 原子归档/清理所有子项并写审计 tombstone。

一条消息明细定义为一个 `USER/CHANNEL_TARGET × channelType` 的 logical message，不含设备扇出数。状态为 `PENDING/RUNNING/SUCCESS/FAILED/SUPPRESSED/PARTIAL_SUCCESS/UNKNOWN/CANCELLED`；`CANCELLED` 仅表示尚未打开 attempt gate 的消息因用户取消或租户停用而取消，必须保存对应取消原因；UNKNOWN 表示外部调用回执不确定且尚不能安全重试。保存加密后的不可变 rendered payload snapshot（subject/content/channel address；不含 webhook 密钥），物理密文位于 `rendered_payload_cipher`，并保存模板 code/variant ID/config version 和 target config version。PUSH 的设备结果继续记录在设备明细，不把设备数并入 message_count。历史 API 对邮箱、URL 均返回脱敏值。linked message 的当前有效状态只由 effective projection reducer 计算：非 PUSH message 只取最高 `channel_attempt_no` 的 attempt effective outcome；旧 attempt 保留审计 lineage，不作为并列子项；PUSH message 以每台设备最高 `device_attempt_no` 的 effective outcome 聚合。任一 attempt/device 的 `effective_outcome` 非 NULL 时以它为准，为 NULL 时回退该行 raw status；raw `UNKNOWN` 只有在尚无有效核对结论时才贡献 UNKNOWN。attempt raw status 在 `IN_FLIGHT→UNKNOWN` 一次性收敛后不可再改写，provider 查询或人工核对不得把 raw `UNKNOWN` 改写成 `SUCCESS/FAILED`。linked record、recipient 和 dispatch 的有效状态/计数必须在同一事务中基于当前 effective child projections 重算；reconciliation 不重开原 queue、lease 或 side-effect gate。未完成核对的 effective UNKNOWN 参与 reducer，provider 的 accepted/queued 回执不能直接当作 SUCCESS。

### 6.5 UNKNOWN review 与 reconciliation

UNKNOWN 产生时必须创建一个 `sys_notify_unknown_review`（每个 attempt 唯一；PUSH 同时关联 `device_detail_id`）并写入运维队列。review 字段合同为：`id/tenant_id/dispatch_id/dispatch_recipient_id/attempt_id CHAR(32) NOT NULL`、`device_detail_id VARCHAR(64) NULL`、`status SMALLINT NOT NULL`（`OPEN=10/CLAIMED=20/ESCALATED=30/RESOLVED=40/CLOSED=50`）、`unknown_reason_code`、`provider`、`provider_capability`、`provider_capability_version`、`owner_user_id/owner_service_id`、`owner_lease_expire_at`、`opened_at`、`due_at`、`last_action/last_action_at`、`escalated_at`、`resolved_at`、`closed_at`、`close_disposition`、`retry_dispatch_id NULL`、`review_version BIGINT NOT NULL`、脱敏 `last_action_summary`、标准 create/update 时间。建立 `UNIQUE(tenant_id,attempt_id)`：IN_FLIGHT→UNKNOWN 重复事件按来源 event/id 幂等，只更新现有 review；此 attempt 不得二次转 UNKNOWN 或创建第二条 review。`RESOLVED` 仅表示已确认 DELIVERED/NOT_DELIVERED；`CLOSED` 还需记录关闭处置（例如成功结论后的关闭、`RETRY_ACCEPTED_RISK`），不能自动关闭 INCONCLUSIVE。`RETRY_ACCEPTED_RISK` 关闭的 review 即使仍无 DELIVERED/NOT_DELIVERED 结论，也不再接受 resolve；只有已有有效结论的 review 再次 resolve 返回 `notify.22068`，生命周期/当前状态不允许操作但尚无有效结论时返回 `notify.22055`。

每次 provider 查询或人工核对追加不可变 `sys_notify_delivery_reconciliation` 记录，字段至少为：`id/tenant_id/dispatch_id/dispatch_recipient_id/attempt_id CHAR(32) NOT NULL`、`device_detail_id VARCHAR(64) NULL`、`review_id CHAR(32)`、`provider`、`provider_capability_version`、`resolution_method`（`PROVIDER_QUERY/MANUAL`）、`conclusion`（`DELIVERED/NOT_DELIVERED/INCONCLUSIVE/CONFLICT`）、`provider_query_id`、`provider_query_at`、`provider_reference`、`evidence_ref/ticket`、`evidence_hash`、脱敏 `reason_code/reason_summary`、`actor_user_id/actor_service_id`、`permission_snapshot`、`policy_version`、`request_id/trace_id/idempotency_key`、`old_effective_outcome/new_effective_outcome`、`old_resolution_version/new_resolution_version`、`created_at`。provider 原始响应、截图、地址和正文不得落入业务表、日志或临时文件；只保存脱敏摘要、外部证据引用和完整性 hash。人工 `CONFIRMED_DELIVERED` / `CONFIRMED_NOT_DELIVERED` 必须提供非空 reason、非空 evidenceRef、evidenceHash 与操作者；任一必需证据缺失或空白返回 `notify.22070`。`STILL_UNKNOWN` 仍需非空 reason 和操作者，但不要求证据引用/hash；provider query 的 INCONCLUSIVE 不触发证据缺失错误。接受重复风险另需布尔 ACK、理由和来源 attempt。审计事件至少覆盖 `UNKNOWN_OPENED`、`PROVIDER_QUERY`、`PROVIDER_RESULT`、`MANUAL_REVIEW`、`UNKNOWN_RESOLVED`、`RETRY_ACCEPTED_RISK`，保留 before/raw/effective-after、provider capability、source attempt/device、claim/lease fence、request/trace/idempotency、actor/权限/策略及证据摘要 hash；不含原始 PII。

对 attempt/device 与 review 持有行锁并以各自 `resolution_version`、`review_version` CAS：`IN_FLIGHT→UNKNOWN` 仅由过期 lease reclaim/fencing 执行一次；raw UNKNOWN 不得回到 `RUNNING` 或改成其他 raw status。provider 查询/人工结论不依赖旧 lease owner，而是追加 reconciliation 并写 effective outcome：`DELIVERED→SUCCESS`、`NOT_DELIVERED→FAILED`、`INCONCLUSIVE→UNKNOWN`；`CONFLICT` 保留已确认 effective outcome 并升级 review，不能把已开 gate 的未知调用改成 SUPPRESSED。原始 attempt `status=UNKNOWN` 与 `unknown_since` 永久保留。`resolution_version` 是每个 attempt/device/linked record/recipient/dispatch 行各自的单调 CAS 版本，不是跨行共享版本；attempt/device 结论 CAS、所有受影响父级 projection 版本递增、counts 重算和 reconciliation 审计必须在同一事务完成。每个父级都从当前 effective child projection 重算，已被 DELIVERED/NOT_DELIVERED 确认的 raw UNKNOWN 不再作为额外 UNKNOWN child。父级 `send_status/execution_status` 可在 worker 已终态后因 reconciliation 改变 effective 结论，但不回滚或清空既有 `ended_at`，不重开 queue/lease/gate，也不恢复 CANCELLED 子项。相同 conclusion 的重复请求只追加/关联幂等审计、不重复改变 projection；不同结论竞态则两条证据都追加，review 置 `ESCALATED` 并记录 `CONFLICT`，已确认的 effective outcome 保持不变，禁止后到结果覆盖。只有独立人工裁决流程能在追加新纠正证据后 CAS 改变已确认 projection。

每个 attempt 保存开 gate 时的 provider capability snapshot：`QUERYABLE/MANUAL_ONLY/NOT_QUERYABLE`、幂等能力、provider message/request/idempotency reference、capability version 和 query contract-test version。查询状态必须映射到上述四类结论；accepted/queued、查无记录、超时、查询不支持、过期 capability 一律 `INCONCLUSIVE`，不确认送达。provider query 与手工 resolve 均以 attempt resolution version + review version CAS；人工 retry 也在同一事务锁 review 行。成功创建 retry 后 CAS 设置 `retry_dispatch_id`，同一源 review 不能并发创建第二个 retry；重试创建是新 dispatch，原 queue 不重开、原 UNKNOWN attempt 不重放。UNKNOWN 仅在已核实 NOT_DELIVERED 后可普通 retry；仍 INCONCLUSIVE 时只有操作者拥有 retry 权限并显式确认重复风险才可创建新 dispatch。自动同 dispatch retry 只允许可证明 gate 未开始或 deterministic NOT_DELIVERED 的失败，不以幂等 provider 的查询缺失作为安全证明。

### 6.6 PUSH 设备明细

现有 `sys_notify_push_record_detail` 继续以既存 `record_id VARCHAR(64)` 关联消息，逐设备 attempt 保存设备、用户、厂商、消息 ID、状态、失败原因和时间，不保存 push token。新增 `device_attempt_no INT NOT NULL`、`delivery_attempt_id CHAR(32) NULL`、`claim_token CHAR(32) NULL`、`source_device_detail_id VARCHAR(64) NULL`、`effective_outcome SMALLINT NULL`、`resolution_version BIGINT NOT NULL`、`unknown_since DATETIME(3)/TIMESTAMP(3) NULL`；`cancel_reason_code VARCHAR(64) NULL`；`UNIQUE(tenant_id,record_id,device_id,device_attempt_no)`，并通过 `(tenant_id,record_id)` 复合 FK 指向 `sys_notify_record(tenant_id,id)`；非空 `source_device_detail_id` 以 `(tenant_id,source_device_detail_id)` 自引用旧 detail，记录人工 retry lineage；若 delivery_attempt_id 非空，以 `(tenant_id,delivery_attempt_id)` 复合 FK 指向 attempt。legacy detail 可将新增字段保留 NULL；linked detail 由服务校验 attempt lineage。原有 `send_status VARCHAR(20)` 为 legacy compatibility exception，不改成 SMALLINT。新增前先为全部历史 detail 回填唯一正整数 `device_attempt_no`（每 record/device 按稳定 ID 顺序编号），再建 NOT NULL/唯一键；不得留 NULL。设备明细终态允许 SUCCESS/FAILED/SUPPRESSED/UNKNOWN/CANCELLED，不允许 PARTIAL_SUCCESS（它仅是消息级聚合状态）；非 CANCELLED 时 `cancel_reason_code` 必须 NULL，CANCELLED 时必须非 NULL，legacy 行原样兼容。`send_status=UNKNOWN` 的原始事实不可被 reconciliation 改写；其确认结果写入 `effective_outcome`（SUCCESS/FAILED，INCONCLUSIVE/CONFLICT 时仍为 UNKNOWN），并以 `resolution_version` CAS。每台设备的有效 outcome 取该设备最新 attempt 的 `effective_outcome`；最新 UNKNOWN 即 UNKNOWN，除非有确认结论。一次 PUSH message reducer 使用每台设备最新 attempt 的有效结果；存在 SUCCESS 且另有 FAILED/UNKNOWN/SUPPRESSED/CANCELLED 时为 PARTIAL_SUCCESS；全 SUCCESS 为 SUCCESS；无 SUCCESS 但有 UNKNOWN 为 UNKNOWN；无 SUCCESS/UNKNOWN 但有 FAILED 为 FAILED；仅全 SUPPRESSED 为 SUPPRESSED；仅全 CANCELLED 且原因一致才为 CANCELLED。取消与其他 outcome 混合时父 message 为 PARTIAL_SUCCESS，清空自身取消原因。`device_partial_success_count` 统计至少一个 SUCCESS 且另有一个非 SUCCESS 当前设备 outcome 的 PUSH message（含 SUPPRESSED 混合），而 CANCELLED 全体不计为部分成功。device retry 只重试已确认 FAILED/可安全证明未开 gate 的设备；UNKNOWN 必须先 reconciliation。

### 6.7 `sys_notify_delivery_attempt`

新增 `sys_notify_delivery_attempt` 字段合同：`id/tenant_id/dispatch_id/dispatch_recipient_id CHAR(32) NOT NULL`；`record_id VARCHAR(64) NULL`（引用既有 record ID）；`source_attempt_id CHAR(32) NULL`（人工 retry 时指向原 attempt，同租户自引用）；`channel_type VARCHAR(32) NOT NULL`；`channel_attempt_no INT NOT NULL`；`claim_token CHAR(32) NOT NULL`；`lease_version BIGINT NOT NULL`；`tenant_guard_version BIGINT NOT NULL`；`side_effect_started_at DATETIME(3)/TIMESTAMP(3) NULL`；`status SMALLINT NOT NULL`（IN_FLIGHT=10/SUCCESS=20/FAILED=30/SUPPRESSED=40/UNKNOWN=50；不存 PARTIAL_SUCCESS，PUSH 由 device outcomes 聚合）；`effective_outcome SMALLINT NULL`（SUCCESS/FAILED/SUPPRESSED/UNKNOWN）；`resolution_version BIGINT NOT NULL`；`unknown_since DATETIME(3)/TIMESTAMP(3) NULL`；`provider VARCHAR(64) NOT NULL`；`provider_capability SMALLINT NOT NULL`（QUERYABLE=10/MANUAL_ONLY=20/NOT_QUERYABLE=30）；`provider_capability_version VARCHAR(64) NOT NULL`；`provider_message_id/provider_request_id/provider_idempotency_key VARCHAR(255) NULL`；开始时间 NOT NULL、结束时间 nullable、脱敏错误摘要 VARCHAR(500) NULL、标准时间 NOT NULL。`UNIQUE(tenant_id,id)` 和 `UNIQUE(tenant_id,dispatch_id,dispatch_recipient_id,channel_type,channel_attempt_no)`；复合 FK `(tenant_id,dispatch_id)`→dispatch，`(tenant_id,dispatch_id,dispatch_recipient_id)`→recipient，`(tenant_id,record_id)`→record（record_id NULL 时不检查），`(tenant_id,source_attempt_id)`→attempt（为空时不检查）。channel_attempt_no 在 recipient/channel 行锁下原子 MAX+1。每次 provider 外呼都以独立 attempt 行作为 side-effect gate；attempt 创建时须保存 provider capability snapshot（QUERYABLE/MANUAL_ONLY/NOT_QUERYABLE）、幂等保证与 contract-test version、provider 名称及 provider message/request/idempotency reference（如已取得，后续以受控 CAS 补写）；accepted/queued 不等于送达。先在短事务按固定顺序锁 tenant guard→queue→dispatch→recipient/message，检查 guard ACTIVE/version、queue/dispatch PROCESSING/RUNNING、token/version 相同且 lease expiry 晚于 DB_NOW，再插入 IN_FLIGHT attempt 并提交，然后才调用 provider。heartbeat、新 gate 和普通明细写入须证明 queue 与 dispatch 当前 lease 一致且未过期（`lease_expire_at > CURRENT_TIMESTAMP(3)`）；已开 gate 的最终结算遵守租户 drain 下的 fencing 例外，过期 owner 一律不得延长 lease、开 gate 或提交结果。`status=UNKNOWN` 表示不可变的原始不确定事实；provider 查询或人工核对只用 `resolution_version` CAS 写 `effective_outcome` 和 reconciliation 记录，不把原始 status 改成 SUCCESS/FAILED。并发取消仅当不存在 IN_FLIGHT/gated attempt 时可取消；已有 gate 的外呼允许完成，但同一 dispatch 后续消息须逐项重新 gate，不能因第一次 gate 而自动放行。

## 7. 状态机与一致性

### 7.1 批次状态

```text
WAITING → RUNNING → SUCCESS
                           ├→ PARTIAL_SUCCESS
                           ├→ FAILED
                           ├→ UNKNOWN
                           ├→ SUPPRESSED
                           └→ CANCELLED（仅未开始或可取消的计划）

立即发送：
RUNNING → SUCCESS
                   ├→ PARTIAL_SUCCESS
                   ├→ FAILED
                   ├→ UNKNOWN
                   └→ SUPPRESSED
```

图中的终态是 dispatch 的 effective delivery projection。worker 结束后 reconciliation 仍可通过各行 `resolution_version` CAS 重算该投影及 counts（例如 raw UNKNOWN 的 effective projection 由 UNKNOWN→SUCCESS/FAILED，或 PARTIAL_SUCCESS→SUCCESS）；raw `status` 与 `unknown_since` 永久不变。这不是重开执行生命周期：`ended_at` 保持原 worker 终止时间，queue、lease 和 side-effect gate 均不重开，也不恢复 CANCELLED 子项。

Reducer 的输入始终是当前 effective child projection，而不是 attempt 历史行：非 PUSH logical message 只取该 channel 的最高 `channel_attempt_no` effective outcome，旧 attempts 仅作审计 lineage；PUSH message 先按每台设备最高 `device_attempt_no` 取 effective outcome，再聚合。每个 attempt/device 的 `effective_outcome` 非 NULL 时使用它，为 NULL 时回退 raw status；一个 raw UNKNOWN 一旦有 DELIVERED/NOT_DELIVERED 确认，就不再额外作为 UNKNOWN child。对任一组当前子项按以下优先级归约：存在子项 `PARTIAL_SUCCESS`，或 CANCELLED 与任一非 CANCELLED 子项并存，或 SUCCESS 与任一非 SUCCESS 子项并存 → `PARTIAL_SUCCESS`；全部 CANCELLED 且原因一致 → `CANCELLED`；否则有 effective UNKNOWN → `UNKNOWN`；否则有 FAILED → `FAILED`；全部 SUPPRESSED → `SUPPRESSED`；全部 SUCCESS → `SUCCESS`。UNKNOWN 因此优先于无成功时的 FAILED/SUPPRESSED，但不覆盖混合取消或成功的 `PARTIAL_SUCCESS`。仅当该层所有子项均为 CANCELLED 且取消原因一致时，该层才为 CANCELLED 并保留该原因；否则父层必须清空自身 `cancel_reason_code`。取消数量由 `cancelled_count` 独立呈现。该 reducer 用于设备→PUSH message、logical messages→recipient、recipients/messages→dispatch；不把同一 logical message 的旧 attempts 当并列子项。UNKNOWN resolution 通过独立 effective projection CAS 再执行 reducer；不得覆盖 raw attempt。人工 retry 是新 dispatch；同 dispatch 自动 retry 只对 gate 未打开、能证明 provider 未调用的安全失败开放。UNKNOWN 必须先 reconciliation 确认 NOT_DELIVERED，或经人工显式接受重复风险创建新 dispatch，不能依赖普通自动重试或仅凭幂等声明重放。每个有效 recipient 至少产生一条终态消息或明确 terminal error；不允许无说明的空 recipient。中间态为 PENDING→RUNNING。

批次终态只允许在 recipient 已无 `PENDING/RUNNING`、message 已无 `PENDING/RUNNING/IN_FLIGHT` 且每个 recipient 都至少有一个 terminal message（含 CANCELLED）后 CAS 汇总。若不存在消息明细，则仅计划执行拒绝可以以 dispatch-level `terminal_error_code/summary` 收敛为 FAILED，不作为“空 recipient 成功”。

- 全部成功：`SUCCESS`；
- 同时存在成功与失败/未知/抑制/部分成功，或取消与任一非取消终态并存：`PARTIAL_SUCCESS`；
- 无成功但存在 UNKNOWN：`UNKNOWN`；
- 无成功且不存在 UNKNOWN、但存在失败：`FAILED`；
- 全部抑制（含没有可用 PUSH 设备或所有设备均被偏好抑制）：`SUPPRESSED`；
- 计划尚未执行时取消：`CANCELLED`（所有消息均未开 gate 且被取消）。

批次终态确定顺序：用户取消仅可取消尚未提交任何 attempt gate 且没有已完成 provider outcome 的批次；租户 drain 可取消尚未开 gate 的子项，但已开 gate 的外呼继续结算。仅当 dispatch 的所有子项均 CANCELLED 且取消原因一致时，dispatch 才为 `CANCELLED` 并保留原因；只要存在任何未取消的终态 outcome，若同时存在 CANCELLED 子项则 dispatch 为 `PARTIAL_SUCCESS` 且 cancel_reason_code=NULL，不得把 `TENANT_INACTIVE` 写到非 CANCELLED dispatch。其他批次在全部有效 recipient 的 message 已终结后，严格按上一段 reducer 处理：所有子项 SUCCESS 为 `SUCCESS`；存在 SUCCESS 与 FAILED/UNKNOWN/SUPPRESSED 混合为 `PARTIAL_SUCCESS`；无 SUCCESS/PARTIAL_SUCCESS/CANCELLED 但有 UNKNOWN 为 `UNKNOWN`；无 SUCCESS/PARTIAL_SUCCESS/CANCELLED/UNKNOWN 但有 FAILED 为 `FAILED`；所有子项 SUPPRESSED 为 `SUPPRESSED`；全体 CANCELLED 且原因一致为 `CANCELLED`。没有 recipient 的空受众不允许成功：立即请求在创建 dispatch 前拒绝，计划执行置 `FAILED`。成功与失败或抑制并存时归 `PARTIAL_SUCCESS`。PUSH mixed device outcomes 先映射为 PUSH message `PARTIAL_SUCCESS`，再按本公式汇总 batch。因此队列重试耗尽只表示停止重试，dispatch 仍根据已完成消息汇总，部分已有成功时必须是 `PARTIAL_SUCCESS`，不能覆盖为 FAILED。

消息状态为 `PENDING/RUNNING/SUCCESS/FAILED/SUPPRESSED/PARTIAL_SUCCESS/UNKNOWN/CANCELLED`；设备状态为 `SUCCESS/FAILED/SUPPRESSED/UNKNOWN/CANCELLED`。`CANCELLED` 只由取消事务写入尚未开 gate 的消息或设备，计入对应 cancelled_count；它与任何未取消终态 outcome 并存时在父层形成 `PARTIAL_SUCCESS`，不能被忽略。外部 EMAIL、PUSH、webhook 不提供 exactly-once 保证；对 UNKNOWN 的处理由下述明确的 provider capability 决定，不将不确定回执伪装成成功或事务回滚。

### 7.2 事务策略

预校验错误是配置或契约非法：模板/参数解析失败、渠道未完整覆盖、权限/租户不符、选人方案或规则缺失/停用/跨租户、当 `channelTypes` 包含 EMAIL 时收件人邮箱缺失/格式非法、webhook 配置缺失/停用/类型错误等。非 EMAIL 请求不要求邮箱。立即发送在通过全量 preflight 前不创建 dispatch，失败即零投递。计划创建时只验证配置与规则有效性，不冻结动态受众；到期执行时重新解析 Auth 受众并做上述配置校验，失败则将已有批次置 FAILED 并存脱敏原因，不调用渠道。

PUSH 没有有效设备、用户偏好关闭、目标已满足但结果为有意跳过，属于执行时业务抑制，不是配置校验错误：创建 recipient/message，写 SUPPRESSED 及原因；没有设备时不写虚构 device 行，若有设备但逐设备被抑制则为每个设备写 SUPPRESSED。若已开始实际发送，一台或多台 PUSH 设备成功、但另有设备失败/UNKNOWN，则该消息置 PARTIAL_SUCCESS；批次汇总也计入部分成功，不得因“至少一台成功”隐藏设备失败。仅当实际渠道包含 EMAIL 时，收件人无有效邮箱属于配置不合法；PUSH/SITE/webhook-only 不依赖邮箱。邮箱被偏好抑制则创建 SUPPRESSED 消息。

开始执行后每个消息明细使用可见的独立持久化边界，外部副作用完成后以当前 dispatch execution lease token/version CAS 更新 attempt/message/recipient；最后由仍持有当前 token 的 worker 聚合批次状态和 `ended_at`。不能让一次外部渠道异常回滚掉已经完成的历史记录。

## 8. 立即发送与计划发送

### 8.1 立即发送

```text
1. 解析模板和投递目标来源
2. 解析覆盖项并执行完整 preflight（包含受众、所选渠道需要的联系信息、渠道、参数和权限），全批规模在上限内
3. worker capability 可用时，以单事务先锁 `sys_notify_tenant_guard`，仅在 ACTIVE 时读取 `guard_version`，再用该值创建 WAITING dispatch、冻结 recipient/email snapshots、创建 PENDING recipient 和 WAITING queue；dispatch、recipient、queue 记录 guard version。guard 校验和所有插入同事务，非 ACTIVE 时整笔回滚；API 不分配 lease、不持有 worker ownership
4. Notify worker 以 queue/dispatch 双行 CAS claim 后进入 RUNNING，每次 lease 90 秒、每 30 秒 heartbeat；单次外部调用 timeout 20 秒且不能超过剩余 lease，消息/设备/attempt 写入均用未过期 lease fencing
5. 快速完成请求同步等待最多 60 秒；仍在运行则返回 RUNNING dispatch ID，客户端查询历史接口。相同幂等键重放超时操作
6. lease 到期后新 worker 以 reclaim CAS 接管；旧 token worker 不得更新任何业务表，对仍 IN_FLIGHT 的调用按 UNKNOWN 收敛
7. 所有明细终结后在当前未过期 lease 下 CAS 汇总状态、计数和结束时间
```

API 时间字段统一遵循项目 `LocalDateTime` / `LocalDate` 契约：`scheduledAt` 为 `LocalDateTime`，解释为租户配置时区中的本地墙上时间，数据库保存 UTC instant；租户必须配置 IANA `ZoneId`。DST 秋季重复时刻或春季不存在时刻一律拒绝并要求调用方改选无歧义时间，不静默选择 offset。服务端从数据库 UTC clock 获取创建/到期边界并归一化，未给时间或转换后 `scheduledAt <= DB_NOW` 时走立即发送。

### 8.2 计划发送

未来 `scheduledAt` 的最终入库事务先锁 `sys_notify_tenant_guard`，校验 `tenant_status=ACTIVE` 并读取 `guard_version`；同事务写入带该版本的 `WAITING` dispatch 与 queue。不能将 guard 校验和 dispatch/queue 插入拆成不同事务；若 guard 非 ACTIVE，整笔事务回滚并拒绝创建计划：

```text
sys_notify_scheduled_delivery
```

队列表逐列保存（新表 `id/tenant_id/dispatch_id CHAR(32) NOT NULL`；`tenant_guard_version BIGINT NOT NULL`；`scheduled_at DATETIME(3)/TIMESTAMP(3) NOT NULL`；`status SMALLINT NOT NULL`；`claim_count/business_retry_count/lease_version BIGINT NOT NULL`；`next_retry_at/lease_expire_at/started_at/ended_at DATETIME(3)/TIMESTAMP(3) NULL`；`cancel_reason_code VARCHAR(64) NULL`；`drain_stop BOOLEAN NOT NULL`；`terminal_reason_code VARCHAR(64) NULL`；`lease_token CHAR(32) NULL`；`last_error VARCHAR(500) NULL`；create/update 时间 NOT NULL；无隐含 DB default）：

```text
id
tenant_id
dispatch_id
tenant_guard_version
scheduled_at
status              -- WAITING/PROCESSING/RETRY_WAIT/SUCCESS/FAILED/CANCELLED
claim_count         -- worker ownership count; not business retry budget
business_retry_count -- safe, confirmed temporary failure count, maximum 4
next_retry_at
cancel_reason_code nullable -- USER_CANCELLED / TENANT_INACTIVE
drain_stop          -- tenant drain has fenced new work
terminal_reason_code nullable -- TENANT_DRAIN_STOP only for drain-stop FAILED
lease_token
lease_version
lease_expire_at
started_at
ended_at
last_error
create_time
update_time
```

队列状态码固定为 WAITING=10/PROCESSING=20/RETRY_WAIT=30/SUCCESS=40/FAILED=50/CANCELLED=60；队列表示 worker 调度执行，不表示实际送达结果，不能保存 `PARTIAL_SUCCESS/UNKNOWN/SUPPRESSED`（这些是 dispatch/message effective aggregate）。非 drain-stop 且 worker 已处理完所有工作、不存在 `PENDING/RUNNING/IN_FLIGHT` 时 queue 才终结为 `SUCCESS`，即使 dispatch/message 仍有 UNKNOWN（语义仅为 worker 正常收敛/结束）；`drain_stop=true` 且没有任何 gate/outcome、所有工作均实际取消时为 `CANCELLED/TENANT_INACTIVE`；`drain_stop=true` 且存在任一 gate/outcome（有效 UNKNOWN 也算）时为 `FAILED`，`terminal_reason_code=TENANT_DRAIN_STOP` 且 `cancel_reason_code=NULL`。其他 FAILED 表示执行无法完成，CANCELLED 仅表示全部工作未开 gate 且实际取消。队列终态后 UNKNOWN review 在独立运维生命周期继续，不重开原 queue；人工 retry 创建新 dispatch 与新 queue。UI/接口必须分别显示 `queueStatus`（queue execution status）与 `deliveryStatus`（dispatch effective delivery status），不可将 queue SUCCESS 显示成“投递成功”。唯一键 `UNIQUE(tenant_id,id)`、`UNIQUE(tenant_id,dispatch_id)`；复合 FK `(tenant_id,dispatch_id)`→dispatch，候选父键须先建立；必需索引 `(tenant_id,status,scheduled_at)`、`(tenant_id,status,next_retry_at)`、`(tenant_id,status,lease_expire_at)`。`WAITING` 要求无 lease 且 next_retry_at/lease_expire_at/ended_at NULL；`PROCESSING` 要求非空 token、expiry 且 ended_at NULL；`RETRY_WAIT` 要求无 lease、非空 next_retry_at；终态要求 ended_at 非空且 lease 清空；`CANCELLED` 时 `cancel_reason_code` 必须为 USER_CANCELLED 或 TENANT_INACTIVE，其他状态必须 NULL（legacy 非取消行仍为 NULL）；`terminal_reason_code` 仅允许在 FAILED 且为 `TENANT_DRAIN_STOP` 时非空。dispatch 与 queue 在持有 worker 时保存同一 lease token/version/expiry 和 `tenant_guard_version`；每次 claim 必须锁 guard 并要求 guard ACTIVE 且当前版本等于 queue 与 dispatch 上保存的版本，再验证 queue 和 dispatch 的 lease/version 一致；版本不一致时不得 claim/reclaim。无 owner 的 WAITING/RETRY_WAIT 都必须清空两侧 token/expiry。所有 queue SQL 使用 SMALLINT 数值绑定及 TypeHandler，不以状态名字符串作为生产谓词。业务 retry 到上限时，在同事务将队列设 FAILED、清 lease、设 ended_at，再按明细 reducer 收敛 dispatch。

`retry` 不是直接重放已终结 dispatch 的命令：接口接收终态 dispatch ID 和必填的新幂等键后创建一个新 dispatch（新 ID、新 attempt lineage），保留 `retry_of_dispatch_id` 关联。人工 retry 允许源批次为 `FAILED/PARTIAL_SUCCESS/UNKNOWN`；UNKNOWN 已确认 NOT_DELIVERED 时可 retry；仍 INCONCLUSIVE 时只能由同时具有 `NOTIFY_DISPATCH_RETRY + NOTIFY_SEND` 权限的操作者明确接受重复外呼风险，并在请求中提交 `acceptDuplicateRisk=true`、理由和源 attempt。该操作用 source attempt + active review 行锁/CAS 保证每个 review 最多创建一个 retry dispatch，保存操作者、确认时间、风险理由并写不可变审计。retry 权限不隐含 provider query 或 UNKNOWN resolve。新 dispatch 只复制旧批次 FAILED/UNKNOWN recipient-channel；PUSH `PARTIAL_SUCCESS` 仅复制失败/UNKNOWN device 子集，保留 `source_record_id`/`source_device_detail_id`/`source_attempt_id` lineage，成功和 SUPPRESSED device/message 均不重发。不重新解析动态 USER/ROLE/ORG 成员关系，不改变失败目标集合；保留原 recipient/email snapshot 的逻辑内容与 rendered payload 语义。密文不得原样复制到绑定新资源 ID 的列：可信服务须在 PII 权限与租户校验后，按原 `tenantId/dispatchId/recipientId/recordId` CryptoScope 解密，并立即以新 `tenantId/dispatchId/recipientId/recordId` scope 重新加密写入新行；不得将明文落日志、审计或临时持久化。重试固定使用原地址及原 template/variant rendered payload，不取当前模板内容。重试前重新检查租户 guard、发起人的管理/发送权限、用户当前有效状态及邮箱有效性；配置版本必须与原 `config_versions_json` 一致，否则该子项置 FAILED 且不发送。UNKNOWN 的新 attempt 只能在新 dispatch 中创建，不能在原 dispatch 内重发；自动 retry 仅适用于能证明 provider 外呼尚未开始的安全失败；任何 UNKNOWN 都不得因为 provider 幂等声明或 contract-test 通过而自动重放。操作写审计并返回新 dispatch ID。新 key 与普通 create 共用 `(tenant_id,idempotency_key)` 唯一空间，fingerprint 包含 `retryOfDispatchId` 和 `acceptDuplicateRisk` 防止不同 retry 混用。

创建计划时做无副作用的配置 preflight（模板/目标/渠道配置、权限、请求参数结构、选人方案和规则存在且启用），并冻结 template/scheme/delivery-target/channel-target 的 config_versions_json，但不冻结动态受众。到期 claim 成功后在任何渠道调用前解析当前受众、仅对 EMAIL 验证邮箱、检查创建时的配置版本，并以当前 lease token 在一个短事务中创建完整 recipient snapshots、设置 `audience_status=FROZEN`；事务提交前失败则全回滚，新的 owner 可重新解析。若解析/验证失败，dispatch 置 FAILED 并持久化脱敏 `terminal_error_code/summary`，不发送。若全部通过，后续执行不得重新解析受众；执行期间关系变化不改变本次快照。没有可用 PUSH 设备是业务抑制，不是失败。创建时 templateParams、覆盖项等必要请求信息以加密 JSON 保存；受众冻结后仍必须存 email 与 rendered message snapshot。

计划和立即 dispatch 都用数据库 worker。队列表 `scheduled_at` 永不 NULL：立即请求写 DB UTC now，计划请求写归一化后的未来 UTC instant；API 批次 `scheduled_at` 可 NULL 表示立即。每个 lease 90 秒、每 30 秒 heartbeat；单次外部调用 timeout 20 秒。worker 为 WAITING due、RETRY_WAIT due、PROCESSING expired 三类分别扫描候选并分别执行 CAS，不合并成一个 `status=?` 加 OR 谓词。锁顺序恒为 `tenant_guard → queue → dispatch`；子记录变更再按 `recipient → message/record → attempt/device` 顺序，取消/停用复用同一前缀顺序。每个 CAS 使用数据库 `CURRENT_TIMESTAMP(3)` 比较和续租，严禁应用节点时钟参与 lease 判定。队列成功 claim 后必须在同一个短事务 CAS dispatch：初次 claim 的旧 dispatch 为 WAITING 且无 lease；retry/reclaim 的旧 dispatch 为 RUNNING，且旧 lease token/version/expiry 与 queue 完全相同（RETRY_WAIT 入队前两侧一同清 token/expiry）。任一 queue 或 dispatch affected rows 非 1，整个事务回滚；提交后才可执行工作。claim_count 只计 ownership 不限次数；安全且已确认未成功的业务失败最多重试 4 次。领取 RETRY_WAIT 仅在 `business_retry_count < 4`；到上限须 CAS 停止重试并按已完成明细聚合 dispatch：

伪 SQL 中 `DB_NOW` 表示 `CURRENT_TIMESTAMP(3)`，`DB_NOW_PLUS_90S` 表示各方言的数据库加 90 秒表达式（MySQL `CURRENT_TIMESTAMP(3) + INTERVAL 90 SECOND`；PostgreSQL `CURRENT_TIMESTAMP(3) + INTERVAL '90 seconds'`）。status 参数绑定上文 SMALLINT code。候选读取后状态变化不影响正确性，由 CAS 决定唯一 owner。以下三条 queue CAS 分别执行；每条成功后，同一事务立刻执行对应 dispatch CAS：

```sql
-- WAITING due
UPDATE sys_notify_scheduled_delivery
SET status=20, lease_token=:newToken, lease_version=lease_version+1,
    lease_expire_at=DB_NOW_PLUS_90S, claim_count=claim_count+1,
    started_at=COALESCE(started_at, DB_NOW), update_time=DB_NOW
WHERE tenant_id=:tenantId AND id=:queueId AND status=10
  AND tenant_guard_version=:currentGuardVersion
  AND scheduled_at<=DB_NOW;

-- RETRY_WAIT due (also require business_retry_count < 4)
UPDATE sys_notify_scheduled_delivery
SET status=20, lease_token=:newToken, lease_version=lease_version+1,
    lease_expire_at=DB_NOW_PLUS_90S, claim_count=claim_count+1,
    update_time=DB_NOW
WHERE tenant_id=:tenantId AND id=:queueId AND status=30
  AND tenant_guard_version=:currentGuardVersion
  AND next_retry_at<=DB_NOW AND business_retry_count<4;

-- expired PROCESSING reclaim; capture old token/version before update
UPDATE sys_notify_scheduled_delivery
SET lease_token=:newToken, lease_version=lease_version+1,
    lease_expire_at=DB_NOW_PLUS_90S, claim_count=claim_count+1,
    update_time=DB_NOW
WHERE tenant_id=:tenantId AND id=:queueId AND status=20
  AND tenant_guard_version=:currentGuardVersion
  AND lease_expire_at<DB_NOW
  AND lease_token=:oldToken AND lease_version=:oldVersion;

-- The transaction already holds the ACTIVE tenant_guard row FOR UPDATE and
-- captured :currentGuardVersion. Before updating dispatch, require both stored
-- versions (queue and dispatch) equal that guard version. Each dispatch UPDATE
-- must include tenant_guard_version=:currentGuardVersion in its WHERE clause:
-- Then perform ONE corresponding dispatch CAS in the same transaction.
-- Bind :oldDispatchStatus/:oldDispatchToken/:oldDispatchVersion/
-- :oldDispatchExpiry from the locked row; use the predicates below for each
-- queue branch (new lease values must equal the successful queue CAS values).
-- WAITING branch:
UPDATE sys_notify_dispatch
SET execution_status=20, execution_lease_token=:newToken,
    execution_lease_version=execution_lease_version+1,
    execution_lease_expire_at=DB_NOW_PLUS_90S, started_at=COALESCE(started_at,DB_NOW),
    update_time=DB_NOW
WHERE tenant_id=:tenantId AND id=:dispatchId AND execution_status=10
  AND execution_lease_token IS NULL AND execution_lease_expire_at IS NULL
  AND tenant_guard_version=:currentGuardVersion;
-- RETRY_WAIT queue branch (dispatch already RUNNING but both leases were cleared):
UPDATE sys_notify_dispatch
SET execution_lease_token=:newToken, execution_lease_version=execution_lease_version+1,
    execution_lease_expire_at=DB_NOW_PLUS_90S, update_time=DB_NOW
WHERE tenant_id=:tenantId AND id=:dispatchId AND execution_status=20
  AND execution_lease_token IS NULL AND execution_lease_expire_at IS NULL
  AND tenant_guard_version=:currentGuardVersion;
-- Expired PROCESSING reclaim branch:
UPDATE sys_notify_dispatch
SET execution_lease_token=:newToken, execution_lease_version=execution_lease_version+1,
    execution_lease_expire_at=DB_NOW_PLUS_90S, update_time=DB_NOW
WHERE tenant_id=:tenantId AND id=:dispatchId AND execution_status=20
  AND execution_lease_token=:oldDispatchToken
  AND execution_lease_version=:oldDispatchVersion
  AND execution_lease_expire_at=:oldDispatchExpiry
  AND execution_lease_expire_at<DB_NOW
  AND tenant_guard_version=:currentGuardVersion;
-- The transaction already holds the ACTIVE tenant_guard row FOR UPDATE and
-- captured :currentGuardVersion. Before either CAS, require persisted queue and
-- dispatch tenant_guard_version to equal it. Queue and dispatch lease writes
-- must use the exact same new token/version/expiry. Any affected-row count != 1
-- rolls back both.
```

heartbeat 必须以 queue、dispatch 当前 token/version 一致且 expiry > DB_NOW 为谓词，CAS 延长两侧到相同 DB_NOW_PLUS_90S；任一影响行数非 1 即停止开始新工作。新 side-effect gate、heartbeat 和普通明细写入必须同时满足 tenant guard ACTIVE 且 guard version 匹配，以及 queue/dispatch 同一未过期 fencing 谓词；旧 token/version 或过期 lease 影响 0 行即不得继续。例外仅为 drain 前已提交 IN_FLIGHT gate 的外呼结算：停用 bump guard version 后仍允许原 owner 在 queue/dispatch 原 token/version 未过期时写该 gate 对应的最终 attempt/device/message outcome，但不得开后续 gate 或续 lease；其结果写入要用不可伪造的 attempt ID/claim token + 原 lease fence，并不以当前 guard version 作为结算阻断条件。若该 lease 已过期则新 owner 可 fenced 将仍 IN_FLIGHT attempts/device rows 收敛 UNKNOWN。每个逻辑渠道消息生成稳定 `delivery_key=tenantId/dispatchId/recipientKey/channelType`，该 key 跨 worker claim/channel attempt 不变；PUSH 另附稳定 `device_delivery_key=delivery_key/deviceId`。attempt number 只作 lineage，不参与 provider idempotency key。provider capability 与 contract-test version 只决定能否查询和审计，不能把 UNKNOWN 变成安全的自动重放条件；UNKNOWN 一律不得由旧 owner、reclaimer、reconciler 或 queue retry 在原 dispatch 开新 attempt。现有 SMTP/email、webhook、PUSH 默认不宣称 provider 幂等：可确定外呼未开始的错误可安全重试；调用已开始但响应不确定则标记 UNKNOWN 并告警，不自动重发。失败可重试时 queue 设 `RETRY_WAIT`、清理 queue/dispatch 两侧 lease 并设置 next_retry_at，dispatch 保持 RUNNING。

新 lease 接管时，短事务将旧 token 下仍为 IN_FLIGHT 的 attempt 和设备行各自只转换一次为 raw UNKNOWN，并创建/幂等更新其 review；已冻结 audience 保持不变。由于崩溃可能发生在 IN_FLIGHT 提交后、网络调用实际开始前，该 UNKNOWN 表示“可能未发送，也可能已发送”，默认不自动重发，接受可能漏投以避免重复副作用。UNKNOWN 产生后 5 分钟内发高优先级告警并创建 OPEN review；`due_at=opened_at+1h`。到期仍非 RESOLVED/CLOSED 则自动转 ESCALATED、通知值班 owner 并将 owner claim lease 清除；每 1 小时未处理再转派/升级一层并记录 `last_action`，直到人工接管。provider query 不支持、查无记录、超时或仍无结论均保持 UNKNOWN/OPEN 或 ESCALATED，不自动关闭。只有当前有效 queue lease owner 能为尚未发起的安全业务失败创建同 dispatch 自动 retry；UNKNOWN 后不能由旧 owner、reclaimer 或 reconciler 在原 dispatch 开下一 attempt。provider query/reconcile 以 attempt `resolution_version` + review `review_version` CAS，不依赖旧 worker lease；人工 retry 由有权限操作者新建 dispatch，并 CAS 锁定 source review/attempt。claim token/lease version 仍贯穿原 worker 对 dispatch、recipient、attempt、record、device 的执行写入。

### 8.4 UNKNOWN 运维处置闭环

UNKNOWN 不是可直接重试的失败，而是一个需要证据结论的待处置状态。系统告警、运维队列和审计必须以 `attempt_id`（PUSH 同时带 `device_detail_id`）、`delivery_key`、`tenant_id`、`dispatch_id`、`recipient_id`、`channel_type`、`provider`、`provider_message_id`（若有）和首次 UNKNOWN 时间作为关联键，禁止只用收件人地址或展示名称去重。

- **处置者**：自动 provider reconciler 只能调用 provider 明确支持的查询接口；人工处置者必须属于当前租户，拥有 `NOTIFY_DISPATCH_UNKNOWN_RECONCILE` 和批次查询权限。provider query 另需 `NOTIFY_DISPATCH_PROVIDER_QUERY`；review 查询/claim/escalate 只需 `NOTIFY_DISPATCH_QUERY`；若要创建 retry，还必须拥有 `NOTIFY_DISPATCH_RETRY + NOTIFY_SEND`；`acceptDuplicateRisk=true` 仍不能绕过租户、数据范围和当前用户有效性校验。查看解密地址或正文另需 `NOTIFY_DISPATCH_PII_VIEW`，provider 查询优先使用已保存的 provider message ID/stable delivery key，不为查询解密 PII。
- **合法结论和迁移**：`IN_FLIGHT → UNKNOWN` 只能由 lease reclaim、owner fencing 或 provider 明确返回不确定回执产生；raw `status=UNKNOWN` 与 `unknown_since` 永久不变。`UNKNOWN → effective SUCCESS` 只接受 provider 查询或人工证据 `CONFIRMED_DELIVERED`；`UNKNOWN → effective FAILED` 只接受 provider 查询或人工证据 `CONFIRMED_NOT_DELIVERED`；`UNKNOWN → effective UNKNOWN` 表示 `STILL_UNKNOWN`，只记录本次查询仍无结论。UNKNOWN 不得直接迁移为 raw `SUPPRESSED`、`CANCELLED` 或 `RUNNING`，也不得在原 dispatch 开新 attempt。已结论 effective outcome 不在普通 reconcile 请求中反向改写；出现矛盾证据时追加双方证据、保留当前 effective projection、review 置 `ESCALATED` 并进入独立人工纠正流程，不静默覆盖历史结论。
- **证据合同**：每次处置追加不可变 `sys_notify_delivery_reconciliation` 记录（或等价审计事件），至少含 `id`、`tenant_id`、`dispatch_id`、`attempt_id`、可空 `device_detail_id`、`provider`、`query_method`（`PROVIDER_QUERY/MANUAL`）、`provider_query_at`、`provider_reference`、`evidence_ref`（工单/截图/回执引用）、`evidence_hash`、`operator_user_id` 或 `operator_service_id`、`request_id`、`old_effective_outcome`、`new_effective_outcome`、`old_resolution_version`、`new_resolution_version`、`decision`、脱敏 `reason_summary`、`created_at`。原始 provider 响应、截图和 PII 不写业务表或日志；只保存脱敏摘要、引用和完整性 hash。相同租户、attempt、evidence_hash、conclusion 的重复请求幂等，不重复改变 effective projection。
- **对 attempt 与聚合的影响**：`CONFIRMED_DELIVERED` 只 CAS 目标 attempt（PUSH 为对应最新 device attempt）的 `effective_outcome=SUCCESS`；`CONFIRMED_NOT_DELIVERED` 只 CAS `effective_outcome=FAILED`；raw `status`、`unknown_since`、原始 `ended_at` 不改写。`STILL_UNKNOWN` 不改变 projection。成功/失败后立即按“最新设备结果→PUSH message→recipient→dispatch”统一 reducer 重算 counts、`UNKNOWN` 和 `PARTIAL_SUCCESS`；不因人工结论把已取消子项恢复为 provider outcome。PUSH 只更新被核对的设备，其他 UNKNOWN 设备仍保持 UNKNOWN。
- **与 retry 的关系**：只有 `CONFIRMED_NOT_DELIVERED` 或人工明确接受重复风险时，具备 retry 权限的操作者才能创建新 dispatch；新 dispatch 使用新 attempt lineage，原 UNKNOWN attempt 不在原 dispatch 内重放。若 retry 已创建后原 provider 返回相反 SUCCESS，普通 provider response 不得越过冲突规则：追加 `CONFLICT` reconciliation、保留当前 effective projection、review 置 `ESCALATED` 并标记潜在重复投递；只有独立人工纠正裁决成功 CAS 后，原批次才可重新聚合。`STILL_UNKNOWN` 不创建 retry，告警保持打开并按值班策略升级。

处置 API 只允许对当前 raw `status=UNKNOWN` 且 review 未 CLOSED 的 attempt/device 明细执行上述迁移；provider query 超时仍记录 INCONCLUSIVE；权限不足走权限拒绝，引用不存在按 not-found 处理，expected `reviewVersion/resolutionVersion` 不匹配返回 `notify.22069`，均不产生部分更新。每个结论都必须能从审计记录还原“谁在何时、以哪个 provider 查询或证据、把哪个旧 effective outcome 改成哪个新 effective outcome”；raw UNKNOWN 仍保留时，review `RESOLVED` 仅表示已有 DELIVERED/NOT_DELIVERED 有效结论，`CLOSED` 还必须记录关闭处置。

业务失败最多首次+4 次 retry，退避为 30 秒、2 分钟、10 分钟、30 分钟。`business_retry_count` 仅在明确安全、确定未成功的外呼后递增；worker crash 的 `claim_count` 不消耗额度。参数、权限、目标、租户和模板版本错误不可重试。达到上限仅关闭队列 retry；dispatch 按已完成 message 聚合，部分已有成功时必须为 `PARTIAL_SUCCESS`。用户取消：`WAITING`/`RETRY_WAIT` 以 queue+dispatch 双 CAS 原子置 CANCELLED；PROCESSING 仅在从未提交任何 attempt gate 且没有任何 raw/effective provider outcome（包括 UNKNOWN）时可取消。停用 drain 可取消尚未开 gate 的子项而保留已开 gate outcome；若同一个 dispatch 中两者并存，则该 dispatch 由 reducer 收敛为 PARTIAL_SUCCESS，不能返回 CANCELLED。取消入口按 `tenant_guard → queue → dispatch → recipient → message/record → attempt/device` 锁序，并在同一事务检查当前 lease/version；只有所有 eligible pending 明细都能 CAS 到 CANCELLED 才提交，否则整笔回滚。成功取消时把尚未开 gate 的 recipient/message/device/queue 置为 `CANCELLED`，每一层写 `cancel_reason_code=USER_CANCELLED`；dispatch 仅在所有明细均 CANCELLED、无任何 gate/outcome 时置 CANCELLED 并写相同原因。相同原因的重复取消幂等返回已取消结果；不同原因或与 claim/gate 竞态冲突返回状态冲突。取消与既有终态 outcome 并存时 dispatch 不得置 CANCELLED，必须按 reducer 汇总。只要任一 gate 已提交（无论其后已 SUCCESS/FAILED/UNKNOWN，raw/effective UNKNOWN 也算），用户取消返回完整错误码 `notify.22056`，明确未取消；已提交的 provider 调用由当前 owner 结算。租户停用与用户取消不同：drain 先递增 guard version 并持久化 queue `drain_stop=true`，禁止新 claim/reclaim 和新 attempt gate；每个尚未开 gate 的 message/device 置 `CANCELLED/TENANT_INACTIVE`。recipient/dispatch 等聚合父行仅在全部子项均以同一原因 CANCELLED 时自身置 CANCELLED 并保存原因；混有任一 gate/outcome（有效 UNKNOWN 也算）时按 reducer 得到真实状态，取消与非取消混合为 PARTIAL_SUCCESS，并清空父行原因。queue 的 `drain_stop=true` 且零 gate/outcome、所有工作均实际取消时置 `CANCELLED/TENANT_INACTIVE`；若有任何 gate/outcome，则置 `FAILED`、`terminal_reason_code=TENANT_DRAIN_STOP` 且取消原因 NULL，dispatch 仍由明细 reducer 得真实结果。重复或更旧的停用事件（重复 eventId 或不递增 tenantStatusVersion）为幂等 no-op，不重复 bump guard version 或重写明细。

Scheduler 只注册一个固定频率 Notify 唤醒 job，不为单条计划创建 Cron。专用 Notify worker deployment 提供固定的 `NotifyScheduledDeliveryJobHandler implements INebulaJobHandler`，以 `@NebulaScheduledJob` 注册 `notify.scheduled-delivery-wakeup`；该 handler 必须是 Spring bean，注册表只枚举已装配的 `INebulaJobHandler`。平台上下文触发时可调用 `SchedulerTenantFanoutService.dispatch(jobCode)`，由 fanout 枚举 ACTIVE tenant ID、为每个租户建立独立 `TenantContext.runAs(tenantId)`/requestId/短事务并执行同一个 handler；handler 在租户上下文分支只扫描当前租户 queue、执行 queue/dispatch CAS claim，不得再次调用 fanout，避免递归。若部署不使用 Scheduler fanout，也可由 Notify worker 自己执行等价的 keyset tenant scanner，但两种模式必须二选一，不能重复执行。handler 不在纯 API service 装配；单体由 `nebula-app-starter` 装配 scheduler local/Quartz 与 handler，独立 worker 必须装配同一组依赖。Quartz 的 `definitionRef`/JobKey/TriggerKey name 由调用时 `TenantContext` 决定：平台 startup sync 的上下文得到 `0:jobCode`，租户作用域得到 `tenantId:jobCode`，无租户上下文则为裸 `jobCode`；`jobCode` 本身仍是平台 scheduler definition 的业务编码，不能把 `0:` 当作所有租户的固定命名空间。平台 CRUD 更新或 reconcile 必须显式在 platform context 执行并复用同一 definitionRef 规则，否则无上下文的管理调用可能产生裸 `jobCode`，与 startup sync 的 `0:jobCode` 分叉；需增加 Quartz key 一致性测试覆盖 startup、平台更新和租户作用域三条路径。worker 心跳在 capability registry 中登记 `READY` 和 lease expiry；未来计划创建若没有未过期 READY worker 返回 `notify.22058`，不创建半成品计划。多实例依靠数据库 CAS 而不是进程锁。

## 9. API 契约

### 9.1 发送

```text
POST /api/notify/dispatches
```

独立的新请求为 `CreateNotifyDispatchReq`：`templateCode` 必填 string 1..100；`templateParams` optional object；`subject/content` optional string；`channelTypes` 必填且去重 1..6 enum；`deliveryTargetOverrides` optional list 1..200；legacy recipient/channel fields 可选但与新 overrides 不可混用；`scheduledAt` optional `LocalDateTime`（按租户 IANA `ZoneId` 解释为本地墙上时间，DST gap/overlap 拒绝）；`idempotencyKey` optional string 1..128 且 blank 归 NULL。所有字段设 `@Schema` 并做 Bean Validation。转换为 `CreateNotifyDispatchCommand`。返回 `ApiResult<NotifyDispatchResp>`，Resp 包含 `dispatchId:string`、`deliveryStatus:DispatchStatus`（dispatch effective delivery status）、`queueStatus:QueueStatus|null`（WAITING/PROCESSING/RETRY_WAIT/SUCCESS/FAILED/CANCELLED，worker execution status）、`workerStatus:WorkerStatus`（`NOT_ASSIGNED/RUNNING/ENDED/UNAVAILABLE`）、`queueDrainStop:boolean`、`queueTerminalReason:string|null`（仅展示非 PII 的 `TENANT_DRAIN_STOP` 等稳定码）、`scheduledAt/startedAt/endedAt:LocalDateTime|null`（出参为项目统一的 ISO-8601 LocalDateTime，不带 offset；租户 IANA ZoneId 由租户上下文确定）、`recipientCounts/messageCounts/deviceCounts:CountSummary`（total/success/partialSuccess/failed/suppressed/unknown/cancelled 均为 non-negative long；适用层除外值为 0）、`idempotentReplay:boolean`。`queueStatus=SUCCESS` 绝不表示 `deliveryStatus=SUCCESS`；UI/API 必须分别标注“worker 执行状态”和“投递有效状态”。立即请求在同步等待期限内返回终态；超时则返回 `queueStatus=PROCESSING` 与 dispatch ID，未来计划返回 `queueStatus=WAITING`。现有 `/api/notify/send`、`INotifyService.sendNotify` 和 Notify Feign 保持 `List<NotifySendResultDto>` 原契约与行为，不可直接改响应类型；旧入口仅支持立即发送。

### 9.2 计划管理

```text
POST /api/notify/dispatches/page
POST /api/notify/dispatch-recipients/page
POST /api/notify/dispatch-records/page
POST /api/notify/dispatch-push-details/page
POST /api/notify/dispatch-unknown-reviews/page
POST /api/notify/dispatch-unknown-reviews/detail
POST /api/notify/dispatch-unknown-reviews/claim
POST /api/notify/dispatch-unknown-reviews/escalate
POST /api/notify/dispatch-unknown-reviews/provider-query
POST /api/notify/dispatch-unknown-reviews/resolve
POST /api/notify/dispatch-cancellations
POST /api/notify/dispatch-retries
```

资源路径在 `/api` 后最多三段，所有分页均为 POST 并继承 `BasePageReq`；父级 ID 一律在 JSON body，不放在深层路径。分页成功响应严格为 `ApiResult<PageResp<NodeResp>>`；`PageResp` 仅含 `data`（当前页 list）和 `total`（总条数），各端点按 9.3 的 endpoint-specific 默认值及排序白名单执行，白名单外字段由 Controller/Service 在调用分页构建器之前拒绝，不能依赖 `BasePageReq` 的通用字段正规化。时间过滤统一 `[startTime,endTime)` 与租户时区/DST 约定。每个 Req 字段添加 `@Schema` 与校验，Controller 使用 `@Valid`；Resp 对 PII 脱敏规则逐字段注明。ApiResult advice 统一包装成功/错误；新增/重放通过响应内 `idempotentReplay` 区分，不自造 HTTP 状态；状态冲突/无效请求走模块错误码/标准 validation；不存在或越权 ID 同样返回 not-found，避免泄露存在性。新增 Feign 方法沿用 `ApiResult` envelope，既有方法不变。

UNKNOWN review 操作端点的请求/响应合同如下；所有 `reviewVersion`、`resolutionVersion` 都是必填的 expected CAS 版本，服务端版本不匹配时整笔回滚并返回 `notify.22069`，不产生部分更新：

| Endpoint | Req 关键字段 | Resp 与幂等/冲突语义 |
|---|---|---|
| `POST /api/notify/dispatch-unknown-reviews/detail` | `reviewId` 或 `attemptId` 二选一；`dispatchId` 必填；`includeEvidence:boolean` | `NotifyUnknownReviewDetailResp` 返回 raw `status/unknownSince`、当前 `effectiveOutcome`、`reviewStatus/reviewVersion`、`resolutionVersion`、provider capability、queueStatus/deliveryStatus、脱敏 reconciliation 列表；不存在/越权统一 `notify.22054`。 |
| `POST /api/notify/dispatch-unknown-reviews/claim` | `reviewId`、`expectedReviewVersion`、`claimLeaseSeconds`（30..900） | 成功返回 `ownerUserId/ownerLeaseExpireAt/reviewVersion`；同一 owner + 同一 expected version 的重放幂等，其他有效 owner 竞争返回 `notify.22071`；expected `reviewVersion` 已过期返回 `notify.22069`。 |
| `POST /api/notify/dispatch-unknown-reviews/escalate` | `reviewId`、`expectedReviewVersion`、非空 `reason` | 成功返回 `ESCALATED` review；已 ESCALATED 的同 reason 重放幂等；已有 DELIVERED/NOT_DELIVERED 有效结论返回 `notify.22068`，CLOSED 等当前生命周期不允许操作返回 `notify.22055`，expected 版本冲突返回 `notify.22069`。 |
| `POST /api/notify/dispatch-unknown-reviews/provider-query` | `reviewId`、`attemptId`、`expectedReviewVersion`、`expectedResolutionVersion`、`providerQueryId/reference` | 仅 provider capability 为 QUERYABLE 且具 `NOTIFY_DISPATCH_PROVIDER_QUERY`；provider 结果映射 `DELIVERED/NOT_DELIVERED/INCONCLUSIVE/CONFLICT`，返回 raw UNKNOWN 不变、effective outcome、父级 projection/version 和 reconciliationId；provider 明确不支持查询返回 `notify.22067`，超时/查无记录按 INCONCLUSIVE 保持 OPEN/ESCALATED。 |
| `POST /api/notify/dispatch-unknown-reviews/resolve` | `reviewId`、`attemptId`、expected 两版本、`conclusion=CONFIRMED_DELIVERED/CONFIRMED_NOT_DELIVERED/STILL_UNKNOWN`、非空 `reason`；前两者必须有 `evidenceRef` + `evidenceHash`，操作者身份由登录态取得 | 需要 `NOTIFY_DISPATCH_UNKNOWN_RECONCILE`；只 CAS effective outcome，不改 raw status/unknownSince；`STILL_UNKNOWN` 不改变 projection；成功结论返回 `reviewStatus=RESOLVED` 与 reconciliationId，重复 evidence 幂等，已解决/版本冲突/证据缺失/非法结论分别 `notify.22068/22069/22070/22072`。 |

`claim` 只取得 review lease，不取得 worker queue lease；`provider-query` 和 `resolve` 不要求旧 worker lease，但必须锁 attempt/device 与 review，并以两个 expected 版本 CAS。普通 provider late response 若与已确认 conclusion 相反，只创建 `CONFLICT` reconciliation、保留当前 effective projection 并升级 review，不能直接返回 SUCCESS/FAILED；独立人工纠正流程使用同一 resolve contract 并在审计中标记 correction。创建 retry 仍走 `POST /api/notify/dispatch-retries`，需 `NOTIFY_DISPATCH_RETRY + NOTIFY_SEND`，并以 source review/attempt CAS 保证最多一个 retry dispatch。

新增错误码按 `docs/spec/07-exception.md` 的数字 registry 登记：幂等冲突 `notify.22053`、dispatch 不存在/状态冲突 `notify.22054/22055`、取消过晚 `notify.22056`、重试拒绝 `notify.22057`、worker 不可用 `notify.22058`、linked legacy record 禁删 `notify.22059`、UNKNOWN reconciliation 不支持/已解决/版本冲突/证据缺失/重试冲突/非法结论分别 `notify.22067`–`notify.22072`。实现时逐项在 `NotifyErrorInfo` 和中英文 i18n 登记。新增权限码必须同时登记 `NotifyButtonCodes`/`NotifyApiCodes`、权限种子与审计覆盖测试；`NOTIFY_DISPATCH_QUERY`、`NOTIFY_DISPATCH_CANCEL`、`NOTIFY_DISPATCH_RETRY`、`NOTIFY_DISPATCH_UNKNOWN_RECONCILE`、`NOTIFY_DISPATCH_PROVIDER_QUERY`、`NOTIFY_DISPATCH_PII_VIEW`、`NOTIFY_DELIVERY_TARGET_MANAGE` 和 `NOTIFY_RECIPIENT_SELECT` 不得仅以文档常量存在。

分页请求体包含时间范围、模板、投递目标、状态、请求 ID、接收人和分页参数。权限矩阵为：发送/计划创建 `NOTIFY_SEND + NOTIFY_RECIPIENT_SELECT`；批次与明细读取 `NOTIFY_DISPATCH_QUERY`；UNKNOWN review 查询/claim/escalate 使用 `NOTIFY_DISPATCH_QUERY`；provider query 另需 `NOTIFY_DISPATCH_PROVIDER_QUERY`，人工 resolve/review 另需 `NOTIFY_DISPATCH_UNKNOWN_RECONCILE`；取消 `NOTIFY_DISPATCH_CANCEL`；重试 `NOTIFY_DISPATCH_RETRY + NOTIFY_SEND`；目标配置管理单独 `NOTIFY_DELIVERY_TARGET_MANAGE`。retry 不隐含 UNKNOWN reconcile/provider query。上述权限均不隐式授予历史查询。inactive tenant 可查阅和核对已有 UNKNOWN，但不允许新建 retry dispatch。页面按钮码按项目权限种子注册，Feign/API 仍执行服务端准入。直接按 dispatch/recipient/record/device/review ID 读取时，逐层联结 tenant_id 与 parent dispatch，不存在/越权一律同 404。查询者也须在 dispatch 的冻结 recipient 集合上通过当前 `AUTH_USER` scope 检查；scope 超出则整页拒绝，不返回部分节点。webhook-only recipients 需额外 target-management scope。历史中的消息内容、email、URL 以及敏感证据引用只对 `NOTIFY_DISPATCH_PII_VIEW` 解密/查看，普通 query 只得脱敏数据；该权限另行独立授予并审计。取消、resolve 和重试服务端重新校验租户、权限和当前状态。

### 9.3 历史分页字段合同

所有分页请求均继承 `BasePageReq`（`pageNum=1`、`pageSize=20`、`1≤pageNum`、`1≤pageSize≤100`，必须由 Bean Validation 或等价统一 validator 强制；`orderName/orderType` 按下述组合规范化）。时间过滤采用租户时区下的 `[startTime,endTime)` 并拒绝 DST gap/overlap、`startTime > endTime`。排序字段由 Controller/Service 显式映射白名单到 SQL 列，不能只依赖 `BasePageReq` 通用 normalize；无 `orderName` 时忽略单独 `orderType` 并取 endpoint 默认；合法 `orderName` 配缺失/null/blank `orderType` 时用 DESC；合法字段 + asc/desc 任意大小写时按该方向排序；空/缺失 `orderName` 视作未传；非法 `orderName` 或非 asc/desc `orderType` 返回参数错误，不得静默退回或按 DESC。每个自定义主排序都必须追加唯一 `id` 同方向 tie-break。对外 DTO 统一使用 `deliveryStatus` 表示 effective delivery status；dispatch 使用 `DispatchStatus`，recipient/message/device 使用不含 queue 生命周期值的 `DeliveryStatus`。数据库内部的 `execution_status` 可以保留，但不得直接作为对外字段名。endpoint 默认及排序白名单如下，端点表定义优先于全局缺省。均返回 `ApiResult<PageResp<...Resp>>`，其中 envelope 内 `data` 为当前页数组、`total` 为符合筛选条件的总数；分页响应不重复回传 pageNum/pageSize。

| Endpoint | Req 专属字段（除 BasePageReq） | Resp / `orderName` 白名单（DTO 名→SQL 列）/默认排序 |
|---|---|---|
| `POST /api/notify/dispatches/page` | `startTime/endTime:LocalDateTime`、`templateId:String`、`deliveryTargetId:String`、`deliveryStatus:DispatchStatus`、`requestId:String`、`createdByUserId:String` | `ApiResult<PageResp<NotifyDispatchResp>>`；`createTime→create_time`、`scheduledAt→scheduled_at`、`startedAt→started_at`、`endedAt→ended_at`；默认 `createTime DESC,id DESC` |
| `POST /api/notify/dispatch-recipients/page` | 必填 `dispatchId:String`；可选 `nodeType:RecipientNodeType`、`deliveryStatus:DeliveryStatus`、`keyword:String`（接收人/目标名称） | `ApiResult<PageResp<NotifyDispatchRecipientResp>>`；`recipientKey→recipient_key`、`createTime→create_time`；默认 `recipientKey ASC,id ASC` |
| `POST /api/notify/dispatch-records/page` | 必填 `dispatchId:String`；可选 `dispatchRecipientId:String`、`channelType:ChannelType`、`sendStatus:SendStatus`、`startTime/endTime:LocalDateTime` | `ApiResult<PageResp<NotifyDispatchRecordResp>>`；`createTime→create_time`、`sendTime→send_time`；默认 `createTime DESC,id DESC` |
| `POST /api/notify/dispatch-push-details/page` | 必填 `dispatchId:String`、`recordId:String`；可选 `sendStatus:SendStatus`、`deviceId:String`、`startTime/endTime:LocalDateTime` | `ApiResult<PageResp<NotifyPushDetailResp>>`；`createTime→create_time`、`deviceAttemptNo→device_attempt_no`；默认 `createTime DESC,id DESC` |
| `POST /api/notify/dispatch-unknown-reviews/page` | `dispatchId/attemptId/status/provider/unknownSinceStart/unknownSinceEnd` 可选 | `ApiResult<PageResp<NotifyUnknownReviewResp>>`；`openedAt→opened_at`、`dueAt→due_at`、`status→status`；默认 `dueAt ASC,id ASC`；`unknownSinceStart/unknownSinceEnd` 过滤 attempt/device raw `unknown_since`，按租户 IANA 时区解释并转换为 UTC，使用 `[start,end)`，DST gap/overlap 拒绝 |

父 ID 均从 body 收取并逐层联结 tenant_id/parent dispatch；设备明细必须同时验证 record 属于该 dispatch。节点展开必须按需分页，禁止一次返回整个批次所有设备。自定义排序字段只可取表中白名单，SQL 列名由服务端枚举映射；排序方向合法化后，必须在同一查询中追加同方向 `id`。其他 filter 仅为精确/受控模糊匹配，不接受任意 SQL 字段或 order expression。

### 9.4 投递目标管理

```text
POST /api/notify/delivery-targets
PUT  /api/notify/delivery-targets/{id}
DELETE /api/notify/delivery-targets/{id}
POST /api/notify/delivery-targets/page
GET  /api/notify/delivery-targets/{id}
```

写接口必须校验选人方案、渠道目标、渠道类型和租户边界。删除被模板或计划引用的目标时拒绝删除或执行明确的停用策略；历史批次始终使用快照。

## 10. 前端交互

### 10.1 投递历史

历史主页面显示批次：

```text
计划时间、开始时间、结束时间、模板、投递目标、状态、总数、成功数、失败数、抑制数
```

批次详情采用树形表格：

```text
人员/渠道目标
├── SITE / EMAIL / PUSH / webhook 消息
└── PUSH 消息
    ├── device-a
    └── device-b
```

人员节点使用名称快照，消息节点使用渠道、状态、开始/结束时间和失败原因；设备明细按需展开并分页。非用户 webhook 目标作为 `CHANNEL_TARGET` 节点显示，不能冒充用户。

### 10.2 发送表单

现有发送辅助逻辑补齐 PUSH 用户渠道。发送表单新增：

- 默认使用模板投递目标；
- 临时覆盖项选择器，支持用户/角色/组织/投递目标/渠道目标；
- 立即发送或指定时间；
- 发送前展示最终按渠道展开的预览和校验错误。

前端不承担租户、权限、组织闭包和渠道类型校验；所有最终规则由服务端重校验。

## 11. 租户、安全与审计

- 所有 Auth 规则、Notify 目标、批次、人员、消息和计划表都带 `tenant_id` 并使用现有租户 SQL 过滤；
- 平台模板只允许 `delivery_target_id IS NULL`；
- webhook 凭据只在渠道目标表保存，历史记录仅保存脱敏 receiver 和名称快照；
- 用户/组织/角色/渠道目标的“可使用”权限由服务端校验；
- fanout 仅为 ACTIVE 租户建立独立 TenantContext/requestId/事务并扫描队列；租户在扫描前已经 inactive 时，只增加该 fanout invocation 的内存 `skippedTenantCount`，不写 Notify dispatch/queue 状态，也不承诺 Scheduler 为该租户持久化 `SKIPPED` run。控制面租户状态变为非 ACTIVE 时发布带 `tenantId,eventId,tenantStatusVersion` 的幂等 outbox 事件；Notify 本地 `sys_notify_tenant_guard` 是唯一 gate 线性化行，列为 `tenant_id CHAR(32) PK`、`tenant_status SMALLINT`、`tenant_status_version BIGINT NOT NULL`、`guard_version BIGINT NOT NULL`、`last_event_id CHAR(32) NULL`、`drain_state SMALLINT`、`deactivation_ack_at DATETIME(3)/TIMESTAMP(3) NULL`、`create_time/update_time`。状态码固定为 `ACTIVE=10/INACTIVE=20`，drain 状态为 `NONE=10/BEGIN_DRAIN=20/BLOCKED=30`；事件 consumer 以短事务锁该 guard 行，忽略重复 eventId/不增版本事件，只接受更大 tenantStatusVersion；停用先 CAS `drain_state=BEGIN_DRAIN`、`tenant_status=INACTIVE`、`guard_version+1`，阻止新计划与新 side-effect gate，再按同一锁序取消 WAITING/RETRY_WAIT queue 及未开 gate 的 recipient/message/device；仅实际状态变更为 CANCELLED 的行写 `cancel_reason_code=TENANT_INACTIVE`。queue/dispatch 仅在自身 status=CANCELLED 时保存取消原因；混有已完成 provider outcome 的父行按 reducer 收敛为 PARTIAL_SUCCESS 并清空其原因。已开 gate 外呼可结算，之后未开 gate 的工作取消；consumer 必须等已开 gate 均结算或 fenced 为 UNKNOWN、并完成所有未开 gate 项取消/queue drain-stop 后，才写 `drain_state=BLOCKED`、`deactivation_ack_at` 并回 ACK。恢复 ACTIVE 事件也必须使用严格递增的 `tenantStatusVersion`；`tenant_status_version` 仅用于过滤旧/重复控制面事件，`guard_version` 才是 Notify 本地 fence 版本，队列和 dispatch 保存的 `tenant_guard_version` 必须与其匹配后才可 claim 或开 gate。ACTIVE 恢复只推进相应版本/status，不恢复旧批次。控制面与 Notify 跨库没有原子提交：控制面状态提交后至 Notify 收到并 ACK 之间存在有界传播窗口，控制面必须以 outbox 重试投递并暴露 ACK 延迟；窗口中 Notify 仍可能按旧 ACTIVE guard 开 gate，不能宣称零窗口强一致或跨库线性化。claim 和每个 gate 都先锁同一 guard 行并验证 ACTIVE/version，再按 `tenant_guard → queue → dispatch → recipient → message/record → attempt/device` 锁序完成 CAS；因此 Notify 本地开始 drain 后无新 gate 可以越过该 guard。
- 所有取消、重试、手工发送和配置变更写入现有审计体系；
- 日志不得输出模板敏感参数、push token、webhook 凭据或完整 URL 查询参数。

## 12. 兼容与迁移

1. 新增表和 nullable 关联列，不删除旧 `sys_notify_record` / `sys_notify_push_record_detail`；旧批量 record delete 对未关联 legacy record 保持原行为；关联 dispatch 的 record 一律拒绝硬删除并返回稳定 `notify.22059`，不级联删除 push details、不改历史计数。历史保留由 dispatch 保留策略单独清理，必须以整批原子归档/删除并验证 retention policy；
2. 老模板的 `delivery_target_id` 保持 NULL，继续支持旧显式接收人字段；
3. 老记录无法可靠还原调用批次，不按时间窗口猜测；可选地为每条老记录建立 synthetic legacy dispatch，页面标注“历史批次不可还原”；
4. 保留旧 `/records/page` 和 `/records/{id}` 明细接口；新页面优先使用 dispatch 接口；
5. 新增 MySQL、PostgreSQL 增量脚本和全量初始化脚本；脚本必须可重复执行并包含索引、宽度和平台模板约束；
6. 公告现有 USER/ROLE/ORG 值按 code 匹配，不在本次通知投递迁移中直接改写；如果后续统一为 ID，单独提供公告数据迁移和读写兼容方案。

## 13. 测试清单

### Auth

- USER/ROLE/ORG 并集、稳定排序和去重；
- 组织包含/不包含下级；
- 禁用用户、无效规则、跨租户规则严格失败；
- 本地和远程 resolver 契约一致；
- 远程端点租户头和 HMAC 校验。

### Notify 目标与发送

- 模板默认目标为空/存在；
- 空覆盖使用模板目标，非空覆盖完全替代模板；
- 混合覆盖项统一归一化、去重、渠道类型校验；
- 指定渠道缺目标时零投递；
- 旧字段兼容和新旧冲突拒绝；
- webhook 凭据不进入 DTO、记录或日志；
- PUSH 用户渠道会查设备并生成设备明细。

### 批次与计划

- dispatch 状态机和明细聚合状态；
- 外部副作用后部分成功仍保留完整历史；
- worker CAS 只允许一个实例领取；
- 租约过期恢复、重试退避、取消竞态和幂等键；
- 未来计划时间使用 UTC 保存，过去时间立即执行；
- 执行时解析受众并冻结快照；
- inactive 租户不执行待发通知。

### API 与前端

- 分页请求/响应契约、权限拒绝和租户隔离；
- 批次列表、人员节点、消息节点和 PUSH 设备按需展开；
- 发送表单覆盖项、计划时间和 PUSH 渠道；
- 现有记录 API 回归；
- Java 单元/集成测试、MySQL/PostgreSQL/H2 迁移验证、Web 单元测试和构建检查。

## 14. 实现顺序

1. 先提交本设计、领域词汇和错误码/权限清单；
2. Auth API 契约、方案表、规则 CRUD、resolver 本地实现及远程内部适配；
3. Notify 投递目标表、CRUD、模板 `delivery_target_id` 和服务端校验；
4. 覆盖项归一化、统一目标解析和即时发送内部原语；
5. dispatch/recipient/record 关联、PUSH 设备历史、状态聚合；
6. scheduled delivery 表、CAS worker、固定 Scheduler 任务、取消/重试；
7. 历史分页 API、发送 API 返回 dispatch、兼容旧记录 API；
8. Web 投递目标/发送/历史树表页面；
9. 增量 SQL、全量 SQL、测试、质量检查和文档同步。

## 15. 关键取舍

### 15.1 为什么不为每条通知创建 Scheduler Cron

每条业务通知的时间点、取消、重试和租约是 Notify 的业务状态；把它们变成大量独立 Cron 会把状态拆到两个系统，增加重复执行和恢复复杂度。Notify DB queue + 固定 worker 具有可恢复、可幂等和可审计的本地性。

### 15.2 为什么默认执行时解析收件人

选人方案引用的是动态组织和角色关系。计划创建后到实际发送前可能发生人员变动；执行时解析能让计划反映实际业务受众，同时通过 recipient 快照保证历史不可变。若未来需要冻结创建时受众，可增加显式策略字段，不改变默认语义。

### 15.3 为什么显式保存投递人员层

只在查询时 `GROUP BY receiver_user_id` 无法稳定保存用户名称、非用户 webhook 节点和人员级汇总，也让树形分页难以实现。显式 `dispatch_recipient` 让“批次 → 人员/目标 → 消息 → 设备”成为真实、可索引和可审计的层级。
