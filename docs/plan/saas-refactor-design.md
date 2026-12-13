# NEBULA SaaS 公共能力重构：总体设计与改造说明

> 状态：**已实施**（2026-07，分支 `feat/saas-platform-refactor`）。本文保留为设计记录；与代码不一致时以代码为准。
> 范围：业务字典、系统参数、定时任务、附件存储、第三方登录（含后续租户自配微信小程序），以及 `web/`、`control/`、`mobile/` 三端配合。
> 前置结论来自：`docs/plan/saas-common-capabilities-research.md`（现状体检）、`docs/plan/saas-refactor-options.md`（业界方案）、`docs/plan/oauth2-identity-tenant-resolution.md`（身份与租户识别）。
> 已确认的约束：单体默认内嵌 `-local`；缓存默认 Redis；**代码是真源**（文档跟随代码）；保留默认租户概念。

---

## 0. 结论摘要

1. **一套继承内核，四个使用者。** 字典、参数、任务参数、登录提供商配置，统一采用「平台行（`tenant_id='0'`）+ 租户行覆盖」。不是四套各自实现，而是一个 `PlatformOverridableConfig` 内核 + 四份适配。
2. **默认租户保留，并且它就是单租户模式下的全部世界。** 单租户不是另一套数据模型，而是 `nebula.tenant.enabled=false` 时 `TenantIdResolver` 恒定解析到 `default-tenant-id`。因此**单 → 多切换不需要迁移业务数据**，只需补齐域名、状态、权限。
3. **`__system__` 直接删除，不保留过渡期。** 模板只来自代码内置模板与 `auth_tenant_template`，平台数据只存在于 `tenant_id='0'`；字典、参数、通知模板同批切成平台行 + 租户覆盖，避免"模板租户 / 平台行"两套系统级语义长期并存。
4. **定时任务加独立表，不复用 `sys_param`。** 任务参数是「带 JSON Schema 的文档」，有版本、有级联、有独立权限；塞进通用 KV 参数表会同时污染两边。
5. **存储直传只对对象存储开放。** `filesystem`/`db` 永远走中转；对象存储采用"quarantine + 短时凭证 + 配额预留 + HEAD 复核 + 生命周期"五件套，防爆破的经济学才成立。
6. **第三方登录必须先定租户，再走 OAuth。** Web 靠子域名，移动端靠租户码/深链，小程序靠 `appId` 反查；`openid/unionid` 只回答"这个人是谁"，永远不回答"进哪个企业"。
7. **开户模板要独立设计。** 不能继续"复制 `__system__` 这个租户"，而要"版本化模板 + 步骤表 + 状态机"；核心规则是**身份与授权复制、配置与目录引用**。
8. **控制平面必须补齐平台配置页面。** 平台行不能只有数据没有入口：字典/参数/任务/存储/登录/通知/模板/审计八类各有一页，加上租户详情的"开通步骤/配置覆盖"两个页签，闭环才成立。
9. **风险不在功能，在迁移与边界。** 最危险的四处：`tenant_id='0'` 与现有租户插件/唯一键的冲突、平台行被租户写入、存量"复制行"让平台升级失效、密文 AAD 未绑定租户导致跨层复制。

---

## 1. 总体模型

### 1.1 两个特殊标识：平台层（`'0'`）与默认租户（`__system__` 直接删除）

| 标识 | 值 | 语义 | 能否登录 | 有域名 | 数据范围 |
|---|---|---|---|---|---|
| 平台层 | `tenant_id = '0'`（常量 `TenantScopes.PLATFORM`） | 平台默认配置行的归属者 | 否 | 否 | 只存配置类数据 |
| 默认租户 | `nebula.tenant.default-tenant-id`（现为 `0194f3c8…0100`） | 第一个**普通**租户 | 是 | 是（多租户下必配） | 完整业务数据 |

**本次直接删除 `__system__`，不设过渡期。** 原因：

- `__system__` 本质是"一个被当作模板的租户"，正是业界明确反对的"复制客户工作区"模式；
- 它同时承担了三种职责（模板源、平台数据容器、平台登录上下文），职责混乱；
- 保留它就必须长期维护"模板租户 vs 平台行"两套语义，与"最终版本"目标冲突。

删除后：

- 模板来自**代码内置模板 + `auth_tenant_template`**（见 §1.7），不再读任何租户；
- 平台级数据只存在于 `tenant_id='0'`；
- 平台登录（`LoginServiceImpl#doPlatformLogin`）改为 `runAs(PLATFORM)`，不再借用 `__system__`；
- `TenantProperties.systemTenantId`、`TenantContext.runAsSystem/configureSystemTenantId`、`TenantResolver` 里的 `SYSTEM_TENANT_ID` 分支全部删除。

存量依据：`TenantProperties.java:50`、`TenantContext.java:18/47/53/89/117`、`TenantResolver.java:29/93-95`、`LoginServiceImpl.java:303`。

**新增硬约束（写入 `docs/spec/12-multitenancy.md`）：**

- `'0'` 是保留租户 ID，创建/导入租户时必须拒绝；
- `'0'` 不可作为 `default-tenant-id`；
- `'0'` 不可出现在令牌、会话、`X-Tenant-Id`、域名解析结果中；
- 任何返回给前端的 `tenantId` 都不得为 `'0'`。

### 1.2 为什么用 `'0'` 而不是新增 `scope` 列

- 所有配置表已有 `tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> '')`，`'0'` 天然满足约束，**零 DDL 改动**即可表达平台层。
- 唯一键 `(tenant_id, code)`、`(tenant_id, param_key)` 等已经以租户打头，平台行天然获得独立命名空间。
- 缓存键已有 `tenantId::` 前缀机制（`TenantAwareCache`），`'0'` 会自动获得独立命名空间。
- 代价：`'0'` 会被租户插件当作普通租户过滤，必须显式做"平台作用域"读写（见 1.4）。

> **CHAR(32) 提示**：MySQL/PG 的 `CHAR` 会补空格、读取时去尾空格，`'0'` 在比较与索引上均正常；但**禁止手写字符串字面量**，统一用常量，避免某处写成 `"0 "` 或 `'00'` 造成静默不匹配。若后续在某个驱动上遇到补位问题，可整体切换为 32 位全零哨兵 `00000000000000000000000000000000`——因此常量必须只有一处定义。

### 1.3 默认租户与单/多租户切换

> 开户模板的完整设计见 §1.7；本节只说明"默认租户"在单/多租户中的位置。

**核心结论：单租户 = 多租户的一个特例，且这个等式在当前代码里已经成立，只是没有被写成契约。**

现状机制：`TenantIdResolver.resolve()` 在 `enabled=false` 且无上下文时返回 `default-tenant-id`（`TenantIdResolver.java:21-34`）；MyBatis 租户插件在单租户下**仍然注册**，用同一个默认租户过滤（`docs/spec/12-multitenancy.md:1013-1014`）。所以单租户写下的每一行，`tenant_id` 都等于默认租户 ID。

| 场景 | 数据表现 | 需要做什么 |
|---|---|---|
| 单租户运行 | 全部业务行 `tenant_id = default` | 无需特殊处理 |
| 单 → 多切换 | 存量行自动成为"默认租户的数据" | ① 为默认租户补 `auth_tenant_domain`；② 状态置 `ACTIVE`；③ 校验菜单/角色/权限完整；④ 初始化平台行 `'0'`；⑤ 打开 `nebula.tenant.enabled=true` |
| 多租户运行 | 每个租户各自 `tenant_id` | 默认租户只是其中之一 |
| 多 → 单切换 | 只允许默认租户数据可见，其他租户数据**保留不删** | ① 确认默认租户存在且 `ACTIVE`；② 关闭开关；③ 其他租户数据进入"冷存"，重新开启即可恢复 |

**现有保护与需补齐的部分：**

1. **删除/停用已有保护**：`PlatformTenantServiceImpl.updateStatus` 对默认租户只允许 `ACTIVE`（`:263`），`delete` 直接拒绝（`:282`），错误码 `DEFAULT_TENANT_PROTECTED`。这部分**已经实现，无需重做**。
2. **默认租户的 `code` 允许修改**，与其他租户完全一致：`default-tenant-id` 指向的是 **ID**，改 code 不影响"谁是默认租户"；改 code 时必须同步处理子域名（旧域名 301 保留 30 天）与缓存（`code:` / `host:` 两类 key）。
3. **默认租户可以被替换**：后续需要把多租户中的某一个租户切换为默认租户时，只改 `nebula.tenant.default-tenant-id` 指向该租户 ID，不改任何业务数据；旧默认租户按普通租户继续存在。
4. **默认租户必须有域名**：多租户开启前校验，否则登录入口不存在（当前无此校验）。
5. **默认租户不可删除/停用**：现有 `DEFAULT_TENANT_PROTECTED` 保护保留；若要替换，先改 `default-tenant-id` 再操作旧租户。
6. **切换不迁移数据**：这是本设计的关键收益——**不要**为"单转多"写数据搬迁脚本。

### 1.4 平台作用域的读写规则（最容易出错的地方）

现有租户插件对所有登记为 TENANT 的表无条件追加 `tenant_id = ?`（`NebulaTenantLineHandler.java:34-48`）。平台行必须绕过它，但不能靠"到处 `ignore`"。

**规则：平台行只能通过一个入口访问。**

```java
public interface PlatformConfigStore {
    /** 平台作用域读取（tenant_id='0'），自动 runAs(PLATFORM) + 审计 */
    <T> List<T> listPlatform(Supplier<List<T>> query);
    /** 平台作用域写入，仅控制平面调用 */
    <T> T writePlatform(Supplier<T> action);
}
```

实现要点：

- 读：`TenantContext.runAs(PLATFORM, ...)`，此时拦截器自动追加 `tenant_id='0'`，语义正确、无需 `ignore`。
- 写：同上，`BaseFieldHandler` 自动把 `tenant_id` 填成 `'0'`，不需要手工赋值。
- **禁止**在业务代码里用 `TenantContext.ignore()` 读配置表——`ignore` 是"关闭隔离"，会让所有租户数据可见，属于越权面。
- 控制平面的**配置类**接口统一 `runAs(PLATFORM)`，并由 `PlatformAdminGuard` 兜底；
- 控制平面的**租户管理**接口（`/api/auth/tenants/**`）不要套用平台作用域——`auth_tenant` 是全局表，套上会改变其查询语义。两类接口在路径前缀上就要分开（`/api/platform/**` vs `/api/auth/tenants/**`）。

**合并读取（数据平面）：**

```text
租户行存在  → 用租户行
租户行不存在 → 用平台行
平台行不存在 → 用代码默认值（仅参数/字典的系统内建项）
```

两次查询而不是一次 `IN` 查询，原因：

- 一次 `IN ('0', :tenantId)` 需要改 `TenantLineHandler` 返回复合表达式，风险扩散到全部 40+ 张租户表；
- 两次查询可以用两级缓存吸收（见 1.5），并且**租户行命中时根本不查平台行**。

