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
| `web` / `mobile` / `packages/client-sdk` | 子域识别、企业码、绑定挑战、企业切换、租户级推送 |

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

内置 Gateway 默认删除 `X-Tenant-Id` 和 `X-Tenant-Code`。因此移动端或非子域 Web 仅发送企业码头并不足以在默认 Gateway 后选中租户。子域部署应验证 Auth 实际看到的 Host；确需企业码入口时应单独设计并验证其网关策略。Feign 的内部上下文恢复默认关闭，只可在可信服务通信中按需启用。

### 2.2 已认证请求

携带令牌的请求由 `OpaqueTokenAuthenticationFilter` 处理，`TenantContextFilter` 直接跳过，避免客户端用请求头覆盖令牌所属租户：

1. 从缓存加载 `UserContextDto`；
2. 多租户开启时取会话里的 `tenantId`，缺失则视为无效会话；
3. 在 `TenantContext.runAs(tenantId, ...)` 中刷新用户快照；
4. 重新校验租户与绑定关系（租户 `ACTIVE`、关联 `ACTIVE`、平台账号 `ACTIVE`）；
5. 校验通过后写入 `CurrentUserContext` 与 `TenantContext`。

因此已认证请求的租户来源**只有令牌**，`X-Tenant-Id` 不会被业务代码信任。

## 3. 租户登录与强制绑定

### 3.1 登录流程

```mermaid
sequenceDiagram
    participant U as 用户
    participant W as Web/Mobile
    participant A as Auth
    participant D as DB

    U->>W: 输入租户用户名/验证码/OAuth
    W->>A: POST /api/auth/login
    A->>A: 解析租户 + 校验租户状态与登录方式
    A->>D: 在当前 tenant_id 认证 auth_user
    A->>D: 查询 (tenant_id, user_id) 关联
    alt 关联 ACTIVE 且平台账号 ACTIVE
        A->>A: 签发租户会话
        A-->>W: accessToken / refreshToken
    else 无关联 / PENDING / REVOKED
        A-->>W: bindingRequired + bindingReason（非 PENDING 才有票据）
    end
    W->>U: 展示绑定页
```

关键点：

- 绑定判定**只在租户认证成功后**进行；
- 登录前不查询平台账号，不根据输入的用户名/邮箱/手机号猜测账号是否存在；
- 没有有效绑定时不签发任何租户令牌；
- `PENDING` 只返回等待审批，不签发绑定票据，也不允许再建第二条关联。
- 手机/邮箱验证码与 OAuth 也先在当前租户定位 `auth_user`，再进行平台账号绑定；它们不会通过全局 `person` 猜测租户。

### 3.2 判定结果

| 关联状态 | 平台账号状态 | 结果 |
| --- | --- | --- |
| 无记录 | — | `bindingReason=NO_LINK`，签发绑定票据 |
| `PENDING` | 任意 | `bindingReason=LINK_PENDING`、`pendingApproval=true`，不签发票据 |
| `REVOKED` | 任意 | `bindingReason=LINK_REVOKED`，签发绑定票据，完成后更新原记录 |
| `ACTIVE` | `ACTIVE` | 绑定有效，签发租户会话 |
| `ACTIVE` | `DISABLED`/`LOCKED` | `auth.19012`（`PERSON_DISABLED`），不签发令牌，也不能通过重新绑定绕过 |

## 4. 绑定票据与绑定动作

- 票据缓存在 `bindingTicketCache`（全局缓存），默认 TTL 600 秒，可通过 `nebula.person.binding-ticket-ttl-seconds` 调整；
- 票据只包含 `tenantId`、`userId`、`loginType`、预填资料等，不包含密码或验证码；
- 服务端从票据恢复租户与用户，请求体中的 `tenantId` / `userId` 一律忽略；
- 票据与发起登录的租户绑定，不能拿到其他租户使用；
- 绑定成功或转为 `PENDING` 后删除票据，避免重放。

绑定页提供两个显式动作：

| 动作 | 行为 |
| --- | --- |
| `CREATE_NEW`（默认） | 以租户用户名为建议值创建平台账号；用户名全局冲突返回 `auth.19009` |
| `BIND_EXISTING` | 服务端独立校验已有平台账号的用户名和密码后建立关联 |

`CREATE_NEW` 的约束：

- 用户名重新格式化与校验：小写、3–32 位、字母开头、只允许 ASCII 字母/数字/`.`/`_`/`-`；
- 必须设置平台密码，长度按 `nebula.person` 密码配置校验；
- 平台账号已存在但无本租户关联时，仍然返回 `NO_LINK`，不自动关联；
- 同一平台账号已关联本租户其他用户时返回 `auth.19018`。

`BIND_EXISTING` 的约束：

- 租户密码、租户验证码、租户 OAuth 结果不能作为平台账号凭据；
- 已有平台账号的邮箱/手机号不会被租户预填值合并；
- 平台账号被禁用返回 `auth.19012`。

## 5. 会话内容与切换

租户会话的 `UserContextDto` 增加：

```text
tenantId, tenantCode, tenantName,
personId,
platformAdmin
```

- `platformAdmin` 来自绑定的 `auth_person.platform_admin`；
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

数据平面的 `POST /api/auth/person-login` 是另一条路径：先检查该平台账号在当前租户的 ACTIVE 关联，再校验平台密码及租户用户状态，成功签发 `TENANT` 会话；没有有效关联返回 `auth.19023`，不会进入绑定挑战。平台账号自助仍使用数据平面的租户会话。不提供跨租户代登录或跨租户换令牌。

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
