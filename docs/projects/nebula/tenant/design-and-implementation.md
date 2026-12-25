# 多租户设计与实现

本文说明 Nebula 多租户的实际实现链路。源码位置以当前 `../nebula` 仓库为准。

## 1. 代码结构

| 位置 | 职责 |
| --- | --- |
| `nebula-base-common` | `TenantProperties`、`PersonProperties`、`TenantContext`、`PlatformConfigStore`、`TenantStatusListener` |
| `nebula-base-mybatis` | `TenantTableRegistry`、`NebulaTenantLineHandler`、`TenantBaseEntity`、MyBatis 拦截器注册 |
| `nebula-base-cache` | `TenantAwareCache`、`TenantAwareDynamicTtlCache`、租户缓存前缀 |
| `nebula-base-web` | `NebulaContextTaskExecutor` 传播租户与用户上下文 |
| `nebula-base-cloud` | Feign 入站恢复与出站传播 `X-Tenant-Id` / `X-Tenant-Code` |
| `nebula-auth` | 租户解析、绑定、会话、平台/租户管理接口、租户资源初始化 |
| `nebula-frontend` | `init` 返回当前租户品牌信息 |
| 各业务模块 | 租户实体继承 `TenantBaseEntity`，按需实现 `TenantStatusListener` |
| `web` / `mobile` / `packages/client-sdk` | 子域识别、企业码、全局登录、企业切换、租户级推送 |

## 2. 租户解析链路

### 2.1 匿名请求

匿名请求（没有 `Authorization` 头）由 `TenantContextFilter` 解析租户：

1. 读取 `X-Tenant-Code`，存在则按企业编码解析；
2. 否则读取 Host，判断是否为配置的租户子域名；
3. 解析成功写入 `TenantContext`，请求结束后清理；
4. 解析失败直接按统一 `ApiResult` 返回错误，不进入 MVC。

```mermaid
flowchart TD
    A[匿名请求] --> B{有 X-Tenant-Code?}
    B -- 是 --> C[按租户编码解析]
    B -- 否 --> D{Host 是租户子域名?}
    D -- 否 --> E[不设置租户上下文]
    D -- 是 --> F[按 Host 解析]
    C --> G[校验 ACTIVE 且不是平台层]
    F --> G
    G -- 成功 --> H[TenantContext.set]
    G -- 失败 --> I[返回 auth.19001/auth.19002/auth.19003]
```

解析规则：

- Host 归一化：小写、去端口、去尾点、IDN 转 punycode、拒绝 IP；
- 只接受 `nebula.tenant.base-domains` 下的**一层**子域名；
- 保留子域名（`auth`、`api`、`www`、`admin`、`login` 等）不会被当作租户；
- 平台层 `'0'` 不是 `auth_tenant` 行，不能作为登录租户，解析时按租户不存在处理；
- `SUSPENDED` / `EXPIRED` / `DELETED` 返回 `auth.19003`（`TENANT_DISABLED`）。

> 匿名场景下 `X-Tenant-Code` 优先于 Host，用于登录页手动输入企业代码；Web 端也可能从当前
> 子域自动提取企业码并发送该头。已认证请求只信令牌所属租户，不用请求头覆盖它。

`GET /api/frontend/init` 和 `GET /api/frontend/brand-assets/{slot}` 有单独的匿名品牌兜底规则：没有显式企业码时，针对配置的裸基域或可识别、但未找到租户的子域，可使用 ACTIVE 默认租户。显式企业码解析失败不回退；这不是普通 API 的默认租户兜底。平台登录和令牌刷新有独立处理，不要求从 Host 解析租户。

内置 Gateway 始终删除 `X-Tenant-Id`，仅对 `GET /api/frontend/init`、`GET /api/auth/get-auth-config` 和 `GET /api/auth/tenant-login-entry` 保留 `X-Tenant-Code`；其他路径和方法删除该头。品牌资源槽位不接受企业码头，避免固定 URL 被共享缓存时返回错误租户资源。子域部署仍须验证 Auth 实际看到的 Host。Feign 的内部上下文恢复默认关闭，只可在可信服务通信中按需启用。

### 2.2 已认证请求

携带令牌的请求由 `OpaqueTokenAuthenticationFilter` 处理，`TenantContextFilter` 直接跳过，避免客户端用请求头覆盖令牌所属租户：