### 1.5 统一继承内核

```java
public interface PlatformOverridableConfig<K, V> {
    Optional<V> loadPlatform(K key);      // tenant_id='0'
    Optional<V> loadTenant(String tenantId, K key);
    V codeDefault(K key);                 // 可空
    default Resolved<V> resolve(String tenantId, K key) { ... }  // 三级回退
}
```

四个使用者：`DictResolver`、`ParamResolver`、`JobParamResolver`、`OAuthProviderConfigResolver`。

**缓存设计（Redis 默认，不引入版本号）：**

```text
key = {module}:{tenantId}:{businessKey}
```

- **租户配置变更**：只删该租户前缀的 key（`SCAN MATCH module:tenantId:*` + `UNLINK`），并清理本机 Caffeine；
- **平台配置变更**：删该模块的**全部**租户前缀（`SCAN MATCH module:*` + `UNLINK`），并通知所有节点清空本机 Caffeine；
- 平台配置是**低频管理操作**（一次发布可能只改几条），全量清缓存的首个请求回源成本可以接受，换来的是"不需要版本号表、不会因版本号丢失导致缓存永久不失效"；
- 多实例清本机缓存：复用 `nebula-event` 发一条 `platform-config-changed` 事件，各节点收到后 `cacheManager.getCacheNames().forEach(clear)`；
- 禁止 `KEYS *`，必须 `SCAN`；单次删除用 `UNLINK` 避免阻塞。

> 如果后续平台配置变更频率显著上升（例如按套餐批量灰度），再引入版本号；当前阶段全清更简单、更不容易错。

### 1.6 分层落点

| 能力 | 落点 | 说明 |
|---|---|---|
| 平台作用域常量与 `PlatformConfigStore` | `nebula-base-common` | 所有模块共用，避免各写一套 |
| 缓存清理与广播 | `nebula-base-cache` + `nebula-event` | 按前缀 `SCAN`+`UNLINK`，本机 Caffeine 全清 |
| 继承内核 | `nebula-base-common`（接口）+ 各模块 core（实现） | 不为继承建新模块，避免过度抽象 |
| 控制平面接口 | 各模块 `-local` 增加 `/api/platform/**`，由 `PlatformAdminGuard` 保护 | 不新建服务 |

### 1.7 开户模板（Tenant Provisioning）

#### 1.7.1 业界怎么做

AWS SaaS Lens 把租户开通定义为**一条端到端的自动化流程**（`OPS 3`）：从注册、创建租户、创建管理员、配置套餐到资源开通，由**单一流程**执行完成，可观测、可重试。业界成熟做法有五个共同点：

1. **版本化模板**：租户的默认配置来自一份"有版本号的模板"，并**记录该租户是用哪个版本创建/升级的**，以便后续做差异化迁移（AWS SaaS Lens、Boundlayer、Actiknow 均如此）。
2. **幂等 + 可恢复**：每一步都可重复执行而不产生重复数据（唯一键/幂等键），失败可从断点重试，而不是"整单回滚"。
3. **状态机**：`REQUESTED → PROVISIONING → VERIFYING → ACTIVE`，失败进 `FAILED` 并可修复；**未 `ACTIVE` 的租户不能登录**。
4. **不要复制某个客户的现场**：Actiknow 明确警告"不要复制上一个客户的工作区"，会带出隐藏集成、通知接收人、API Key 与示例数据；应该用干净模板 + 可删除的合成样例。
5. **开通与退租是一对**：退租要有导出、保留期、彻底删除的流程，不能只删一行租户记录。

参考来源：
- AWS SaaS Lens — OPS 3「How are new tenants onboarded to your system?」（单一自动化流程、脚本化开通）— https://wa.aws.amazon.com/saas.question.OPS_3.en.html
- Actiknow — B2B SaaS Tenant Provisioning Blueprint（版本化模板、禁止复制客户工作区、区分默认值与客户选择）— https://developerlabs.actiknow.com/custom-software-development/saas-tenant-provisioning-automation
- Boundlayer — Multi-Tenant SaaS Architecture（开通作为可恢复工作流、记录模板与策略版本）— https://boundlayer.io/blog/multi-tenant-saas-architecture-tenant-isolation
- Logto — 多租户 SaaS 指南（组织模板：角色与权限的蓝图）— https://docs.logto.io/zh-CN/use-cases/multi-tenancy/build-multi-tenant-saas-application

#### 1.7.2 NEBULA 现状的问题

当前 `TenantResourceProvisioner` 的做法是：以 `__system__` 这个"系统租户"为模板，整体复制组织、角色、管理员、user-role/user-org、菜单/按钮/API 与权限；字典/通知/参数再由各模块的 `TenantDataProvisioner` 复制。

| 问题 | 后果 |
|---|---|
| 把 `__system__` 当成"模板租户"整体复制 | 这正是业界警告的"复制一个工作区"；模板里混入的任何测试数据都会被复制 |
| 没有模板版本概念 | 无法知道某租户是哪个版本开的，无法做增量升级 |
| 幂等靠 `menuDao.count() > 0` 判断 | 部分失败后重跑会留下半成品，且无法判断缺哪一步 |
| 无开通状态机 | 半成品租户可以直接登录，问题暴露在用户侧 |
| `TenantDataProvisioner` 只在单体装配 | 拆服务后字典/参数不会被复制（文档已承认此限制） |
| 与新的"平台行继承"冲突 | 配置已经能从平台行继承，再复制一份反而让升级失效 |

#### 1.7.3 目标模型：模板分层 + 复制/引用分离

**核心规则一句话：身份与授权复制，配置与目录引用。**

| 内容 | 处理方式 | 原因 |
|---|---|---|
| 组织架构、角色、管理员账号、用户-角色/组织关联 | **复制**（物化到租户） | 租户要能改，且属于租户私有数据 |
| 菜单、按钮、API 目录、角色授权 | **复制**（物化到租户） | 租户可调整显隐/排序/授权，且是权限判断的本地依据 |
| 字典、参数、通知模板、登录 provider 默认值 | **引用平台行（`tenant_id='0'`）** | 平台要能统一升级；租户改了就变成租户覆盖行 |
| 存储配额、任务数上限等套餐限额 | **写入租户级配置**（`auth_tenant.storage_limit_bytes` / `sys_param` 租户行） | 属于商务条款，不是模板内容 |
| 品牌、默认语言/时区 | **写入 `auth_tenant` 字段** | 租户可改，属于租户属性 |

这条规则直接消掉了 `DictTenantDataProvisioner` / `ParamTenantDataProvisioner` 的存在必要——**开户不再复制字典和参数**，只创建租户自己的那几行"租户可改的默认值"（如品牌、限额）。

#### 1.7.4 模板的两种来源

| 来源 | 内容 | 变更方式 | 适用 |
|---|---|---|---|
| **代码内置模板**（`resources/tenant-template/*.json`） | 权限骨架：菜单/按钮/API 编码、内置角色、根组织 | 随版本发布，保证任何环境一致 | 所有环境必备 |
| **数据库模板**（`auth_tenant_template`） | 可运营部分：默认角色集合、限额、默认品牌 | 控制平面维护，支持版本与灰度 | 当前只发布 `default` 一套 |

代码模板是"骨架"，数据库模板是"可运营的皮肤"；两者合并后再执行开通。这样既避免"模板全在代码里，改一个菜单要发版"，也避免"模板全在库里，环境之间漂移"。

#### 1.7.5 数据模型

```sql
-- 模板定义（按 code + version 唯一）
CREATE TABLE auth_tenant_template (
    id CHAR(32) NOT NULL,
    code VARCHAR(64) NOT NULL COMMENT '模板编码：当前固定 default（预留多套能力）',
    name VARCHAR(100) NOT NULL,
    version INT NOT NULL DEFAULT 1,
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT/PUBLISHED/ARCHIVED',
    content_json LONGTEXT NOT NULL COMMENT '角色、菜单编码、授权、限额、默认值',
    remark VARCHAR(255) NULL,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_tenant_template (code, version)
) COMMENT='租户开通模板';

-- 租户侧的模板版本与开通状态
ALTER TABLE auth_tenant
    ADD COLUMN template_code VARCHAR(64) NULL COMMENT '创建时使用的模板编码',
    ADD COLUMN template_version INT NULL COMMENT '创建时使用的模板版本',
    ADD COLUMN provision_status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
        COMMENT 'REQUESTED/PROVISIONING/VERIFYING/ACTIVE/FAILED';

-- 开通步骤（幂等与可恢复的核心）
CREATE TABLE auth_tenant_provision_step (
    id CHAR(32) NOT NULL,
    tenant_id CHAR(32) NOT NULL,
    step_code VARCHAR(64) NOT NULL,
    status VARCHAR(20) NOT NULL COMMENT 'PENDING/RUNNING/SUCCESS/FAILED/SKIPPED',
    attempt INT NOT NULL DEFAULT 0,
    error_code VARCHAR(64) NULL,
    error_message VARCHAR(512) NULL,
    start_time DATETIME NULL,
    finish_time DATETIME NULL,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_provision_step (tenant_id, step_code)
) COMMENT='租户开通步骤';

-- 模板升级应用记录
CREATE TABLE auth_tenant_template_apply (
    id CHAR(32) NOT NULL,
    tenant_id CHAR(32) NOT NULL,
    from_version INT NULL,
    to_version INT NOT NULL,
    result VARCHAR(20) NOT NULL COMMENT 'SUCCESS/FAILED/SKIPPED',
    detail_json LONGTEXT NULL,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_template_apply_tenant (tenant_id, create_time)
) COMMENT='租户模板升级记录';
```

`content_json` 结构示例：

```json
{
  "roles": [
    { "code": "ADMIN", "name": "管理员", "builtin": true },
    { "code": "MEMBER", "name": "成员", "builtin": true }
  ],
  "menus": ["system", "system.config", "system.config.dict", "system.config.param"],
  "permissions": { "ADMIN": ["*"], "MEMBER": ["system.config.dict:query"] },
  "entitlements": { "storage.quota.bytes": 10737418240, "scheduler.job.max": 50 },
  "defaults": { "locale": "zh-CN", "timezone": "Asia/Shanghai" }
}
```

#### 1.7.6 开通流程（步骤表 + 状态机）

| # | step_code | 内容 | 幂等键 |
|---|---|---|---|
| 1 | `tenant-record` | 创建 `auth_tenant` 行（`provision_status=REQUESTED`） | `uk(auth_tenant.code)` |
| 2 | `org-root` | 创建根组织 | `uk(auth_org.tenant_id, code)` |
| 3 | `roles` | 创建模板角色 | `uk(auth_role.tenant_id, code)` |
| 4 | `admin-user` | 创建管理员账号（一次性密码/邀请） | `uk(auth_user.tenant_id, username)` |
| 5 | `user-role-org` | 绑定管理员到角色与根组织 | `uk(auth_user_role.tenant_id,user_id,role_id)` |
| 6 | `menus` | 创建菜单/按钮/API 目录 | `uk(auth_menu.tenant_id, code)` 等 |
| 7 | `permissions` | 角色授权 | `uk(auth_permission.tenant_id, role_id, resource_id)` |
| 8 | `entitlements` | 写配额与限额（`auth_tenant.storage_limit_bytes`、租户参数） | `auth_tenant.id` 主键 |
| 9 | `branding` | 品牌/语言/时区默认值 | 租户行更新 |
| 10 | `domain` | 主域名（可异步；DNS 单独校验） | `uk(auth_tenant_domain.domain)` |
| 11 | `verify` | 自检：管理员可登录、菜单数>0、关键表有行 | 只读 |
| 12 | `activate` | `provision_status=ACTIVE`，发 `TenantProvisionedEvent` | 状态条件更新 |

**执行规则：**

- 每一步**独立事务**，成功写 `SUCCESS`，失败写 `FAILED` 并停止后续步骤；
- 重试时从第一个非 `SUCCESS` 步骤继续，已成功的步骤直接跳过（读 step 表，不靠业务表 count 猜）；
- 所有步骤必须幂等：重复执行不产生重复行（依赖唯一键 + `INSERT ... ON DUPLICATE KEY` / `ON CONFLICT DO NOTHING`）；
- `verify` 失败不允许 `activate`；
- 未 `ACTIVE` 的租户：`TenantResolver.requireActive` 拒绝登录（现有逻辑已按 `ACTIVE` 判断，天然兼容）；
- 失败租户对运维可见：控制平面提供"重新执行未完成步骤"按钮。

**状态机：**

```text
REQUESTED → PROVISIONING → VERIFYING → ACTIVE
                 ↓              ↓
               FAILED ←─────────┘
                 └─(retry)─→ PROVISIONING
```

#### 1.7.7 模板升级（比"复制"更重要的另一半）

开户只是起点，**模板会演进**（新增菜单、调整默认授权、加限额）。升级不能重跑一遍开户（会覆盖租户自定义），而要做"差异应用"：

1. 控制平面发布模板新版本（`status=PUBLISHED`，旧版本 `ARCHIVED`）；
2. 升级任务按租户筛选"`template_code` 相同且 `template_version < 目标版本`"；
3. 对每个租户计算 diff：**只做加法**（新增菜单/按钮/API/角色），**不删除**租户已有的行，**不覆盖**租户改过的行；
4. 授权类变更：新增菜单/按钮**自动授权给 ADMIN 角色**（已确认），租户管理员后续可自行调整；其他角色默认不自动授权；
5. 写 `auth_tenant_template_apply` 记录 `from_version/to_version/result`；
6. 升级失败可单租户重试，不影响其他租户。

**绝不做的三件事：**

- 不做"用新模板整体覆盖租户"（会丢租户自定义）；
- 不做"级联删除租户多余菜单"（租户可能自己加的）；
- 不在升级里动业务数据。

#### 1.7.8 与"默认租户 / 单租户"的关系

- 默认租户也是一个普通租户，同样通过开通流程创建，只是它的 `template_code=default`；
- 单租户模式下，安装脚本创建默认租户时也应走同一套步骤（可简化为同步执行），保证"单租户 = 用默认模板开出来的第一个租户"；
- `default-tenant-id` 指向的租户必须 `provision_status=ACTIVE`，否则启动即失败（新增启动校验）；
- **没有 `__system__`**：模板只来自代码内置模板与 `auth_tenant_template`，任何租户（包括默认租户）都不充当模板源；
- 迁移时把 `__system__` 里的模板数据一次性导出为 `default@1`，然后**物理删除** `__system__` 的组织、角色、用户、菜单、授权与租户行。

#### 1.7.9 控制平面接口

| 接口 | 说明 |
|---|---|
| `GET/POST /api/platform/tenant-templates` | 模板列表/创建 |
| `PUT /api/platform/tenant-templates/{code}/{version}` | 编辑草稿 |
| `POST /api/platform/tenant-templates/{code}/{version}/publish` | 发布 |
| `GET /api/platform/tenants/{id}/provision-steps` | 查看开通步骤与失败原因 |
| `POST /api/platform/tenants/{id}/provision-steps/{step}/retry` | 重试单步 |
| `POST /api/platform/tenant-templates/{code}/apply` | 批量升级到指定版本（可预演 dry-run） |

`dry-run` 必须提供：先返回"将新增多少菜单/授权、影响多少租户"，确认后再执行。

#### 1.7.10 迁移（一次性，无过渡期）

1. 把 `__system__` 的菜单/按钮/API/角色/授权导出为**代码内置模板**（`nebula-auth-core/src/main/resources/tenant-template/default.json`）；
2. 建立 `auth_tenant_template` 的 `default@1` 记录，内容与代码模板一致（用于控制平面查看/编辑）；
3. 把 `__system__` 里的字典/通知种子导出为 `tenant_id='0'` 的平台行（字典、通知模板），参数走 `SystemParamDefinitions`；
4. 给现有租户回填 `template_code='default'`、`template_version=1`、`provision_status='ACTIVE'`；
5. **物理删除 `__system__`**：`auth_org`、`auth_role`、`auth_user`、`auth_user_role`、`auth_user_org`、`auth_menu`、`auth_button`、`auth_api`、`auth_permission` 中 `tenant_id='__system__'` 的行，最后删 `auth_tenant` 行；
6. 删除 `TenantResourceProvisioner`、`DictTenantDataProvisioner`、`ParamTenantDataProvisioner`、`NotifyTenantDataProvisioner` 与相关 SPI；
7. 新开户只走 `TenantProvisioningService`（§1.7.6），没有旧路径可回退。

> 这是本设计里**唯一一个不可回滚的数据删除动作**。执行前必须：① 全量备份 `auth_*` 与平台行；② 在预发环境完整演练；③ 删除脚本与校验脚本同批提交。

#### 1.7.11 连带影响：`__system__` 还被谁用着

删除 `__system__` 不只影响开户，以下位置必须同批改：

| 位置 | 现状 | 改法 |
|---|---|---|
| `LoginServiceImpl.java:303` | 平台管理员登录用 `TenantContext.runAsSystem(...)` | 改 `TenantContext.runAs(TenantScopes.PLATFORM, ...)`；`auth_person` 是全局表，平台作用域不影响查询 |
| `NotifyTenantDataProvisioner` | 从 `__system__` 复制通知分类/模板 | **同批切 `tenant_id='0'` 平台行 + 租户覆盖**（与字典同模型），详见 §1.7.12 |
| `TenantResourceProvisioner` | 从 `__system__` 复制菜单/角色/权限 | 由 `TenantProvisioningService` 按代码模板创建 |
| `DefaultTenantActiveChecker` | 系统租户直接放行 | 删除该分支；`'0'` 不是租户，不会进这里 |
| `PlatformTenantServiceImpl.delete` | 拒绝删除 `__system__` | 改为拒绝删除 `'0'`（`'0'` 本来就不在 `auth_tenant` 里，属于防御性校验） |
| `AuthChainSmokeTest` 等测试 | 用 `SYSTEM_TENANT_ID` 造数 | 改为平台行 `'0'` 或临时租户 |

> 通知模块虽不在五项能力范围内，但 `__system__` 一删就必须处理；**已确认同批切换**，不留"只有通知还在复制"的半吊子状态。

#### 1.7.12 通知模板的平台行模型（连带改造，已确认同批）

通知（`sys_notify_*`）与字典同构：**平台提供模板目录，租户只覆盖文案与渠道开关，平台可统一升级**。

**表变更：**

```sql
ALTER TABLE sys_notify_category
    ADD COLUMN platform_category_id VARCHAR(64) NULL COMMENT '平台类别ID；租户覆盖行填写';

ALTER TABLE sys_notify_template
    ADD COLUMN platform_template_id VARCHAR(64) NULL COMMENT '平台模板ID；租户覆盖行填写';

ALTER TABLE sys_notify_template_field
    ADD COLUMN platform_field_id VARCHAR(64) NULL COMMENT '平台字段ID；租户覆盖行填写';

ALTER TABLE sys_notify_template_variant
    ADD COLUMN platform_variant_id VARCHAR(64) NULL COMMENT '平台渠道变体ID；租户覆盖行填写';

-- 每个租户对同一平台对象只能有一条覆盖行
ALTER TABLE sys_notify_template
    ADD UNIQUE KEY uk_notify_template_platform (tenant_id, platform_template_id);
ALTER TABLE sys_notify_category
    ADD UNIQUE KEY uk_notify_category_platform (tenant_id, platform_category_id);
```

**合并规则（服务端唯一实现 `NotifyTemplateMergeResolver`）：**

| 层级 | 平台可定义 | 租户可覆盖 | 不可改 |
|---|---|---|---|
| 类别 `category` | `code`、名称、说明、`is_mandatory`、默认开关、允许渠道、排序 | 名称、说明、排序、允许渠道、启停 | `code`、`is_mandatory` |
| 模板 `template` | `template_code`、名称、备注、类别 | 名称、备注、类别 | `template_code` |
| 字段 `field` | `field_code`、名称、是否必填、默认值、示例 | 名称、默认值、示例 | `field_code`、`is_required` |
| 渠道变体 `variant` | 渠道、主题模板、内容模板、HTML 模板、默认启停 | 主题、内容、HTML、启停 | `channel_type` |

- 租户可新增自己的类别/模板（`platform_*_id` 为空），与平台对象并列；
- 平台删除被租户覆盖的类别/模板 → **禁止删除**，只能停用（与 §2.3 同规则）；
- 发送时按"合并后的模板 + 合并后的变体"渲染，找不到渠道变体则回退平台变体；
- 缓存键 `notifyTemplate:{tenantId}:{templateCode}`，平台变更按模块前缀清理（§1.5）。

**控制平面接口：**

| 接口 | 说明 |
|---|---|
| `GET/POST /api/platform/notify/categories` | 平台类别 |
| `GET/POST /api/platform/notify/templates` | 平台模板（含字段） |
| `GET/PUT /api/platform/notify/templates/{code}/variants` | 平台渠道变体 |
| `GET /api/platform/notify/templates/{code}/references` | 查看多少租户覆盖了该模板 |

**迁移：**

1. `__system__` 的通知类别、模板、字段、变体导出为 `tenant_id='0'` 平台行；
2. 各租户现有的通知行保留为租户覆盖行；与平台行完全等值的行删除（让继承生效）；
3. 删除 `NotifyTenantDataProvisioner`；
4. 通知模块文档 `docs/projects/nebula/notify/**` 同步更新为"平台模板 + 租户覆盖"。

---

## 2. 业务字典

### 2.1 目标模型

- **平台字典**：`tenant_id='0'` 的 `sys_dict_type` / `sys_dict_item`，由控制平面维护，全平台可见。
- **租户字典**：`tenant_id=<真实租户>`，租户管理员维护。
- **租户对平台项的覆盖**：不复制整份字典，只对**具体项**产生覆盖行。