1. 从缓存加载 `UserContextDto`；
2. 多租户开启时取会话里的 `tenantId`，缺失则视为无效会话；
3. 在 `TenantContext.runAs(tenantId, ...)` 中刷新用户快照；
4. 重新校验租户与绑定关系（租户 `ACTIVE`、关联 `ACTIVE`、平台账号 `ACTIVE`）；
5. 校验通过后写入 `CurrentUserContext` 与 `TenantContext`。

因此已认证请求的租户来源**只有令牌**，`X-Tenant-Id` 不会被业务代码信任。

## 3. 全局身份登录与企业关联

### 3.1 登录流程

```mermaid
sequenceDiagram
    participant U as 用户
    participant W as Web/Mobile
    participant A as Auth
    participant D as DB

    U->>W: 输入全局用户名密码或个人联系方式验证码
    W->>A: POST /api/auth/login 或全局 person OTP 顶层端点
    A->>A: 校验全局 person 凭证并解析登录目标
    A->>D: 查询 person 的有效 auth_person_user 关联
    alt 一个可用企业关联
        A->>A: 签发该企业会话
        A-->>W: SESSION + accessToken / refreshToken
    else 多个可用企业关联
        A-->>W: TENANT_SELECTION + 一次性 selectionTicket
    else 无可用关联且未指定企业
        A-->>W: 受限 ACCOUNT_ONLY，不签发企业会话
    else 显式企业目标无可用关联
        A-->>W: 通用认证失败
    end
```

关键点：

- 密码登录仅使用全局 person 用户名和密码；手机、邮箱 OTP 仅验证已确认的全局个人联系方式；三者均不得回退至租户 `auth_user` 本地密码或工作联系方式认证。
- 企业成员关联只决定登录目标的资格，不通过旧绑定挑战补建或重新绑定关联；显式目标无有效关联时拒绝登录，不枚举其他企业。
- 未指定目标且有多个可用关联时，只返回短时一次性租户选择票据，兑换时再次校验目标企业和关联状态。
- OAuth 使用独立的作用域、配置与绑定校验流程，不改变密码/Person OTP 的全局身份登录规则。

### 3.2 关联状态与登录结果

| 关联状态 | 平台账号状态 | 结果 |
| --- | --- | --- |
| 无记录、`PENDING` 或 `REVOKED` | — | 不构成可登录的企业关联；显式目标失败，不返回绑定挑战 |
| `ACTIVE` | person `ACTIVE` | 关联可用于当前目标登录；仍须通过目标企业及登录策略校验 |
| `ACTIVE` | person `DISABLED`/`LOCKED` | 通用认证失败，不签发令牌，也不能通过重新绑定绕过 |

## 4. 已有绑定挑战流程的范围说明

历史租户登录绑定挑战（`bindingRequired`、`bindingTicket`、`CREATE_NEW` / `BIND_EXISTING`）不是当前密码或 Person OTP 的登录契约，也不是缺少 ACTIVE 关联时的降级路径。当前关联建立、邀请承接和账号认领应遵循全局身份规范中的独立受控流程；不要将此处旧流程图或旧字段用于新客户端接入。代码中可能仍存在未退役的绑定管理 API，它们不改变上述登录契约。

## 5. 会话内容与切换

租户会话的 `UserContextDto` 增加：

```text
tenantId, tenantCode, tenantName,
personId,
platformAdmin
```

- `platformAdmin` 在租户会话中恒为 `false`；平台管理员身份只在 `PLATFORM` 会话中生效，不能借租户会话调用平台管理接口；
- 刷新令牌时重新校验租户状态与绑定关系；
- 租户会话缓存是**全局缓存**，key 为令牌本身，租户信息存在会话值里。

切换企业不做令牌交换：

```text
点击“切换到 beta”
  → 导航到 https://beta.<base>/
  → 目标子域有有效令牌：直接进入
  → 没有或过期且无法刷新：进入该租户登录页
```

Web 端每个子域独立使用 `localStorage` 存令牌；Mobile 同一时刻只保留一个租户会话，切换企业先注销旧租户推送、清理本地会话，再以新企业代码重新登录。

## 6. 数据隔离

### 6.1 MyBatis 拦截器