### 2.2 表变更（MySQL；PG 对应 `BOOLEAN`）

```sql
-- 字典类型：标识来源与继承关系
ALTER TABLE sys_dict_type
    ADD COLUMN platform_type_id CHAR(32) NULL COMMENT '平台字典类型ID；租户行继承平台类型时填写',
    ADD COLUMN is_builtin TINYINT(1) NOT NULL DEFAULT 0 COMMENT '平台内建，租户不可删除';

-- 字典项：标识覆盖关系与隐藏
ALTER TABLE sys_dict_item
    ADD COLUMN platform_item_id CHAR(32) NULL COMMENT '平台字典项ID；租户覆盖行填写',
    ADD COLUMN is_hidden TINYINT(1) NOT NULL DEFAULT 0 COMMENT '租户隐藏平台项（仅租户行有效）';

-- 关键唯一约束：同一字典下 value 唯一（平台行与租户行各自命名空间内唯一）
ALTER TABLE sys_dict_item
    ADD UNIQUE KEY uk_dict_item_value (tenant_id, dict_code, item_value);

ALTER TABLE sys_dict_type
    ADD UNIQUE KEY uk_dict_type_platform (tenant_id, platform_type_id);
```

> `uk_dict_type_platform` 允许 NULL 多行（MySQL/PG 均如此），只约束"同一租户对同一平台类型只能有一条覆盖行"。

### 2.3 合并算法（服务端唯一实现）

```text
输入：tenantId, dictCode, onlyEnabled

1. 平台类型 = SELECT * FROM sys_dict_type WHERE tenant_id='0' AND code=:code
2. 租户类型 = SELECT * FROM sys_dict_type WHERE tenant_id=:tenantId AND code=:code
3. 类型视图 = 租户类型 ?: 平台类型（租户可覆盖 name/remark，不可改 code）
4. 平台项集合 P = 平台类型下的 item（按 sort, create_time）
5. 租户项集合 T = 租户类型（或同 code 租户项）下的 item
6. 对每个 p ∈ P：
     t = T 中 platform_item_id = p.id 的行
     若 t 存在：effective = merge(p, t)   // name/sort/tagColor/is_enabled/is_hidden 以 t 为准
     否则：effective = p
     若 effective.is_hidden 或 (!onlyEnabled && !effective.is_enabled) → 丢弃
7. 追加 T 中 platform_item_id IS NULL 的项（租户自建）
8. 排序：effective.sort ASC, create_time ASC
9. 建树：parent_id 可能是平台项 ID（稳定），path 在内存中重算，不落库
```

**四条硬规则：**

| 规则 | 落地方式 |
|---|---|
| 平台项 `item_value` 不可改 | 更新时若 `platform_item_id != null` 且 value 变化 → `DICT_ITEM_VALUE_IMMUTABLE` |
| 平台项不可删 | 租户"删除"平台项 → 写覆盖行 `is_hidden=1`，UI 显示"已隐藏"；平台行本身只能控制平面删 |
| 租户新增项 value 不得冲突 | 唯一键 `(tenant_id, dict_code, item_value)` + 服务层对平台项做一次冲突检查 |
| 租户不可改平台 type 的 code | `code` 字段在租户覆盖行中只读 |

**平台删除时的处理（已按你的口径修正）：**

- **平台数据（`tenant_id='0'`）当然可以删**：那是平台自己的行，控制平面有权限；
- **不能删的是租户自定义数据**：租户行（覆盖行或自建项）属于该租户，平台无权改写或删除；
- **但只要某个租户"改过"这个平台字典项（存在覆盖行），平台就不能再删这条平台行**——因为租户的覆盖行通过 `platform_item_id` 引用它，删掉会制造孤儿；
- 因此删除前必须查引用：`SELECT COUNT(*) FROM sys_dict_item WHERE platform_item_id = ?`（以及 `sys_dict_type.platform_type_id`）；
  - 引用数为 0 → 允许物理删除；
  - 引用数 > 0 → **禁止删除**，只能"停用"（`is_enabled=0`），租户侧看到"已停用"，其覆盖行继续保留；
- 平台永远不级联删除、不改写租户行。

### 2.4 API 变更

| 接口 | 变化 |
|---|---|
| `GET /api/dict/items/dict/{dictCode}` | 返回合并视图，新增字段 `source: PLATFORM/TENANT/OVERRIDDEN`、`platformItemId`、`editable`、`deletable`、`hidden` |
| `POST/PUT/DELETE /api/dict/items` | 租户侧只允许操作自己行；对平台项的"删除"转为隐藏 |
| 新增 `GET /api/platform/dict/**` | 控制平面维护平台字典，`PlatformAdminGuard` 保护 |
| 新增 `POST /api/dict/items/{id}/reset` | 租户撤销对某平台项的覆盖（删覆盖行） |

### 2.5 缓存

- 缓存对象是**合并后的树**，key `dictItemTreeByType:{tenantId}:{dictCode}:{onlyEnabled}`；
- 平台字典写入 → `platformVersion+1`；租户写入 → 该租户 `tenantVersion+1`；
- 现有 `dictItemByType` 命名空间是空转的（只有 evict 没有 put），本次一并清理；
- 平台变更时按前缀清空缓存并广播 `platform-config-changed`，前端 `dict-cache-store` 收到事件后清空本地缓存。

### 2.6 前端改造

**`web/`（数据平面）**

- 字典管理页增加"来源"列（平台/租户/已覆盖）、"隐藏/恢复"操作、"恢复平台默认"按钮；
- 平台字典项在列表中置灰但可见，`value` 输入框只读；
- `use-dict-items` 组件按 `source` 决定是否允许本地新增；
- 新增"被平台更新"提示：当 `platformVersion` 变化时，列表页顶部提示"平台字典已更新，点击刷新"。

**`control/`（控制平面）**

- 新增「平台配置 → 数据字典」页面：维护 `tenant_id='0'` 的类型与项；
- 支持"查看哪些租户覆盖了此项"（只读统计），用于评估升级影响；
- 删除平台项前弹出影响面（覆盖行数量）。

**`mobile/`**

- `dict-service` 已存在（`mobile/src/dict/dict-service.ts`），只需处理新增字段；
- 本地缓存键补 `platformVersion`，避免长期使用旧字典。

### 2.7 迁移步骤

1. 建新列与新唯一键（先跑脏数据检查：`SELECT tenant_id, dict_code, item_value, COUNT(*) ... HAVING COUNT(*)>1`）；
2. 把 `__system__` 里的字典种子复制为 `tenant_id='0'` 平台行（仅一次）；
3. 保留各租户现有行，但把与平台行**完全等值**的行删除（让继承生效）；
4. 平台行的 `is_builtin=1`，租户行 `is_builtin=0`；
5. 停用 `DictTenantDataProvisioner`（开户不再复制字典），改为"开户时仅校验平台字典存在"；新开户走 §1.7 的模板流程。

> 第 3 步是让"平台升级能下发"真正生效的关键；不做这一步，所有存量租户仍然是"全量覆盖"，等于没改。

---

## 3. 系统参数

### 3.1 目标模型

`sys_param` 直接承载两层：`tenant_id='0'` 为平台默认，`tenant_id=<租户>` 为租户覆盖。**不新增表**，因为参数天然是整行覆盖的 KV。

### 3.2 解析顺序

```text
租户行（tenant_id=tenantId, param_key=key）
  → 平台行（tenant_id='0', param_key=key）
    → 代码默认值（SystemParamDefinitions）
      → null
```

现状是"租户行 → 代码默认值"（`SystemParamServiceImpl.java:258-266`），本次把中间的"平台行"插进去，其余不变。

### 3.3 写入与权限

| 操作者 | 可写范围 | 校验 |
|---|---|---|
| 租户管理员（`web/`） | 自己租户行 | 不能写 `is_builtin=1` 的参数键以外的平台键？→ 实际规则：**租户可覆盖任何非 `platform_only` 的参数** |
| 平台管理员（`control/`） | 平台行 `'0'` | 可改默认值，不可改租户已覆盖值 |
| 代码 | 代码默认值 | 仅随版本发布 |

新增参数元数据字段（`SystemParamDefinitions` 中，不落库）：

- `platformOnly`：只允许平台配置（如平台邮件、平台级限额）；
- `tenantOverridable`：默认 true；
- `sensitive`：等价现有 `is_encrypted`；
- `scope`：`PLATFORM` / `TENANT` / `BOTH`。

> 这三个标记必须由代码定义（代码是真源），数据库只存值，不存"能不能改"。

### 3.4 表变更

```sql
-- 主表已有 (tenant_id, module_code) / (tenant_id, data_type) 索引，无需新增；只补历史表
CREATE TABLE sys_param_history (
    id CHAR(32) NOT NULL,
    tenant_id CHAR(32) NOT NULL,          -- '0' 表示平台行
    param_key VARCHAR(150) NOT NULL,
    old_value TEXT NULL,
    new_value TEXT NULL,
    old_encrypted TINYINT(1) NOT NULL DEFAULT 0,
    new_encrypted TINYINT(1) NOT NULL DEFAULT 0,
    change_source VARCHAR(20) NOT NULL,   -- CONTROL / TENANT / SYSTEM
    operator_id CHAR(32) NULL,
    operator_name VARCHAR(128) NULL,
    create_time DATETIME NOT NULL,
    PRIMARY KEY (id),
    KEY idx_param_history_key (tenant_id, param_key, create_time)
);
```

历史表只存**脱敏值**：加密参数存 `enc:` 密文或只存 `changed=true`，禁止把明文写进历史表。

### 3.5 加密与 AAD（重要风险）

现状：`SysParamCryptoScope.of(paramKey)` 只把 `paramKey` 绑进 AAD（`SysParamCryptoScope`），平台行与租户行同 key 时 AAD 相同 → 密文可跨层复制且能解开。

**建议改为 `CryptoScope.of("sys_param", "param_value", tenantId + ":" + paramKey)`**，但这会导致存量密文全部解不开，必须配套：

1. 新增 `param.encrypt.scope-migrate` 作业（读旧 AAD 解密 → 用新 AAD 重加密）；
2. 灰度期支持"双 AAD 尝试"（先新后旧），成功后写回新格式；
3. 迁移完成后移除旧 AAD 分支。

> 这是本次重构里**唯一必须动存量密文**的地方，必须单独排期、单独演练。

### 3.6 前端改造

**`web/`**

- 参数页增加"继承自平台 / 已覆盖"标识与"恢复平台默认"；
- `platformOnly` 参数在租户侧只读并提示"由平台统一配置"；
- 保存前提示"将覆盖平台默认值"，避免误操作。

**`control/`**

- 新增「平台配置 → 系统参数」，只列 `scope != TENANT` 的键；
- 展示"多少租户覆盖了该键"（只读）；
- 提供"批量重置租户覆盖"的危险操作（二次确认 + 审计）。

**`mobile/`**

- `param-service` 只读，无需改动逻辑；缓存随平台变更事件清理。

### 3.7 迁移步骤

1. 建 `sys_param_history`；
2. 把现有默认租户的内建参数行复制为 `tenant_id='0'` 平台行；
3. 删除与平台行等值的租户行（让继承生效）；
4. 停用 `ParamTenantDataProvisioner`；
5. 单独排期执行 AAD 迁移（3.5）。

---

## 4. 定时任务

### 4.1 目标模型

| 概念 | 归属 | 说明 |
|---|---|---|
| 任务定义（code/handler/cron/timeout） | **平台**（`tenant_id='0'`） | 一份代码一份定义，启动同步只写平台行 |
| 平台默认参数 | 平台（`scheduler_job.default_param_json`） | 不变 |
| 租户参数覆盖 | 租户（新表 `scheduler_job_param`） | 新增 |
| 启停 / 改 Cron | 平台 | 租户不可改 |
| 执行 | **每租户一次** | 一次触发 fanout 到所有 ACTIVE 租户 |
| 执行留痕 | 租户（`scheduler_job_run`） | 每租户一条 |

**为什么任务定义要放平台层：** 现状 `scheduler_job` 是租户表且启动同步只跑默认租户（`SchedulerJobSyncRunner.java:59-67`），导致新租户没有任何任务定义。把定义行改为 `tenant_id='0'` 后，"一份定义全平台可见"和"每租户执行"两件事就解耦了。

### 4.2 表设计

不改 `scheduler_job` 的列，只改**语义**（`tenant_id='0'` 为平台定义），并新增：

```sql
CREATE TABLE scheduler_job_param (
    id CHAR(32) NOT NULL,
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID；平台默认行用 0',
    job_code VARCHAR(128) NOT NULL,
    param_json LONGTEXT NOT NULL COMMENT '该租户的任务参数 JSON',
    param_version INT NOT NULL DEFAULT 1 COMMENT '参数版本，每次保存+1',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_job_param (tenant_id, job_code),
    KEY idx_job_param_job (job_code)
) COMMENT='租户级任务参数覆盖';
```

**为什么独立表而不是 `sys_param`：**

| 维度 | `sys_param` | `scheduler_job_param` |
|---|---|---|
| 值类型 | 标量（STRING/INT/BOOLEAN/SINGLE/MULTIPLE） | JSON 文档，按 `paramClass` 校验 |
| 生命周期 | 独立配置 | 随任务定义级联（任务删除/下线要清理） |
| 版本 | 无 | 有 `param_version`，执行记录需引用 |
| 权限 | 参数编辑权限 | 任务管理权限（`SCHEDULER_JOB_MANAGE`） |
| 规模 | 每租户几十~几百 | 每租户 × 任务数，可能上千 |
| 审计 | 参数审计 | 需要记录"谁改了某任务的参数" |

结论：独立表。复用 `sys_param` 会让任务参数失去 schema 校验、级联与独立权限，且把高频写打进通用参数缓存。

### 4.3 参数解析与校验

```text
finalParam = merge(
    job.defaultParamJson,          // 平台默认
    tenantParam?.paramJson,         // 租户覆盖（可选）
    triggerParam                    // 手动触发参数（可选，受 paramOverrideEnabled 控制）
)
→ 按 job.paramClass 做 JSON Schema / Bean Validation 校验
→ 写入 scheduler_job_run.final_param_json（快照）
```

规则：

- 合并是**浅合并**（与现有 `SchedulerDispatchService.mergeFinalParamMap` 一致，`SchedulerDispatchService.java:109-115`）；
- 校验失败在**触发前**失败，不产生 run 记录（或产生 `FAILED` 且 `result_message=参数校验失败`，二选一，建议后者便于排查）；
- `paramClass=Void.class` 时只校验"是合法 JSON 对象"；
- 租户参数不允许包含 `tenantId`、`requestId` 等保留键，防止越权。

### 4.4 调度与 fanout

```text
Quartz Trigger（平台级，JobKey = "0:jobCode"）
  → SchedulerDispatchService.dispatchPlatform(jobCode)
      → 查 ACTIVE 租户列表（auth_tenant，分页）
      → 按批（默认 50）逐租户：
          runAs(tenantId)
          → 解析参数
          → 创建 scheduler_job_run（PENDING）
          → 执行 handler
      → 汇总各租户结果
```

关键约束：

| 约束 | 做法 |
|---|---|
| 单租户失败不影响其他租户 | 每租户独立 try/catch + 独立事务 |
| 租户停用 | 跳过并记 `SKIPPED`（沿用 `TenantActiveChecker`） |
| 大批量租户 | 分批（默认 50/批）+ 并发度 4（默认，控制平面可配 `scheduler.fanout.concurrency`），独立线程池，避免打满 Web 线程 |
| 幂等 | `uk(tenant_id, request_id)`；fanout 为每租户生成独立 requestId |
| 超时 | 单租户超时不影响批次；批次总超时可配 |
| 重试 | 平台级自动重试 N 次（默认 0），每租户独立计数 |

**Quartz 约定变更**：现规范是 `JobKey = tenantId:jobCode`（`docs/spec/12-multitenancy.md:1033`），改为 `0:jobCode`。这是必须同步修改的规范条目。

### 4.5 API

| 接口 | 说明 |
|---|---|
| `GET /api/platform/scheduler/jobs` | 平台任务列表（控制平面） |
| `PUT /api/platform/scheduler/jobs/{code}` | 改 Cron / 默认参数 / 超时 |
| `POST /api/platform/scheduler/jobs/{code}/enable\|disable` | 平台启停 |
| `GET /api/scheduler/jobs` | 租户可见任务列表（只读 + 自己参数） |
| `GET/PUT /api/scheduler/jobs/{code}/param` | 租户读写自己的任务参数 |
| `POST /api/scheduler/job-runs/page` | 租户执行记录（只读） |

### 4.6 前端改造

**`web/`**

- 现有"定时任务"页从"管理任务"改为"任务参数 + 执行记录"：
  - 列表只读展示 Cron、状态、上次执行；
  - 新增"参数"抽屉：展示平台默认值（只读）+ 租户覆盖值（可编辑），并提供"恢复平台默认"；
  - 执行记录按租户过滤（服务端已隔离）。

**`control/`**

- 新增「平台配置 → 定时任务」：任务列表、Cron 编辑、启停、默认参数、执行总览（跨租户聚合）；
- 提供"某任务在某租户失败率"的排查视图。

**`mobile/`**

- 不提供任务管理，仅在"系统状态"里展示与本租户相关的任务健康度（可选）。

### 4.7 迁移

1. 新增 `scheduler_job_param`；
2. 把现有 `scheduler_job` 行从各租户迁到 `tenant_id='0'`（只保留一份，按 `job_code` 去重）；
3. 各租户原有的 `default_param_json` 若与平台不同，迁入 `scheduler_job_param`；
4. 启动同步改为 `runAs("0")`；
5. 清理 `scheduler_job_run` 的历史租户错位记录（若存在）。

---

## 5. 附件存储

### 5.1 后端能力矩阵

| 后端 | 服务端中转 | 预签名直传上传 | 预签名下载 | 分片 | 说明 |
|---|---|---|---|---|---|
| `filesystem` | ✅ | ❌ | ❌ | 自研 | 文件在应用磁盘，客户端不可达 |
| `db` | ✅ | ❌ | ❌ | 自研 | 内容在 `storage_content`，只能服务端读 |
| `minio` | ✅ | ✅ | ✅ | 厂商 multipart | S3 兼容 |
| `aliyun-oss` | ✅ | ✅（PostObject + policy） | ✅ | 厂商 multipart | `content-length-range` 服务端强制 |
| `tencent-cos` | ✅ | ✅（POST Object + policy） | ✅ | 厂商 multipart | 需 `cos:PostObject` 权限 |

### 5.2 SPI 扩展

```java
public interface StorageBinaryStore {
    // 现有
    String type(); String bucket();
    String store(String key, InputStream content);
    InputStream open(String key);
    void delete(String key);
    boolean supportsDirectAccess();
    Optional<StorageDirectUrl> presignGet(String key, String downloadFilename, String contentType);

    // 新增：直传能力
    default boolean supportsDirectUpload() { return false; }
    default Optional<StorageUploadTicket> presignPut(
            String key, String contentType, long maxBytes, Duration ttl) {
        return Optional.empty();
    }
    // 新增：厂商 multipart（可选）
    default Optional<String> initMultipart(String key, String contentType) { return Optional.empty(); }
    default Optional<StoragePartTicket> presignPart(String uploadId, String key, int partNumber, Duration ttl) { return Optional.empty(); }
    default void completeMultipart(String uploadId, String key, List<StoragePartETag> parts) { }
}
```

`filesystem`/`db` 不实现新方法，默认返回"不支持"，调用方自动降级为中转。

### 5.3 直传链路

```text
1. POST /api/storage/upload-tasks        （带 uploadMode=DIRECT, fileName, fileSize, chunkSize, chunkCount, contentType, sourceEntity）
   → 鉴权 + 扩展名/大小校验 + 配额预留 + 生成 key = t/{tenantId}/quarantine/{taskId}/{uuid}.{ext}
   → 返回 { taskId, uploadUrl, method, headers, expireAt }
2. 浏览器直传对象存储（PUT 或 POST policy）
3. POST /api/storage/upload-tasks/{taskId}/complete
   → HEAD Object 校验存在/大小/Content-Type
   → 魔数校验 → 病毒扫描（异步或同步）
   → 服务端 copy 到正式区 → 写 storage_file → 绑定业务
   → 释放预留、计入已用
4. 定时清理：过期 quarantine 对象 + 未完成任务 + 释放预留
```

**防爆破的六道闸：**

| 闸 | 实现 |
|---|---|
| 签发限流 | 每用户 / 每租户 QPS + 每日任务数上限（`storage.upload.daily-task-limit`） |
| 配额预留 | 创建任务即 `reserved += size`，超限拒绝 |
| 大小强制 | POST policy `content-length-range`（OSS/COS/S3 均服务端强制） |
| 短 TTL | 5–15 分钟，过期凭证不可用 |
| quarantine + 生命周期 | 未转正对象 24h 自动删除 |
| HEAD 复核 | 完成时以服务端 HEAD 结果为准，不信前端申报 |

> "直传会不会被刷爆"的答案是：**能刷的只有 quarantine 前缀下、有限大小、24h 后自动删除的对象，且要先过限流与配额**。反过来，中转模式下攻击者直接打满应用带宽与线程，更容易被打死。

### 5.4 配额（只做租户级）

> 已确认：配额只到租户，不做用户级。

**配额上限放在租户表**（`auth_tenant`），因为它属于"租户商务属性"，由控制平面维护、随租户详情一起展示：

```sql
ALTER TABLE auth_tenant
    ADD COLUMN storage_limit_bytes BIGINT NOT NULL DEFAULT 0 COMMENT '存储配额上限，0=不限制';
```