- `TenantLineInnerInterceptor` 在 `PaginationInnerInterceptor` **之前**注册；
- **单租户也注册租户插件**：平台层模板/默认配置与默认租户数据同处租户表，读取隔离不能省略；
- 租户表查询自动追加 `tenant_id = ?`；插入不依赖数据库默认值，由 `TenantIdResolver` 显式填充；
- 拦截器的租户条件由 `TenantIdResolver` 使用当前 `TenantContext` 解析；多租户缺失即失败，单租户回退 `default-tenant-id`。实体未显式设置 `tenantId` 时，写入填充也用该解析器。不要让客户端直接赋值实体的 `tenantId`；
- 无租户上下文且单租户默认值缺失时，查询/写入立即失败，不写空串、不回退平台层。

### 6.2 表分类

`TenantTableRegistry` 维护两张表清单：

- **GLOBAL**：`auth_tenant`、`auth_tenant_domain`、`auth_person`、`auth_person_user`、`auth_oauth2_provider`、`frontend_app_release`，以及 `QRTZ_*`；
- **TENANT**：业务表（`auth_user`、`auth_role`、`auth_menu`、`sys_param`、`sys_dict_*`、`sys_notify_*`、`storage_*`、`scheduler_*`、`audit_record`、`event_*`、`frontend_user_preference` 等）。

多租户下 `strict=true` 时启动校验所有 MyBatis 实体表都已分类，未分类直接启动失败；`strict=false` 时未分类表按全局表处理并汇总打一条 WARN。单租户下不阻止启动，只汇总提示并按全局表放行。完整清单见 [建表与数据模型](./ddl.md)。

### 6.3 实体与手写 SQL

- 租户表实体继承 `TenantBaseEntity`（基类实现 `TenantScoped`），`tenant_id` 由 `BaseFieldHandler` 通过 `TenantIdResolver` 显式写入；
- 无实体基类的租户表实体实现 `TenantScoped` 并提供 `tenantId` 字段；只对 `TenantScoped` 自动填充；
- 全局表实体继承 `BaseEntity`；
- 数据库 `tenant_id` 为 `NOT NULL` 且无 DEFAULT；
- 手写 SQL 必须显式绑定服务端解析的 `tenant_id`，不要假定所有语句都经过租户插件；原生 JDBC 不经过 MyBatis 租户插件；
- `auth_person_user` 是全局表但含 `tenant_id`，禁止让拦截器自动填充/过滤，租户侧查询必须显式带条件。

### 6.4 查询语义

- 租户业务表查不到就是没有，**运行时不回退平台层**；
- 平台层默认配置可作为配置读取的基线，新租户开通使用代码内置模板与步骤表；
- 字典、参数、任务参数、通知模板和登录 provider 各自定义平台默认与租户覆盖规则，不靠 MyBatis 拦截器隐式合并；详见 [配置说明](./configuration.md)。

## 7. 缓存隔离

- 多租户开启且已有租户上下文时，未登记为全局的缓存自动加 `{tenantId}::` 前缀（`TenantAwareCache` / `TenantAwareDynamicTtlCache`）；缺少上下文时包装器不加前缀，后台业务访问租户缓存前必须显式恢复租户；
- 全局缓存通过 `nebula.tenant.ignore-caches` 登记，默认包括会话、绑定票据、OAuth state、登录失败/验证码/找回密码、租户域名解析等；
- 全局缓存可能在租户上下文建立前读取；它们的专用 key 和校验规则由各调用方负责，不能把租户业务缓存放到该命名空间；
- `RedisDynamicTtlCache` 与 Spring `RedisCacheManager` 两条路径规则一致。

## 8. 异步、事件、调度与存储

| 场景 | 实现 |
| --- | --- |
| `@Async` | `NebulaContextTaskExecutor` 捕获并恢复 `TenantContext`、用户上下文、请求上下文 |
| 本地事件 | 发布时记录当前 `tenantId`，分发时 `TenantContext.runAs(event.tenantId, ...)` |
| 远程事件/Outbox | envelope 带 `tenantId`；relay 用 `TenantContext.ignore` 扫描，逐条恢复租户 |
| 幂等 | 消费幂等键带 `tenant_id` |
| 调度 | 任务记录带 `tenant_id`；执行前校验租户状态，租户不可用时跳过并记录 `SKIPPED` |
| 租户状态联动 | 租户停用后撤销会话；共享触发器不按租户暂停，执行期记 `SKIPPED` |
| 存储 | key 前缀 `t/{tenantId}/`；内容复用和签名下载都限定在租户内；`storage_content` 带 `tenant_id` |
| 审计 | 记录 `tenant_id`、`person_id`、`operator_tenant_id`、`target_tenant_id` |
| 服务调用 | 出站 Feign 传播租户头；入站 `UserContextFilter` 恢复租户，已认证请求仍以令牌为准 |