**用量与预留放在存储模块自己的小表**，不放进 `auth_tenant`，原因有三条：

1. **模块边界**：`auth_tenant` 属于 `nebula-auth`，存储模块不应该直接写别的模块的表；
2. **写频率与锁竞争**：每次上传完成/取消都要原子加减，放在 `auth_tenant` 会和租户资料更新、状态变更抢同一行锁；
3. **缓存污染**：`auth_tenant` 被 `TENANT_BY_DOMAIN` 缓存与租户解析频繁读取，高频写会让缓存不断失效。

```sql
CREATE TABLE storage_quota_usage (
    tenant_id CHAR(32) NOT NULL,
    used_bytes BIGINT NOT NULL DEFAULT 0 COMMENT '正式文件占用',
    reserved_bytes BIGINT NOT NULL DEFAULT 0 COMMENT '未完成任务的预留',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='租户存储用量（存储模块自有）';
```

读取配额上限通过 `TenantQuotaProvider`（`nebula-storage-api` 定义、`nebula-auth` 实现，或由 storage 通过 `IPlatformTenantService` 读取），带 60s 本地缓存；写入上限只走控制平面。

> 如果你坚持把 `used/reserved` 也放进 `auth_tenant`：可以做，但要接受跨模块写、行锁竞争与缓存失效三个代价；当前设计选择了"上限在租户表、用量在存储表"的分法。

原子预留：

```sql
UPDATE storage_quota_usage
SET reserved_bytes = reserved_bytes + #{size}
WHERE tenant_id = #{tenantId};
-- 应用层先读 limit（缓存 60s），再做
-- used_bytes + reserved_bytes + size <= limit 的判断；
-- 并发安全由该行 UPDATE 的行锁保证（先 SELECT ... FOR UPDATE 或在同一事务内校验）
```

### 5.5 API 与前端

| 接口 | 说明 |
|---|---|
| `POST /api/storage/upload-tasks` | 新增 `uploadMode` 字段（`SERVER_PROXY`/`DIRECT`），DIRECT 返回凭证；与已有 `task_mode`（simple/chunk）正交 |
| `POST /api/storage/upload-tasks/{id}/complete` | 直传完成复核 |
| `GET /api/storage/quota` | 当前租户配额与用量 |
| `GET/PUT /api/platform/storage/quota/{tenantId}` | 控制平面设置配额 |

**`web/`**：上传组件增加"直传/中转"自动选择（按后端能力与文件大小），显示进度与配额；存储设置页展示"当前后端是否支持直传"。

**`control/`**：新增「平台配置 → 存储」：平台默认后端、各租户配额、存储用量排行、后端能力矩阵。

**`mobile/`（本期）**：`authenticated-image` 与上传逻辑继续走服务端中转；直传与断点续传留到后续版本（移动端接第三方登录/大文件时），接口契约先预留 `uploadMode`。

### 5.6 安全补充

- endpoint 白名单：租户配置的对象存储 endpoint 必须匹配部署级 allowlist，拒绝私网 IP 与 `http`（MinIO 内网部署单独放行）；
- 魔数校验：至少对图片/PDF/Office 白名单类型做 magic bytes 检查；
- 病毒扫描：在 `complete` 后、`promote` 前插入 `ScanHook`，未通过则隔离并删除；
- 下载权限：`DefaultStoragePermissionChecker` 默认放行需改为"按 `source_entity` 校验"，否则同租户任意用户拿到 fileId 即可读。

---

## 6. 第三方登录

### 6.1 配置模型：平台默认 + 租户覆盖

复用现有 `auth_tenant_oauth2_provider`，把 `tenant_id='0'` 作为**平台默认配置**：

```text
解析顺序（按 providerId + channel）：
  租户行（enabled=true）      → 使用租户凭据
  租户行（enabled=false）     → 明确停用，不回退
  平台行（tenant_id='0'）     → 使用平台默认凭据
  都没有                      → 该渠道不可用
```

这取代了现在的"回退 YAML"，好处：

- 平台默认配置可在控制平面维护，不需要改 yml 重启；
- 租户"停用"语义清晰（有一行 `enabled=false`）；
- 单租户模式下，默认租户行优先，平台行兜底。

**新增约束：**

- `(provider_id, channel, client_id)` 全局唯一（避免两个租户配同一个微信 AppID 导致回调无法区分）；
- `client_id` 变更需二次确认 + 审计（会让已绑定用户无法登录）。

### 6.2 租户识别链路

| 端 | 识别方式 | 说明 |
|---|---|---|
| Web | 子域名 → `TenantResolver.resolveByHost` | 现有能力（`TenantResolver.java:36-54`） |
| Web（共享入口） | 企业码 / 邀请链接 `?tenantCode=` | 现有 `applyTenantCodeFromUrl` |
| 移动端 | 租户码输入 / 深链 / 上次选择 | `mobile/src/auth/tenant-code.ts` |
| 微信小程序 | `appId` 反查唯一租户 | 现有 `OAuth2MiniTenantResolverImpl.java:29-50`，需补"显式租户一致性校验" |

**统一 prepare / callback：**

```text
POST /api/auth/oauth2/{provider}/prepare
  body: { channel, providerConfigId?, redirectAfterLogin? }
  服务端：解析租户 → 选配置（租户行 ?: 平台行）→ 生成 state（含 tenantId/configId/channel/nonce/PKCE verifier，存服务端）
  返回：{ authorizeUrl, state, loginId }

GET /api/auth/oauth2/{provider}/callback?code&state
  服务端：按 state 取出事务 → 原子消费 → runAs(tenantId) → 用该配置换 token
        → 解析外部身份 → 查/建绑定 → 签发 tenant session
  返回：302 到前端承接页（仅站内相对路径）
```

**关键点：state 必须在 prepare 阶段绑定租户，callback 不做任何"猜租户"。**

### 6.3 身份模型

#### 6.3.1 先把 `openid` / `unionid` / `iss+sub` 说清楚

微信官方的速记公式是（[UnionID 机制](https://developers.weixin.qq.com/doc/oplatform/open/intro.html)）：

```text
微信用户 + AppID          = openid
微信用户 + 微信开放平台账号 = unionid
```

含义拆开看：

- **openid 是"某个具体应用里的编号"**。同一个微信用户，在 acme 的网站应用、acme 的小程序、beta 的小程序里，会拿到三个**不同**的 openid。所以 openid 的稳定身份键至少是 `(appId, openid)`。
- **unionid 是"某个微信开放平台账号下的编号"**。只有这些应用都绑定到**同一个开放平台账号**，同一用户的 unionid 才相同。所以 unionid 的稳定身份键是 `(开放平台账号, unionid)`，**不是**全局唯一用户标识。
- 因此：**unionid 相同 ≠ 同一个人**（可能来自两个不同公司的开放平台账号，字符串恰好相同）；**unionid 不同也 ≠ 不是同一个人**（可能一个应用没绑开放平台，只返回了 openid）。
- 通用 OIDC 的规则完全不同：`sub` 只是"在某个 issuer 内唯一且不会重新分配"，所以稳定键是 **`(iss, sub)`**；`email`、`preferred_username` 都**不能**作为身份键。

三个层次不要混：

| 标识 | 回答的问题 | 例子 |
|---|---|---|
| `openid` / `unionid` / `sub` | 这个人在**外部平台**是谁 | `oX1abc...` / `uX1abc...` |
| `tenant_id` | 这次登录要进**哪个企业** | acme |
| `user_id` / `person_id` | 在**本系统**里是哪个账号 / 哪个人 | `auth_user.id` / `auth_person.id` |

#### 6.3.2 表与命名空间

新增/调整：

```sql
-- 现有表补列
ALTER TABLE auth_oauth2_account
    ADD COLUMN provider_config_id CHAR(32) NOT NULL COMMENT '使用的租户/平台配置ID',
    ADD COLUMN namespace_type VARCHAR(32) NOT NULL COMMENT 'WECHAT_APP / WECHAT_OPEN_PLATFORM / OIDC_ISSUER / GITHUB',
    ADD COLUMN namespace_id VARCHAR(255) NOT NULL COMMENT 'appId 或 issuer 或开放平台账号标识',
    ADD COLUMN external_subject VARCHAR(255) NOT NULL COMMENT 'openid / unionid / sub / github user id';

-- 新唯一键：配置 + 命名空间 + 主体
ALTER TABLE auth_oauth2_account
    DROP INDEX uk_provider_user,
    ADD UNIQUE KEY uk_oauth2_external (tenant_id, provider_config_id, namespace_type, namespace_id, external_subject);

-- 可选：全局外部身份（跨租户归一提示，不自动授权）
CREATE TABLE auth_external_identity (
    id CHAR(32) NOT NULL,
    namespace_type VARCHAR(32) NOT NULL,
    namespace_id VARCHAR(255) NOT NULL,
    external_subject VARCHAR(255) NOT NULL,
    person_id CHAR(32) NULL COMMENT '关联的平台账号，可空',
    create_time DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_external_identity (namespace_type, namespace_id, external_subject)
);
```

**命名空间规则：**

| 外部标识 | namespace_type | namespace_id | external_subject |
|---|---|---|---|
| 微信网页/小程序 | `WECHAT_APP` | AppID | openid |
| 微信开放平台 | `WECHAT_OPEN_PLATFORM` | 开放平台账号标识 | unionid |
| 通用 OIDC | `OIDC_ISSUER` | 精确 issuer | sub |
| GitHub | `GITHUB` | 固定值 | GitHub user id |

**废弃 `unionid || openid`**（`WechatOAuth2ProviderClient.java:164/318`）：改为同时保存两条身份事实，在**同一可信开放平台账号**下用 unionid 关联，其余场景按 openid 独立。

### 6.4 微信小程序多租户配置

后续支持租户自配小程序时：

- 租户在 `web/` 配置自己的 `appId`/`appSecret`（`channel=MINI`），写入 `auth_tenant_oauth2_provider`；
- 小程序登录请求带 `appId` → 反查唯一租户 → 校验该租户 `enabled` 且 `appId` 匹配；
- **同一 appId 不允许被两个租户配置**（全局唯一约束）；
- 平台默认小程序（若有）用 `tenant_id='0'`，租户未配置时兜底；
- 回调/授权码校验必须使用该租户的 `appSecret`，禁止跨租户。

### 6.5 三端改造

**`web/`**

- 登录页按 `loginConfig` 展示登录方式；新增 `providerConfigId` 透传；
- "账号绑定"页展示"平台默认"与"本企业"来源，允许解绑租户级绑定；
- 租户设置页新增"第三方登录"：展示平台默认（只读）+ 本租户覆盖（可配）。

**`control/`**

- 新增「平台配置 → 登录方式」：维护 `tenant_id='0'` 的平台默认 provider 配置、启用/停用、回调地址；
- 新增"租户配置总览"：哪些租户覆盖了哪些 provider（只读）；
- provider 目录（`auth_oauth2_provider`）维护已有，补充 `allowed_endpoints` 编辑。

**`mobile/`（本期只做租户码 + 账号密码）**

> 已确认：移动端本期**不做**第三方登录，先把租户码 + 账号密码跑通；微信/OIDC 登录放到后续版本，届时再按系统浏览器 + Universal Link 方案接。

本期：

- 登录页强化"租户码"输入（现有 `LoginScreen` 已有 `tenantCode` 字段）；
- 租户码校验失败给出可读错误，不自动回退默认租户；
- 切换租户时清空本地缓存（字典/参数/品牌）；
- 保留 `providerConfigId` 等契约字段，但 UI 不展示第三方入口。

后续接入时（不在本期）：

- OAuth 走系统浏览器（iOS `ASWebAuthenticationSession` / Android Custom Tabs / HarmonyOS 对应能力），回调走 Universal Link / App Link；
- state + PKCE verifier 存 Keychain/Keystore，回调校验后清除。

### 6.6 迁移

1. 现有 `auth_tenant_oauth2_provider` 行保持为租户配置；
2. 把 YAML 中的平台默认配置导入为 `tenant_id='0'` 行；
3. `auth_oauth2_account` 补 `provider_config_id` / `namespace_*` / `external_subject`：
   - 微信：按 `provider_attributes.openid/unionid` 回填，无法判定命名空间的进入人工隔离表；
   - GitHub/OIDC：按 `provider_id` + 原 `provider_user_id` 回填；
4. 重建唯一键（先查重）；
5. 关闭 `unionid || openid` 逻辑，改为双身份写入。

---

## 7. 四端改造清单

### 7.1 后端（按模块）

| 模块 | 改动 |
|---|---|
| `nebula-base-common` | 新增 `TenantScopes.PLATFORM`、`PlatformConfigStore`；**删除 `systemTenantId` / `runAsSystem` / `configureSystemTenantId`**，新增 `runAsPlatform` |
| `nebula-base-mybatis` | `BaseFieldHandler` 支持平台作用域写入；`TenantTableRegistry` 登记新表；删除 `storage_file_variant` |
| `nebula-base-cache` | 按模块/租户前缀批量清理（`SCAN`+`UNLINK`）+ 平台变更广播 |
| `nebula-dict` | 合并算法、覆盖行、平台 API、**删除 `DictTenantDataProvisioner`** |
| `nebula-param` | 平台行解析、历史表、AAD 迁移、平台 API、**删除 `ParamTenantDataProvisioner`** |
| `nebula-scheduler` | 平台定义、`scheduler_job_param`、fanout、按租户 run、保留策略 |
| `nebula-storage` | 直传 SPI、`storage_quota_usage`、配额校验、扫描钩子、endpoint 白名单 |
| `nebula-auth` | 平台 provider 配置、统一 prepare/callback、身份命名空间、小程序多租户、**开户模板与步骤表、删除 `TenantResourceProvisioner` 与 `__system__`** |
| `nebula-notify` | 删除 `NotifyTenantDataProvisioner`；类别/模板/字段/渠道变体切 `tenant_id='0'` 平台行 + 租户覆盖（**连带改造**，见 §1.7.12） |
| `nebula-frontend` | `init` 可返回平台配置最近更新时间，供前端提示配置已更新（不作为缓存键） |
| `nebula-app-starter` | 装配新配置；默认 `cache.type=redis` |

### 7.2 `web/`（数据平面）

- 字典/参数页：来源标识、覆盖/恢复、平台项只读；
- 定时任务页：改为"参数 + 执行记录"；
- 存储页：直传开关、配额展示、后端能力提示；
- 登录/绑定页：provider 来源、租户级绑定；
- 全局：`init` 返回 `configVersion`，各 store 按版本失效。

### 7.3 `control/`（控制平面）

> 现状：`control/` 只有「控制台概览 / 企业管理 / 全局用户」三个页面（`control/src/app.tsx:53-60`、`control/src/layouts/control-layout.tsx:34-38`），**没有任何平台配置页面**。本次要补的正是这一块——否则"平台行"只有数据、没有配置入口，闭环是断的。

#### 7.3.1 导航结构

```text
控制台概览        /
企业管理          /tenants
全局用户          /persons
─────────────────────────────
平台配置
  ├─ 数据字典      /platform/dict
  ├─ 系统参数      /platform/param
  ├─ 定时任务      /platform/scheduler
  ├─ 附件存储      /platform/storage
  ├─ 登录方式      /platform/oauth2
  ├─ 通知模板      /platform/notify
  ├─ 开户模板      /platform/tenant-templates
  └─ 配置审计      /platform/audit
```

- 菜单固定、不依赖租户菜单树（与现有 `control-layout.tsx` 一致）；
- 只有 `platformAdmin=true` 才渲染「平台配置」分组；后端仍以 `PlatformAdminGuard` 为准；
- 路由挂在 `ProtectedLayout` 下，未登录跳 `/login`。

#### 7.3.2 页面清单（每个平台数据类型都有入口）

| 页面 | 路由 | 核心能力 | 关键约束 |
|---|---|---|---|
| **平台字典** | `/platform/dict` | 类型/项 CRUD；启停；排序；查看被多少租户覆盖 | 被覆盖的项 **不能删除**，只能停用；`item_value` 创建后不可改 |
| **系统参数** | `/platform/param` | 按模块分组；新增/编辑/删除；敏感参数只写不读；查看覆盖租户数 | `scope=TENANT` 的参数不在此页；加密参数只显示"已配置" |
| **定时任务** | `/platform/scheduler` | 任务列表；Cron 编辑；启停；默认参数 JSON（按 `paramClass` 校验）；fanout 并发度；跨租户执行总览 | 任务 code 不可改；停用前提示"所有租户停止执行" |
| **附件存储** | `/platform/storage` | 默认后端配置（filesystem/db/minio/oss/cos）；后端能力矩阵；租户配额列表；用量排行 | endpoint 必须过 allowlist；AK/SK 只写不读 |
| **登录方式** | `/platform/oauth2` | provider 目录；平台默认 provider 配置（`tenant_id='0'`）；启用/停用；回调地址；`allowed_endpoints` | secret 只写不读；`client_id` 变更需二次确认 |
| **通知模板** | `/platform/notify` | 类别/模板/字段/渠道变体；模板预览；查看覆盖租户数 | `field_code`/`is_required`/`channel_type` 不可改；被覆盖的模板不能删 |
| **开户模板** | `/platform/tenant-templates` | 模板列表/版本；编辑草稿；发布；diff；批量升级 dry-run | 升级只做加法；发布后旧版本归档 |
| **配置审计** | `/platform/audit` | 按模块/时间/操作人筛选；查看 before/after（脱敏） | 只读；不显示 secret/明文 |

**租户详情补两个页签**（在现有「企业详情」抽屉里）：

- **开通步骤**：`GET /api/platform/tenants/{id}/provision-steps`，展示 12 步状态、失败原因、重试按钮；
- **配置覆盖**：该租户对平台字典/参数/通知模板/provider 的覆盖清单（只读），用于排障时判断"为什么这个租户行为不一样"。

#### 7.3.3 统一交互规范（避免每个页面各写一套）

| 规范 | 说明 |
|---|---|
| **来源标识** | 所有列表列出来源：`PLATFORM` / `TENANT` / `OVERRIDDEN`；平台行用浅色底区分 |
| **删除 vs 停用** | 先查引用：有租户引用 → 只能"停用"，按钮 tooltip 说明原因与引用数；无引用才允许"删除" |
| **危险操作** | 删除平台项、改 `client_id`、批量升级模板、调整配额，必须二次确认 + 填写原因 |
| **只写不读** | secret / AK / SK / 加密参数统一显示"已配置 / 未配置"，不显示值、不提供"查看" |
| **dry-run 优先** | 模板升级、批量重置等批量操作先出预演结果（影响租户数、新增/变更条目），确认后执行 |
| **审计可见** | 每个页面右上角提供"查看变更记录"跳到 `/platform/audit?module=xxx` |
| **空态/错误态** | 空态给"新建"入口；错误态展示错误码 + 请求 ID，不吞异常 |

#### 7.3.4 平台与租户的边界（页面级）

| 数据 | 控制平面（`/platform/**`） | 数据平面（`/api/**`） |
|---|---|---|
| 字典 | 维护平台行 | 维护本租户覆盖行 + 只读平台行 |
| 参数 | 维护平台行 | 维护本租户覆盖行 + 只读平台行 |
| 任务 | 维护任务定义/Cron/默认参数 | 只读任务 + 维护本租户参数 |
| 存储 | 平台默认后端 + 租户配额 | 本租户后端配置（如允许）+ 查看配额 |
| 登录 | provider 目录 + 平台默认凭据 | 本租户覆盖凭据 + 启停 |
| 通知 | 平台模板/字段/变体 | 本租户文案覆盖 + 渠道启停 |
| 模板 | 模板编辑/发布/升级 | 只读"当前模板版本"（企业信息页展示） |

#### 7.3.5 闭环验收（页面维度）

一条完整链路必须能走通，才算闭环：

```text
控制台建平台字典项
  → 租户在 web 看到该项（来源 PLATFORM）
  → 租户覆盖 label
  → 控制台看到"1 个租户覆盖"，删除按钮被禁用
  → 控制台停用该项
  → 租户仍看到自己的覆盖值，但标记"平台已停用"
  → 控制台改平台默认值
  → 未覆盖租户立即变化，覆盖租户不变
  → 配置审计能看到上述每一次变更
```

参数、通知模板、登录 provider 各自走一遍同样的链路。

### 7.4 `mobile/`（本期范围）

- 登录：租户码 + 账号密码（不做第三方登录）；
- 切换租户：清空旧租户缓存；
- 字典/参数：只读缓存（缓存随平台变更事件清理）；
- 存储：先只做"服务端中转"上传（直传在对象存储后端上线后再接）；
- 推送：按租户注册（已有 `tenant-push-coordinator`）。

---

## 8. 分阶段实施

| 阶段 | 内容 | 验收 |
|---|---|---|
| **P0 内核** | `TenantScopes.PLATFORM`、`PlatformConfigStore`、缓存清理与广播、审计扩展、`TenantTableRegistry` 登记 | 平台行可读写；租户上下文读不到平台行；平台改配置后全量缓存可清 |
| **P1 字典 + 参数** | 合并算法、覆盖行、平台 API、前端页面、迁移脚本 | 平台改值后租户立即生效（TTL 内）；租户覆盖优先；恢复默认可用 |
| **P2 定时任务** | `scheduler_job_param`、平台定义、fanout、每租户 run、保留策略 | 新增租户自动获得任务执行；单租户失败不影响其他；参数覆盖生效 |
| **P3 存储** | 直传 SPI、配额、quarantine、扫描、控制平面配额页 | 大文件直传成功；超配额拒绝；过期对象自动清理 |
| **P4 登录/身份** | 平台 provider 配置、统一 prepare/callback、命名空间、小程序多租户 | 平台默认登录可用；租户覆盖生效；微信 web+mini 同人可关联；跨租户不误归一 |
| **P5 开户模板 + 删除 `__system__`** | `auth_tenant_template`、`auth_tenant_provision_step`、模板升级、控制平面模板页；导出模板后**物理删除 `__system__`** | 新租户按步骤表开通；失败可重试；模板升级只做加法；`__system__` 无残留行 |
| **P6 清理** | 删除 `DictTenantDataProvisioner`/`ParamTenantDataProvisioner`/`NotifyTenantDataProvisioner`、**通知模板切平台行**、文档对齐、删死代码 | 文档与代码一致；无残留复制逻辑；通知发送走合并模板 |

每个阶段独立可发布，P1 不依赖 P2/P3/P4。

---

## 9. 风险与问题清单

### 9.1 高优（必须先解决）

1. **平台行被租户写入**：任何 `runAs(PLATFORM)` 的写接口必须 `PlatformAdminGuard`；租户侧 DTO 不接受 `tenantId`。
2. **`tenant_id='0'` 与现有 CHECK/唯一键**：`CHECK (tenant_id <> '')` 允许 `'0'`，但需检查所有唯一键是否以 `tenant_id` 打头（否则平台行与租户行冲突）。
3. **存量复制行让平台升级失效**：不清理等值租户行，等于没做继承（见 2.7 / 3.7）。
4. **密文 AAD 未绑租户**：平台行与租户行同 key，密文可互换；必须迁移。
5. **默认租户被误删/停用**：单租户模式会整体不可用；需保护。
6. **平台默认 provider 覆盖 YAML 的兼容**：迁移期需双读，避免上线即登录失败。

### 9.2 中优（设计时就要定）

7. 字典覆盖行的树形 `path` 只在合并时计算，不能落库（否则平台项变动后 path 失效）。
8. 字典平台项被租户覆盖时禁止删除，只能停用；控制平面要在删除前展示引用数，避免误操作。
9. 参数历史表不能存明文（加密参数）。
10. 定时任务 fanout 在大租户量下的耗时与线程池隔离。
11. `scheduler_job_run` 保留策略（建议 90 天 + 归档）。
12. Quartz `JobKey` 从 `tenantId:jobCode` 改 `0:jobCode`，需同步规范与运维文档。
13. 存储配额 `reserved` 与 `used` 的并发一致性（行锁 + 原子 UPDATE）。
14. 直传的 CORS 配置（OSS/COS/S3 均需单独配置）。
15. 微信小程序 `appId` 全局唯一约束与存量数据冲突。
16. `unionid || openid` 迁移导致的历史重复账号，需要人工合并工具。
17. 移动端 OAuth 回调的 Universal Link/App Link 配置（iOS/Android/HarmonyOS 三端）——**本期不做**，但接口契约要预留。
18. `control/` 只保留超级管理员，需确保平台配置接口全部走 `PlatformAdminGuard`，不能只靠前端隐藏菜单。
19. **删除 `__system__` 是不可回滚动作**：必须全量备份 + 预发演练 + 校验脚本同批；模板内容要先固化为 `default@1`，否则删完就没有模板源。
23. **通知模板合并的字段语义**：`is_required`、`field_code`、`channel_type` 属平台 schema，租户不能改；只能改文案与启停，否则会出现"模板渲染缺字段"。
24. **通知平台模板删除**：与字典同规则，被租户覆盖时禁止删除，只能停用。
20. **模板升级误覆盖租户自定义**：升级必须"只做加法"，删除/覆盖类变更一律禁止；需要 dry-run 与审计。
21. **半成品租户可登录**：`provision_status != ACTIVE` 必须被 `TenantResolver` 拒绝，且控制平面要能看到失败步骤。
22. **模板版本回填**：存量租户没有 `template_code/template_version`，回填前无法做差异化升级；需一次性回填并记录。

### 9.3 低优（可后续）

19. 字典 label 的 i18n（可用 `sys_i18n_message`，本次不做）。
20. 参数发布快照/灰度（本次只做历史 + 回滚）。
21. 存储病毒扫描的具体引擎选型。
22. 平台配置变更的审批流。

### 9.4 已知的文档/实现漂移（本次一并修）

| # | 位置 | 问题 | 处理 |
|---|---|---|---|
| 1 | `docs/projects/nebula/param/*.md` | 描述了 `min_value/max_length/validator_regex/visible_flag` 等**不存在**的字段与校验能力 | 按代码重写 |
| 2 | `docs/projects/nebula/storage/design-and-implementation.md` §4.6 | 仍写"删除时按引用计数"，实际是事件异步回收 | 改文档 |
| 3 | 同上 §4.4 / `overview.md` | 仍写"公共 bind 端点"，实际只剩内部端点 | 改文档 |
| 4 | `docs/projects/nebula/storage/ddl.md` | 基于 H2 测试 schema，**缺 `tenant_id`** | 改为以 `docs/sql/init` 为准 |
| 5 | `docs/spec/12-multitenancy.md:947` | 仍列已删除的 `storage_file_variant` | 删条目，同时清 `TenantTableRegistry` |
| 6 | `nebula-scheduler/README.md` §5.4/§5.5/§7/§8 | `nebula.scheduler.xxl.sync-enabled` **不存在** | 删描述或补实现 |
| 7 | `docs/projects/nebula/dict/*.md` | `status/default_flag/extra_json`、`uk(code)`、端口 `17779` 均不存在 | 按代码重写 |
| 8 | `docs/projects/nebula/auth/design-and-implementation.md` | 列出不存在的 `IOAuth2ClientService` / `IOAuth2AccountService`；绑定唯一键写成 `(provider_id, provider_user_id)` | 按代码重写 |
| 9 | `SystemParamFeignClient.java:29` | `path="/api/param/system-params"` 与本地 `@RequestMapping("/api/param")` 不一致，remote 模式 404 | 统一路径并补契约测试 |
| 10 | 各模块 `configuration.md` | 把 `nebula.{module}.mode` 描述成门控开关，实际无代码读取 | 改为"由 Maven 依赖决定"，或实现注解 |
| 11 | 定时任务 | `docs/projects/nebula/` 下无 `scheduler/`，设计语义全压在模块 README | 新建模块文档并登记侧边栏 |
| 12 | `dictItemByType` 缓存 | 只有 evict、没有 put，命名空间空转 | 本次合并重构时删除 |

## 10. 测试策略

| 层次 | 重点 |
|---|---|
| 单元测试 | 合并算法（平台/租户/覆盖/隐藏/树）、参数三级回退、任务参数合并与校验、配额原子性 |
| 集成测试（H2/Testcontainers） | 平台行读写隔离、租户插件不越权、Redis 缓存版本失效 |
| 端到端 | 单租户 → 多租户切换、平台改字典 → 租户生效、任务 fanout、直传全链路、OAuth 全链路 |
| 安全测试 | 租户伪造 `tenantId`、platform 接口越权、预签名 URL 越权、state 重放、跨租户 fileId |
| 性能 | 1000 租户 fanout、字典合并 1000 项、配额并发 100 QPS |

---

## 11. 已确认与仍待确认

### 11.1 已确认（本版已按此更新）

| # | 决策 | 落地位置 |
|---|---|---|
| 1 | **平台配置不引入版本号**；平台变更时按模块前缀清空缓存 | §1.5、§7.1 |
| 2 | **平台可删自己的数据**；租户自定义数据不可删；平台项被租户覆盖时禁止删除，只能停用 | §2.3 |
| 3 | **配额只做租户级**；上限放 `auth_tenant`，用量放 `storage_quota_usage` | §5.4 |
| 4 | **控制平面只需要超级管理员**，不新增平台配置角色 | §7.3 |
| 5 | **移动端本期只做租户码 + 账号密码**，第三方登录后续版本 | §6.5、§7.4 |
| 6 | **保留默认租户**，单租户 = 默认租户的特例；单转多不迁数据 | §1.3 |
| 7 | **开户模板**改为"版本化模板 + 步骤表 + 状态机"，身份复制 / 配置引用 | §1.7 |
| 8 | **`__system__` 直接删除**，不设过渡期；模板来自代码模板 + `auth_tenant_template` | §1.1、§1.7.10 |
| 9 | **默认租户的 `code` 允许修改**，与其他租户一致；默认租户可按 ID 替换 | §1.3 |
| 10 | **模板升级新增菜单自动授权给 `ADMIN`**，租户管理员后续可调整 | §1.7.7 |
| 11 | **任务 fanout 并发度默认 4**，控制平面可配置 | §4.4 |
| 12 | **模板只做一套 `default`**，不按行业拆分 | §1.7.4 |

### 11.2 已无待确认项

本轮问题已全部确认：

1. 通知模板**同批**切平台行（见 §1.7.12）。
2. 旧 `default` 租户 code 变更后，旧子域名**保留 30 天 301**。
3. 其余见 §11.1。

---

## 12. 附：关键现状证据索引

| 结论 | 证据 |
|---|---|
| 租户解析与单租户回退 | `TenantIdResolver.java:21-34` |
| 多租户开关与默认租户 | `TenantProperties.java:14-52` |
| 平台作用域不可登录（`'0'` 保留） | `TenantResolver.java:87-99` |
| 租户表清单 | `TenantTableRegistry.java:20-60` |
| 字典表结构 | `docs/sql/init/mysql/01-init-structure.sql:380-411` |
| 参数表结构 | `docs/sql/init/mysql/01-init-structure.sql:720-739` |
| 参数回退逻辑 | `SystemParamServiceImpl.java:258-266` |
| 任务表结构 | `docs/sql/init/mysql/01-init-structure.sql:745-796` |
| 启动同步只跑默认租户 | `SchedulerJobSyncRunner.java:59-67` |
| 任务参数合并 | `SchedulerDispatchService.java:105-115` |
| 存储 SPI | `StorageBinaryStore.java:13-77` |
| 存储下载模式 | `StorageDownloadModes.java`、`StorageServiceImpl.java:565` |
| OAuth 租户配置解析 | `TenantOAuth2ProviderConfigResolver.java:36-112` |
| 微信身份解析 | `WechatOAuth2ProviderClient.java:146-165,298-319` |
| 小程序 appId 反查 | `OAuth2MiniTenantResolverImpl.java:29-50` |
| OAuth state 结构 | `OAuth2LoginStateCacheService.java:282-298` |
| 绑定唯一键 | `docs/sql/init/mysql/01-init-structure.sql:359-374` |
| `__system__` 被当模板源 | `TenantResourceProvisioner.java:72-140`、`DictTenantDataProvisioner.java:42-47`、`NotifyTenantDataProvisioner.java:46-53` |
| 平台登录借用 `__system__` | `LoginServiceImpl.java:303` |
| `__system__` 配置与上下文 | `TenantProperties.java:50`、`TenantContext.java:18/89/117`、`NebulaCommonAutoConfiguration.java:33` |
| 默认租户已有保护 | `PlatformTenantServiceImpl.java:263/282/349-351` |