## 9. 租户开通

平台管理员创建租户时，`PlatformTenantServiceImpl.create` 在一个事务内完成：

1. 校验并归一化租户编码（`^[a-z][a-z0-9-]{1,31}$`，不能是保留子域）；
2. 写入 `auth_tenant`，生命周期状态 `ACTIVE`、开通状态 `REQUESTED`；登录还要求开通完成；
3. 如传了子域名，写入 `auth_tenant_domain`；
4. 调用 `TenantProvisioningService`，按代码内置模板与 `auth_tenant_template` 执行步骤表；
5. 开通步骤用请求指定的用户名、密码、昵称、邮箱覆盖管理员默认资料；
6. 提交事务；状态联动在提交后执行。

`TenantProvisioningService` 按步骤创建：

- 组织、角色、管理员账号；
- user-role、user-org 关联；
- 菜单、按钮、API 目录与授权。

字典、参数、通知模板不再复制成租户行：运行时读平台行（`tenant_id='0'`），租户需要不同取值时写覆盖行。步骤已 `SUCCESS` 的不会重复执行，失败从失败步骤重试。根组织名称替换为新租户名称，管理员默认 `admin / 123456`，创建参数可覆盖。

初始化数据中的两个特殊标识：

| 标识 | 用途 |
| --- | --- |
| 平台层 `'0'` | 只存平台默认配置，不是 `auth_tenant` 行，不能登录 |
| 固定 ID / `default` | 第一个真实租户；用于单租户业务读写及指定的启动期操作 |

默认租户受保护：不能暂停、不能删除（`auth.19022`（`DEFAULT_TENANT_PROTECTED`））。

## 10. 平台管理员边界

控制平面 `control/` 通过 `POST /api/auth/platform-login` 认证 ACTIVE 平台管理员，签发不绑定 `tenantId` 或租户用户的 `PLATFORM` 会话。`PlatformAdminGuard` 同时校验会话类型与 `platformAdmin=true`；默认租户的 `TENANT` 令牌不能替代平台令牌。

历史的数据平面平台账号租户密码入口 `/api/auth/person-login` 已退役；当前全局用户名密码使用 `POST /api/auth/login`，全局 person 邮箱/手机号验证码使用 `POST /api/auth/send-email-code`、`POST /api/auth/send-phone-code`、`POST /api/auth/email-login` 与 `POST /api/auth/phone-login`。这些 OTP 顶层 URI 不认证租户本地账号。控制平面仍由 `POST /api/auth/platform-login` 签发不绑定 `tenantId` 或租户用户的 `PLATFORM` 会话。平台账号自助仍使用数据平面的租户会话，不提供跨租户代登录或跨租户换令牌。

租户管理员只能操作当前租户；`TenantSettingsController` 允许平台管理员或当前租户 `ADMIN` 角色读写设置。租户 OAuth 配置中，平台管理员可通过查询参数显式指定目标租户，租户管理员只能操作当前租户。

## 11. 关键源码索引

```text
nebula-base/nebula-base-common/.../config/TenantProperties.java
nebula-base/nebula-base-common/.../config/PersonProperties.java
nebula-base/nebula-base-common/.../context/TenantContext.java
nebula-base/nebula-base-mybatis/.../tenant/TenantTableRegistry.java
nebula-base/nebula-base-mybatis/.../tenant/NebulaTenantLineHandler.java
nebula-base/nebula-base-cache/.../tenant/TenantAwareCache.java
nebula-base/nebula-base-web/.../config/NebulaContextTaskExecutor.java
nebula-base/nebula-base-cloud/.../filter/UserContextFilter.java
nebula-auth/nebula-auth-core/.../security/TenantContextFilter.java
nebula-auth/nebula-auth-core/.../security/PlatformAdminGuard.java
nebula-auth/nebula-auth-core/.../service/TenantResolver.java
nebula-auth/nebula-auth-core/.../service/PersonBindingService.java
nebula-auth/nebula-auth-core/.../service/impl/DefaultLoginSessionService.java
nebula-auth/nebula-auth-core/.../service/impl/PlatformTenantServiceImpl.java
nebula-auth/nebula-auth-core/.../provisioning/TenantProvisioningService.java
```
