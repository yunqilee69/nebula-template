# NEBULA 多租户需求与架构设计

> 状态：设计定稿（未发布全局身份重构）；目标契约、当前 checkout 接线及真实部署/验收证据必须分别标注。
> 适用模块：`nebula-base-*`、`nebula-auth`、`nebula-dict`、`nebula-param`、`nebula-notify`、`nebula-storage`、`nebula-scheduler`、`nebula-audit`、`nebula-event`、`nebula-frontend`、`nebula-gateway`、`web`、`control`、`mobile`、`packages/client-sdk`  
> 目标：在 NEBULA 中实现“控制平面与数据平面分离 + 全局身份认证后选择已关联租户 + 每租户独立子域名 + 平台账号与租户账号分离 + 租户级登录配置”的多租户能力。

> 全局身份重构（未发布）：认证与全局身份的新库目标契约见[全局账号规范](./12-global-identity.md)，其规范性条款取代本文中较早的认证流程和旧版租户本地凭证/绑定描述。本文继续定义租户隔离和运行架构。源码接线不证明已部署或验收；旧路由存在不等同于满足目标契约。`0` 是平台配置作用域，不是租户，不得配置为 `default-tenant-id`。配置、服务、各端客户端和初始化 SQL 必须来自同一版本，不混用旧会话或旧数据结构。

---

## 0. 结论先行

1. **平台账号是全局身份，租户会话必须落到当前租户账号。**
    新契约不支持租户本地凭证或旧登录绑定挑战。全局认证成功后，只能选择该身份已有且符合登录策略的有效租户关联；多租户未指定入口且没有候选时使用受限个人会话。详见[全局账号规范](./12-global-identity.md)。

2. **平台账号与租户账号分离。**  
   `auth_person` 只回答“你是谁”；`auth_user` 回答“你在该租户是谁、有什么角色”。平台账号不携带任何租户权限。

3. **控制平面与数据平面分离。**  
   控制平面是独立前端工程 `control/`，部署在独立域名或独立端口，只允许平台管理员登录，负责企业生命周期、域名、成员邀请和全局用户查询；数据平面 `web/` 部署在各租户子域名，只承载租户业务与租户内管理。两者复用同一个后端，但使用独立的登录入口、导航和本地令牌存储。

4. **每个租户一个子域名，暂不做自定义域名。**  
   例如 `acme.app.example.com`。所有租户共享一个 base domain，使用通配证书。控制平面使用独立域名（如 `console.example.com`）或独立端口，不复用租户子域名，也不通过租户菜单进入。

5. **认证后选择租户，不做跨租户换令牌。**
   全局身份认证后，多租户候选通过短时、一次性的 `selectionTicket` 展示；选择前不签发任何租户令牌。选择确认后才签发目标租户会话。此票据只确认已认证身份可选择的候选租户，不是租户令牌、通用 SSO code 或可交换既有令牌的凭证。已登录后的企业切换仍是导航到目标子域，并使用其本域令牌或重新登录。

6. **统一全局身份认证与控制平面管理员认证相互独立。**
   业务密码入口 `POST /api/auth/login` 使用全局用户名加密码；个人手机／邮箱使用独立的 person OTP 登录接口。控制平面独立使用 `POST /api/auth/platform-login`；业务入口不签发、不兑换控制平面会话或旧 handoff。全局 `username` 归一为小写并唯一；`display_name` 负责展示。

7. **全局联系方式与租户工作联系方式是不同数据。**
   `auth_person` 保存经本系统独立验证的个人联系方式，用于登录与找回。`auth_user.email/phone` 只代表租户工作联系方式，不因同值自动复制、合并、验证或绑定。

8. **OAuth2 配置按租户隔离，单租户默认租户配置同样生效。**  
   平台 OAuth 与企业 OAuth 是独立入口与身份范围。企业 OAuth 必须选定企业并使用该企业有效配置，不可按缺失或停用回退到平台。平台 OAuth 首次注册全局账号不等于加入任何企业。企业 OAuth 只认证本企业成员，不具有全局凭证权限。

9. **平台管理员不提供跨租户代登录。**    平台管理员不签发任何跨租户令牌，也没有只读旁路；不得要求租户共享凭证。排障通过批准的成员邀请/关联和本企业普通权限进行，依照[全局账号规范](./12-global-identity.md)。

10. **全量初始化与存量升级分开。**
    原始多租户改造方案不做存量回填。后续 0.4.0 平台层改造有单独的开发期迁移，生产只应使用目标发布版本交付的脚本，不执行 `unreleased` 增量或重跑全量初始化。

11. **默认单租户兼容。**  
    `nebula.tenant.enabled=false` 同样使用 `auth_person` 认证，目标固定为 `default-tenant-id`；必须有该企业的有效成员关系。不允许候选选择、降级本地成员认证或浏览器覆盖默认目标。

12. **内置两个管理员账号：默认企业管理员 `admin` 与平台管理员 `platformadmin`。**
    初始化 SQL 创建两个已激活的全局账号：`admin`（`platform_admin=0`）通过固定 ID 的 `auth_user` + `auth_person_user` 关联绑定默认企业的 `ADMIN` 成员（`ACTIVE`、已写 `verified_at`），只能登录数据平面；`platformadmin`（`platform_admin=1`）没有任何 `auth_user` / `auth_person_user` 关联，只能通过 `/api/auth/platform-login` 登录控制平面取得不绑定租户的 `PLATFORM` 会话。两个账号均在初始化 SQL 中内置初始密码 `12345678`（BCrypt 哈希）。控制平面权限仍只认 `PLATFORM` 会话且 `platformAdmin=true`，租户会话不能调用平台管理接口；`platformadmin` 在单租户模式下没有租户数据可见性，也不会出现在租户用户列表中。

13. **企业资料由租户自助维护，平台保留兜底编辑能力。**
    数据平面「系统管理 → 高级配置 → 企业信息」页签由租户管理员维护企业名称、简称、Logo、对外联系方式、官网、地址、行业、简介、默认语言/时区与登录页品牌（含登录页页脚：版权文案、备案号、公开联系邮箱/电话、官网）；企业代码、域名、状态仍由平台持有，租户只读。企业资料读取使用 `TENANT_PROFILE_QUERY`，保存使用 `TENANT_PROFILE_UPDATE`，内置 `ADMIN` 默认授权，自定义角色可按需授予。控制平面仍可编辑同样字段，但属于排障/交付手段，不写租户审计、不通知租户。移动端只读展示企业资料，不提供编辑入口。

---

## 1. 术语与身份模型

| 术语 | 表 | 说明 |
|---|---|---|
| 控制平面 | `control/` | 独立前端工程，平台管理员专用：企业生命周期、域名、邀请、全局用户 |
| 数据平面 | `web/` | 部署在租户子域名的业务管理端，只承载租户内能力 |
| 租户 | `auth_tenant` | 企业/组织，多租户隔离边界 |
| 租户编码 | `auth_tenant.code` | 公开、不可变，可下发给用户 |
| 租户子域名 | `auth_tenant_domain.domain` | 如 `acme.app.example.com` |
| 全局身份 | `auth_person` | 全局用户名、可空密码摘要、已验证个人联系方式及全局状态；详见[全局账号规范](./12-global-identity.md) |
| 平台管理员 | `auth_person.platform_admin=1` | 可登录控制平面；初始账号 `platformadmin`，不绑定任何租户，没有租户数据可见性 |
| 平台账号-租户账号关联 | `auth_person_user` | 一个 person 关联多个租户用户 |
| 租户成员 | `auth_user` | 租户内资料及业务关系，角色/组织/权限的授权主体；不拥有全局用户名或密码 |
| 会话范围 | tenant / account-only / platform | 租户会话绑定 `tenantId + userId + personId`；受限个人会话不含企业权限；Control 平台会话仅限平台管理员。不能混用或升级范围 |
| 租户级 OAuth 配置 | `auth_tenant_oauth2_provider` | 每个租户自己的第三方登录 App |

关系：

```mermaid
erDiagram
    AUTH_TENANT ||--o{ AUTH_TENANT_DOMAIN : "拥有子域名"
    AUTH_TENANT ||--o{ AUTH_USER : "拥有租户账号"
    AUTH_TENANT ||--o{ AUTH_TENANT_OAUTH2_PROVIDER : "拥有登录配置"
    AUTH_PERSON ||--o{ AUTH_PERSON_USER : "关联"
    AUTH_USER ||--o{ AUTH_PERSON_USER : "被关联"
    AUTH_USER ||--o{ AUTH_USER_ROLE : "角色"
    AUTH_USER ||--o{ AUTH_USER_ORG : "组织"
    AUTH_USER ||--o{ AUTH_OAUTH2_ACCOUNT : "第三方绑定"
```

**核心原则：**

- `auth_person.id` 是人的全局身份；
- `auth_user.id` 是人在某个租户内的身份；
- 角色、组织、权限、数据范围只挂在 `auth_user` 上；
- 全局身份本身不含企业权限；只有有效的 `auth_person_user` 关联和对应 `auth_user` 可签发租户会话。受限个人会话与 Control 会话不是租户会话。

---

## 2. 总体架构

### 2.1 域名布局

```text
example.com                     官网/营销（可选）
console.example.com             控制平面：平台管理员专用（推荐独立域名）
app.example.com                 数据平面 base domain
acme.app.example.com            租户 A
beta.app.example.com            租户 B
```

- 租户子域名**只做一层**，base domain 建议为 `app.example.com`，通配证书 `*.app.example.com`。
- 控制平面使用独立域名（如 `console.example.com`）或独立端口，**不要**放在租户 base domain 下；如果必须放在同一 base domain，必须把该标签加入保留子域名，避免被解析为租户。
- 控制平面登录不携带 `X-Tenant-Code`，也不依赖 Host 解析租户；平台会话从不绑定租户。
- 不提供 `api.<tenant>` 之类按租户拆分的 API 域名；API 可通过各租户子域反向代理 `/api`，或统一 `api.example.com`。

### 2.2 登录路径

```text
控制平面登录：
  console.example.com/login
    → POST /api/auth/platform-login（用户名 + 密码，无租户头，独立控制平面入口）
    → 认证 auth_person，要求 status=ACTIVE 且 platform_admin=1；签发 PLATFORM 会话（无 tenantId、无 userId）
    → GET /api/auth/current-user
    → 校验 sessionType=PLATFORM 且 platformAdmin=true
        → 通过：进入控制平面
        → 失败：清空本地令牌，拒绝进入

业务登录（企业域名）：
   acme.app.example.com/login
     → 业务主入口按全局身份契约验证 auth_person（username/password 或已验证个人联系方式 OTP）
     → 验证当前目标企业与 ACTIVE auth_person_user 关联
     → tenant session（携带 tenantId、userId、personId）
   裸域登录按目标关联数可能返回 ACCOUNT_ONLY / SESSION / TENANT_SELECTION；精确 DTO、旧入口行为及当前实现差距见全局身份规范。

```

控制平面与数据平面使用不同的本地令牌键（`nebula-control.*` 与 `nebula-web.*`），互不读取、互不覆盖。后端 `PlatformAdminGuard` 仍是平台接口的最终权限边界。

### 2.3 切换企业

```text
acme 页面点击“切换到 beta”
  → window.location.assign('https://beta.app.example.com/')
  → beta 前端检查本域 tenant token
      → 有效：直接进入
      → 无效/过期：展示 beta 登录页
  → 用户在 beta 登录页完成认证（或刷新失败后重新登录）
```

**不提供：**

- `POST /api/auth/tenant/switch`；
- 跨租户令牌交换；
- SSO 一次性 code；
- 平台账号独立会话或父域 Cookie。

### 2.4 平台账号自助与控制平面

平台账号自助不单独部署页面：

- 数据平面个人详情页（`/profile/info`）同页展示企业资料与当前会话可维护的平台账号资料，不使用页签；
- 「我的企业」仅在 `/api/frontend/init` 返回 `loginConfig.tenantEnabled=true` 时显示并加载企业列表与关联数据；单租户模式不影响其他平台账号设置；
- 所有接口使用当前租户令牌，`personId` 从会话读取，不接收客户端传入。

平台管理放在独立控制平面 `control/`：

- `control/` 是独立的 Vite + React 工程，拥有自己的登录页、硬编码导航和令牌存储，不消费租户菜单树；
- 固定导航：控制台概览、企业管理、全局用户；
- 登录使用 `/api/auth/platform-login`，直接认证 `auth_person` 中 `platform_admin=1` 的账号，不携带租户头；初始平台管理员 `platformadmin` 没有租户成员关联，只能进入控制平面，而默认企业管理员 `admin` 的 `platform_admin=0`，只能登录数据平面；平台管理员若经显式邀请同时拥有某租户成员关联，两个入口仍分别签发 `PLATFORM` 与租户会话；
- 登录成功后必须调用 `/api/auth/current-user`，只有 `sessionType=PLATFORM` 且 `platformAdmin=true` 才允许进入；否则立即清空令牌并提示“无权登录控制台”；
- 控制平面只面向平台管理员，不提供租户切换、租户业务菜单或租户内管理；
- 接口由 `PlatformAdminGuard` 校验：必须是 `PLATFORM` 会话且 `platform_admin=true`，不再比较租户 ID；
- 数据平面不再保留「租户配置」菜单；平台管理能力只加在 `control/`。

租户内的业务配置（成员、角色、组织、OAuth、登录策略）仍由租户管理员在租户内完成。

---

## 3. 租户与子域名

### 3.1 租户编码

- `code` 公开、不可变，作为企业编码下发给用户；
- 如果 `code` 同时作为默认子域名，必须满足 DNS 规则：

```text
^[a-z][a-z0-9-]{2,31}$
```

- 不允许大写、下划线、连续 `-`、首尾 `-`；
- 保留字：`auth`、`api`、`www`、`admin`、`login`、`static`、`assets`、`docs`、`status`、`mail`、`support`、`help`、`blog` 等；
- 如果业务必须展示大写公司码，增加 `display_code`，但 API 和子域名只使用 `code`。

### 3.2 子域名

- 每个租户一个主域名，记录在 `auth_tenant_domain`；
- 域名由平台管理员在控制平面「企业管理 → 企业详情 → 域名」中统一分配和维护，租户成员不能自行修改；
- 添加域名时按 `<code>.<base-domain>` 预填，平台管理员确认后写入；DNS 解析由运维侧配合完成；
- 子域名改名后旧域名保留 30 天 301 跳转，并同步更新邀请链接、OAuth 回调、邮件模板；
- 租户删除后子域名保留期至少 90 天，不能立即分配给新租户。

### 3.3 解析规则

普通请求的解析顺序为：

```text
已验证的租户域名
  > 显式 tenantCode（仅平台主域、开发环境、邀请链接）
  > App/构建配置
```

匿名企业发现只允许以下两个精确的 **GET** 路径接收受控的 `X-Tenant-Code`：
`/api/frontend/init` 和 `/api/auth/tenant-login-entry`。
`/api/frontend/init` 可一次返回租户公开品牌与登录配置（包括 `loginConfig`）；
其他 HTTP 方法、相近路径和所有普通业务路径都必须剥离该请求头。固定品牌资源
`/api/frontend/brand-assets/{slot}` 仍是公开匿名资源路径，但不接受企业码请求头，租户仅按可信 Host 或该资源接口既有的品牌兜底规则解析。
上述发现路径的解析顺序为：

```text
已验证的租户域名
  > 显式 `X-Tenant-Code`（仅在上述精确 GET 路径）
  > 配置的 default-tenant-id 对应的 ACTIVE 普通租户（仅公开品牌路径的裸域/未知子域兜底）
```

- Host 归一化：小写、去端口、去尾点、IDN 转 punycode、拒绝 IP；
- 只接受配置的 base domain 后缀，防止 `acme.app.example.com.evil.com`；
- 只信任可信代理的 `Host` / `X-Forwarded-Host`，网关剥离外部同名头；
- 租户子域上忽略 `?tenantCode=` 覆盖，避免跨租户钓鱼；
- Web 在裸 IPv4（或 `localhost` 等无法从域名识别租户的入口）生成邀请链接时，可在链接查询参数中保留 `tenantCode`，仅作为前端回退提示；不从 IPv4 首段推导企业码，不改变服务端拒绝 IP 作为租户 Host 的规则，也不决定邀请码绑定的企业；
- 网关仅对上述三个精确 GET 路径保留外部 `X-Tenant-Code`，并始终剥离外部 `X-Tenant-Id`；其他路径和方法不得把客户端租户头送到下游。保留下来的企业码一旦提供即为权威选择，必须归一化后校验；编码无效、租户不存在、停用或未完成开通时直接报错，不能回退 Host、缓存或默认租户；可信租户 Host 与显式企业码冲突也必须拒绝；
- 多租户模式下，普通 API 及需要租户上下文的匿名请求必须严格解析租户，不能因裸基域、未知子域或解析失败回退默认租户；固定品牌资源仅按可信 Host 或其既有公开品牌兜底规则解析，不接受企业码头。第 11.1.1 节两个匿名邀请注册端点按邀请码确定目标企业，不采用裸域默认租户兜底，也不额外接受 `X-Tenant-Code`；
- `default-tenant-id` 必须指向 ACTIVE 的普通租户，不能指向平台层 `'0'`；默认租户解析失败时，品牌接口也直接报错；
- 租户状态为 `SUSPENDED`/`EXPIRED`/`DELETED` 时，已验证的租户子域名仍解析到品牌化停用页，不返回通用 404。

### 3.4 企业码下发

- 平台不提供公开租户列表、租户搜索、租户选项接口；
- 平台管理员在控制平面创建企业后拿到 `https://acme.app.example.com` 和 `acme` 编码，再交付给租户管理员；
- 通过邮件、二维码、入职文档下发；
- 企业码是公开标识，不是密码；解析接口仍需限流，避免批量探测。

---

## 4. 平台账号（`auth_person`）

### 4.1 数据字段

```sql
CREATE TABLE auth_person (
    id CHAR(32) NOT NULL,
    username VARCHAR(64) NOT NULL,
    display_name VARCHAR(100) NULL,
    email VARCHAR(254) NULL,
    phone VARCHAR(16) NULL,
    email_verified_at DATETIME NULL,
    phone_verified_at DATETIME NULL,
    password VARCHAR(100) NULL,
    credentials_activated TINYINT NOT NULL DEFAULT 0,
    credentials_version BIGINT NOT NULL DEFAULT 0,
    status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE', -- ACTIVE/DISABLED/LOCKED
    platform_admin TINYINT NOT NULL DEFAULT 0,
    last_login_time DATETIME NULL,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_person_username (username),
    UNIQUE KEY uk_person_email (email),
    UNIQUE KEY uk_person_phone (phone)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='平台账号';
```

PostgreSQL：`TINYINT` → `SMALLINT` 或 `BOOLEAN`，`DATETIME` → `TIMESTAMP`。

全局邮箱/手机号分别存于 `email` / `phone`（trim + lowercase / E.164），可空且全局唯一；空值必须为 `NULL`。仅在对应 `email_verified_at` / `phone_verified_at` 非空时，该联系方式才可作为 person OTP 登录标识。不得从租户 `auth_user` 工作联系方式、邀请收件人或 OAuth 返回值复制或验证。全局联系方式与各租户工作联系方式和邀请收件人相互独立。`password` 列只存 BCrypt 单向哈希（见[安全规范](./09-security.md)），禁止明文或可逆加密。

### 4.2 username 规则

- 全局唯一；
- 写入前 `trim` + 转小写，数据库只存一个 `username`，直接比对；
- 3–32 位；
- 只允许 ASCII 字母、数字、`.`、`_`、`-`，必须以字母开头；
- 不允许 `@`；统一全局登录的密码标识仅为 username。邮箱/手机号只能走全局 OTP，不支持邮箱/手机号 + 密码，也不以租户本地联系方式猜测全局身份；
- 不允许纯数字；纯数字格式只用于手机号标识解析；
- 保留 `admin`、`root`、`system`、`support` 等；
- 建议不允许修改；确需修改时保留历史并设置冷却期，防止旧 username 被抢注。

### 4.3 展示名

- `display_name` 必填，可中文、可重复、可修改；
- 租户内的展示优先使用 `auth_user.nickname`，没有时回退 `auth_person.display_name`；
- 审计中同时记录 `personId`、`username`、`displayName`。

### 4.4 登录方式

登录行为与结果见[全局账号规范](./12-global-identity.md)。业务表单使用全局身份认证；邮箱/手机号仅使用已验证的个人联系方式 + OTP，租户工作联系方式不是登录凭证。Control 的独立账号密码认证不通过业务 handoff：

| 方式 | 请求 | 前置条件 |
|---|---|---|
| 全局用户名 + 密码 | 目标业务表单 `POST /api/auth/login` | `auth_person` 密码已设置且账号状态允许登录 |
| 全局手机号 OTP | 对应业务登录表单/全局 person OTP 服务 | 手机号经本系统验证并归属 `auth_person` |
| 全局邮箱 OTP | 对应业务登录表单/全局 person OTP 服务 | 邮箱经本系统验证并归属 `auth_person` |

- 数据平面 person 认证后，未指定企业时按可用 ACTIVE 关联数返回受限个人会话（零个）、企业会话（一个）或受保护的租户选择（多个）；显式目标不符合条件时不返回其他企业候选；
- Control 不使用租户选择，只接受平台管理员账号密码认证；同一账号在数据平面仍按其企业成员身份登录。旧 handoff 兑换路由已退役；
- 独立全局 person 注册（`POST /api/auth/person/register`）已延期，当前没有路由；已解析企业目标下的注册请求见 11.1.1 节。

### 4.5 找回与安全

- 全局账号创建、个人联系方式验证和密码找回遵循[全局账号规范](./12-global-identity.md)。租户工作联系方式或邀请收件人不得作为全局验证依据；密码找回仍须执行联系方式验证、限流与审计。
- `/api/auth/forgot-password/*` 服务调用全局 person 找回流程；密码变更返回 `RESET_COMPLETE`，不签发会话。租户管理员重置成员密码与成员改密兼容接口均返回 `LOGIN_CLIENT_UPGRADE_REQUIRED`；`auth_user` 不拥有可登录密码。此处描述代码调用链，不代表端到端验收。
- 全局 person OTP 登录校验失败最多尝试 5 次，超限立即作废该验证码；发送和登录另按客户端 IP、设备指纹（X-Device-ID 或 User-Agent）及规范化联系方式实施短时限流；每个渠道/联系方式每小时最多请求 5 次发送。`PERSON_LOGIN` 对未验证/未启用的联系方式和发送失败返回相同的成功响应，不发送或保存验证码；
- 其他登录失败采用渐进延迟与 IP/设备限流，避免全局永久锁定被用于跨租户 DoS；
- 平台账号被禁用时，所有租户会话不可再续期；
- 平台账号删除/注销时撤销所有关联和会话，租户业务数据保留。

---

## 5. 租户成员与关联

`auth_user` 只保存企业成员业务资料及权限主体字段，不保存登录凭证。`auth_person_user` 是 person 与企业成员间显式关联。全局凭证、验证、绑定/认领和恢复的唯一规范为[全局账号规范](./12-global-identity.md)。不得为旧客户端行为新增 tenant-local 认证。

### 5.1 租户成员字段

目标 `auth_user` 字段以[全局账号规范](./12-global-identity.md)及目标初始化 SQL 为准；历史设计中的租户本地用户名/密码字段和相关唯一键不构成目标契约。

历史版本的租户本地字段、唯一键、绑定挑战和注册扩展已废弃，不是现行契约。`auth_user` 的目标字段及关联边界以[全局账号规范](./12-global-identity.md)和目标初始化 SQL 为准；不能由工作联系方式、租户用户名、同名或 OAuth 属性推断/创建关联。

历史版本的租户本地认证、绑定挑战、绑定票据、租户注册扩展和“其它登录方式首次绑定”流程均已废弃，不是现行接口、验收或新实现要求。目标行为统一以[全局账号规范](./12-global-identity.md)为准：

- 业务认证只能验证全局 `auth_person` 凭证或已验证个人联系方式 OTP；`auth_user` 工作联系方式和兼容 username 不能登录、找回、验证所有权或自动关联。
- `auth_person_user` 只由本人全局验证、有效邀请或明确受控认领建立；不能按同名、工作联系方式或第三方属性自动匹配/创建关联。初始化 SQL 创建的固定默认企业 `admin` person/member 关联直接写入 `ACTIVE`（来源 `ADMIN`、已写 `verified_at`），不存在运行期自动认领、新建或重绑其他关联的例外。
- `PENDING`、`REVOKED`、禁用关联和状态必须按全局规范处理。租户本地 OTP 入口已移除；旧 `bindingTicket`、`CREATE_NEW`/`BIND_EXISTING`、绑定完成和 handoff 均不是目标能力。

### 5.6 邀请成员（目标）

邀请码授权加入指定企业，不证明接受者身份。新用户以邀请 OTP 验证个人联系方式后注册；既有账号须本人全局认证后接受。两条路径均遵守[全局账号规范](./12-global-identity.md)，不使用租户本地凭证、工作联系方式或共享密码。

1. 租户管理员可为本企业创建邀请，平台管理员可在控制平面为指定企业创建。普通邀请可选邮箱、手机号、企业内角色或组织；`expiresInDays` 默认 7，`maxUses` 默认 1 且范围为 1–1000。服务端使用 `SecureRandom` 生成 8 位邀请码，数据库只存哈希，原码和链接只在创建时返回，后续不可查询；邮件或短信交付依对应通道，见事务通知条款。
2. 未指定联系方式时为开放邀请，接受者须至少验证一种个人联系方式；指定一项时该项须匹配并已验证，指定两项时两项均须匹配并已验证。新用户按邀请用途完成 OTP；既有账号使用其经本系统 OTP 验证的个人联系方式。收件地址、企业成员资料和第三方声明均不能替代验证。
3. 邀请注册在同一事务创建非平台管理员的全局 person、企业成员及 `ACTIVE` 关联。服务端生成全局唯一、可由本人按凭证规则修改的用户名，不要求初始密码。已归属既有账号的联系方式不得用来匿名重建账号或建立关联。普通邀请只分配其显式配置的企业角色和组织，不可绕过首管开通；首管使用控制平面受控、指定联系方式且限用一次的引导邀请。
4. 邀请仅用于绑定的企业，未过期、未撤销且成功次数少于 `maxUses` 时才可使用；授权管理员撤销后拒绝新使用，不影响已成功加入的成员。成员、关联、授权和成功次数在同一事务提交，并发成功次数不得超过上限。发码、校验、失败、回滚、重复加入及已有成员均不消耗次数，不覆盖已撤销或禁用的关联。
5. 发码、注册和接受须限制来源 IP、设备的尝试频率；不得记录邀请码明文或含邀请码的链接及请求路径。注册或接受成功不直接签发企业会话，须走正常登录。以上为目标契约，部署与撤销能力须按版本单独验收。

### 5.7 关联状态与撤销

本小节的状态模型是目标关联记录的生命周期说明，不授权租户管理员直接转移全局账号。撤销保留键和关联历史；不能将被撤销记录当作首次登录，也不得通过旧绑定挑战恢复。恢复或认领必须经本人全局验证并满足冲突/会话失效规则（见[全局账号规范](./12-global-identity.md)）。

| 事件 | 处理 |
|---|---|
| 租户用户被禁用 | 关联保留但不可登录；撤销该用户该租户的会话 |
| 租户用户被删除 | 关联置 `REVOKED`；撤销会话；平台账号保留 |
| 平台账号被禁用 | 关联保留但不可登录；撤销该 person 所有租户会话 |
| 关联被用户/管理员撤销 | 置 `REVOKED`；撤销该租户会话；恢复必须由本人按全局账号规范显式认领，不能走旧绑定挑战 |
| 非邀请流程的关联处于 `PENDING` | 不签发令牌；不新建关联；满足该流程自身批准条件后置 `ACTIVE`；邀请流程不能以管理员审批替代本人验证 |
| 租户被暂停 | 保留关联；撤销该租户全部会话；不可进入 |

`auth_person_user`：

```sql
CREATE TABLE auth_person_user (
    id CHAR(32) NOT NULL,
    person_id CHAR(32) NOT NULL,
    tenant_id CHAR(32) NOT NULL,
    user_id CHAR(32) NOT NULL,
    link_status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE', -- PENDING/ACTIVE/REVOKED
    link_source VARCHAR(32) NOT NULL,                  -- INVITE/FIRST_LOGIN/BIND_EXISTING/ADMIN/CLAIM/OAUTH2/TENANT_BOOTSTRAP
    verified_at DATETIME NULL,
    revoked_at DATETIME NULL,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_person_tenant (person_id, tenant_id),
    UNIQUE KEY uk_tenant_user (tenant_id, user_id),
    KEY idx_person_user_person (person_id, link_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='平台账号与租户账号关联';
```

> `auth_person_user` 是全局表，不参与租户拦截器自动过滤/填充；租户侧查询必须显式带 `tenant_id`。

### 5.8 事务邮件

全局凭证找回只使用经本系统验证的个人联系方式；租户管理员不能代重置全局凭证。认证/租户事务邮件仍按此处既有 SMTP 配置所有权区分；初始引导秘密不是 `sys_param` 业务数据，勿存入参数库或与 SMTP 配置混淆。详细凭证契约见[全局账号规范](./12-global-identity.md)。

邮件配置分两套，来源不同、互不读取。

**数据平面（租户）**：租户级 `sys_param`，每个租户独立维护，不存在跨租户兜底：

| 层 | 参数键 | 默认值 | 说明 |
|---|---|---|---|
| 通道开关 | `auth.code.email.provider` | `builtin-smtp` | `builtin-smtp` 使用本租户 SMTP；`none` 关闭认证/租户事务邮件 |
| SMTP | `notify.email.smtp-host` | 空 | SMTP 服务器地址 |
| SMTP | `notify.email.smtp-port` | `587` | SMTP 端口 |
| SMTP | `notify.email.security` | `STARTTLS` | `NONE` / `STARTTLS` / `SSL` |
| SMTP | `notify.email.username` | 空 | 登录账号，同时作为发件人 |
| SMTP | `notify.email.password` | 空 | 密码或授权码，`is_encrypted=1` 加密落库 |

**控制平面（平台管理端）**：部署级应用配置 `nebula.tenant.email.*`，不读取任何租户的 `sys_param`：

| 层 | 配置键 | 默认值 | 说明 |
|---|---|---|---|
| 通道开关 | `nebula.tenant.email.provider` | `builtin-smtp` | `builtin-smtp` 使用下面的 SMTP 配置；`none` 关闭控制平面邮件 |
| SMTP | `nebula.tenant.email.smtp-host` | 空 | SMTP 服务器地址 |
| SMTP | `nebula.tenant.email.smtp-port` | `587` | SMTP 端口 |
| SMTP | `nebula.tenant.email.security` | `STARTTLS` | `NONE` / `STARTTLS` / `SSL` |
| SMTP | `nebula.tenant.email.username` | 空 | 登录账号，同时作为发件人 |
| SMTP | `nebula.tenant.email.password` | 空 | 密码或授权码；由环境变量注入，不提交仓库 |

- 控制平面配置是部署级配置，不落 `sys_param`，不在租户参数页面展示或修改；
- SMTP 是同步调用，两套内置发送器共用同一传输实现，固定设置连接 5s、读 10s、写 10s 超时，避免请求线程被不可达服务器占住；
- 邮件中的企业链接由 `nebula.tenant.entry-url-template` 生成，支持 `{code}`、`{domain}` 占位符；未配置时按租户主域名或 `base-domains` 拼装。该模板是部署级入口配置，不是租户 SMTP 参数；
- 事务邮件文案不再写死在代码中，统一存放在 `sys_notify_template` 的 EMAIL 变体，由通知模块的渲染器和 `BuiltinAuthTemplateEmailSender` 同步发送：

| 场景 | 模板编码 | 字段 |
|---|---|---|
| 平台账号邮箱验证码 | `EMAIL_VERIFICATION_CODE` | `code`、`expireMinutes` |
| 用户自助找回密码邮箱验证码 | `EMAIL_PASSWORD_RECOVERY_CODE` | `code`、`expireMinutes` |
| 成员邀请 | `TENANT_INVITATION` | `tenantName`、`expiresInDays`、`entryUrl`、`hasEntryUrl`、`invitationCode`（兼容名 `invitationToken`）、`hasInvitationToken`、`invitationLink`、`hasInvitationLink` |
| 加入企业欢迎 | `TENANT_JOINED` | `tenantName`、`entryUrl`、`hasEntryUrl` |
| 密码/凭证通知（历史通知事件，不能替代全局凭证找回） | `PASSWORD_RESET` | `userId`、`username`、`nickname` |

- 事务邮件模板可在「系统管理 → 通知管理 → 模板管理」查看、租户覆盖与恢复默认；数据平面使用租户有效模板，控制平面只使用平台模板。模板或 EMAIL 变体缺失/未启用返回 `auth.10037`；
- 模板目录、后缀、编码和缓存由 `nebula.template.*` 配置，默认 `classpath:/templates/`；渲染器仍保留 resources 模板能力，业务方可以把自定义资源目录放在前面，但认证/租户事务邮件不再使用 classpath 模板；
- 纯文本模板使用 Thymeleaf TEXT 语法，如 `[(${username})]`、`[(${notify.currentDateTime})]`、`[# th:if="${hasValue}"]...[/]`；HTML 模板使用 `th:text`、`th:if`、`th:href`，变量默认自动转义；
- EMAIL 变体可选 `html_content_template`：配置后发送 `multipart/alternative`（纯文本 + HTML），未配置时只发纯文本；
- 通知中心模板仍存 `sys_notify_template_variant`，使用同一个渲染器。`EMAIL` 变体可选 `html_content_template`，配置后发送 `multipart/alternative`（纯文本 + HTML）；其他渠道配置 HTML 会被拒绝；
- 模板字段编码只允许 `^[A-Za-z_][A-Za-z0-9_]*$`，且不能使用保留变量 `notify`；旧语法 `${key}` 不再兼容，存量模板必须按 `docs/sql/unreleased/*/05-notify-template-thymeleaf-html.sql` 迁移为 `[(${key})]`；
- 发送事件与失败策略：

| 事件 | 收件人 | 配置来源 | 失败策略 |
|---|---|---|---|
| 平台账号邮箱验证码 | 全局 person 邮箱 | `nebula.tenant.email.*`（部署级） | 匿名请求发送失败可跳过；通道开启但配置缺失返回 `auth.10037` 或认证邮件配置错误 |
| 用户自助找回密码邮箱验证码 | 状态为 ACTIVE 且凭证已启用的全局 person 的已验证邮箱 | `nebula.tenant.email.*`（部署级） | 匿名请求不暴露账号是否存在；发送失败不创建验证码 |
| 生成成员邀请（租户管理） | `invitation.email` | 当前租户 `notify.email.*` 与有效 `TENANT_INVITATION` 模板 | 通道开启但配置缺失/发送失败 → 回滚邀请并返回 `auth.10030`；模板不可用返回 `auth.10037` |
| 生成成员邀请（控制平面） | `invitation.email` | `nebula.tenant.email.*` | 配置缺失返回 `auth.10031`，发送失败返回 `auth.10032`，模板不可用返回 `auth.10037`，回滚邀请 |
| 接受邀请、加入企业 | `auth_user.email` | 当前租户 `notify.email.*` 与有效 `TENANT_JOINED` 模板 | 尽力发送；失败只记日志，不阻断加入 |

- 不发送或记录全局密码明文/临时共享密码；旧成员密码重置服务返回客户端升级错误，不能作为全局找回方式；
- 收件人为空、邀请只填手机号、或对应通道为 `none` 时跳过发信，主业务继续；
- 不在 `sys_notify_record` / `sys_site_message` 中记录这些邮件，也不提供投递状态查询；
- 控制平面仍只支持账号 + 密码登录；邀请邮件不改变平台账号绑定规则。

---

## 6. 登录、会话与切换

### 6.1 租户登录

业务认证与会话目标详见[全局账号规范](./12-global-identity.md)：全局 username/password 或经验证 person OTP，依据可信入口目标和有效关联建立企业会话、受限个人会话或候选选择。企业 OAuth 仅认证目标企业成员。登录页不得要求/接受租户工作联系方式或 `auth_user` 密码作为认证凭据。

`POST /api/auth/login` 使用全局 person 密码认证；全局个人手机号和邮箱验证码发送及登录使用 `/api/auth/send-phone-code`、`/api/auth/send-email-code`、`/api/auth/phone-login` 与 `/api/auth/email-login`。这些顶层路由是全局 person OTP 契约，不是历史租户本地认证语义；旧密码登录别名已移除。客户端迁移及端到端结果仍须按版本验证。

租户会话的 `UserContextDto` 增加：

```text
sessionType=TENANT,
tenantId, tenantCode, tenantName,
personId,
platformAdmin（租户会话恒为 false；平台管理员身份只在 PLATFORM 会话中生效）
```

控制平面平台会话的 `UserContextDto`：

```text
sessionType=PLATFORM,
personId, username, nickname, email, phone,
platformAdmin=true,
无 id、无 tenantId、无角色/组织/菜单权限
```

平台会话与租户会话虽共用不透明令牌实现，授权范围仍彼此独立。请求处理、刷新和撤销必须保留原会话范围；不得将企业会话提升为平台会话。Control 仅使用平台管理员账号密码入口；同一账号虽可同时拥有租户会话，但两种会话不互相升级。旧 `PLATFORM_SESSION` handoff 路由不属于新契约，不据路由存在宣称交接完成。

### 6.2 平台账号登录与自助

控制平面目标是独立的平台管理员登录入口，**只支持账号 + 密码**：

- 请求 `POST /api/auth/platform-login`，请求体只含 `username` / `password`，不携带 `X-Tenant-Code`；
- 后端按 `auth_person.username` 认证，要求 `status=ACTIVE` 且 `platform_admin=1`；
- 账号不存在或密码错误返回统一凭据错误 `auth.10004`；平台账号被禁用返回 `auth.19012`；账号不是平台管理员返回 `auth.19014`，均不签发令牌；
- 登录失败计数使用独立命名空间 `platform-admin:{username}`，与数据平面的平台账号登录、租户登录互不影响；
- 不接受邮箱验证码或手机验证码登录控制平面；
- 邮箱、手机号只作为全局用户的信息字段展示和找回联系方式，不参与控制平面登录；
- 独立登录入口成功直接签发 `PLATFORM` 会话；不签发或兑换业务 handoff。`/api/auth/current-user` 返回 `sessionType=PLATFORM`；
- 控制平面令牌与数据平面租户令牌分开存储，互不覆盖。

平台会话刷新复用 `/api/auth/refresh`：会话自身带 `sessionType=PLATFORM`，刷新时重新校验 `auth_person` 仍为 ACTIVE 且仍是平台管理员，然后沿用原登录环境签发新令牌；不查询租户。

数据平面不提供独立的平台账号登录入口，也没有 person Cookie；同时是某企业成员的平台管理员使用同一全局账号走普通 `/api/auth/login` 取得该企业租户会话，且租户会话不携带 `platformAdmin=true`。平台账号自助接口使用租户令牌或全局 account-only 会话：

```text
GET    /api/auth/account/person
PUT    /api/auth/account/person/profile
PUT    /api/auth/account/person/password
GET    /api/auth/account/person/tenants
GET    /api/auth/account/person/links
DELETE /api/auth/account/person/links/{id}
POST   /api/auth/account/person/logout-all
```

- `personId` 从 `UserContextDto` 读取，未绑定平台账号时返回 `auth.19007`；
- 解除关联不允许移除当前所在企业；
- `logout-all` 扫描 `authSessionCache`，删除该 `personId` 的全部访问/刷新令牌，当前请求随后失效。

### 6.3 个人详情页

目标客户端体验须按实际交付核实，规范不推断完整页面已经实现。若提供 `/profile/info` 个人区域，应区分：

- 企业个人信息：当前企业内的资料、密码、OAuth 绑定、登录记录；
- 平台个人信息：平台资料、账号安全、已关联企业等仅限服务端当前受支持的接口；页面/绑定管理 UI 未交付或验证时不得声称完整可用。

平台级管理在独立控制平面 `control/` 中完成：

- 控制台概览：企业总数、正常/停用企业数、全局用户数；
- 企业管理：创建、编辑、启用/停用、删除、域名、成员邀请；
- 全局用户：平台账号列表、联系方式、状态、关联企业明细；
- 控制平面不消费租户菜单树，导航和路由固定。

数据平面不再提供平台管理入口；所有平台管理操作只在控制平面完成。

默认租户禁止暂停或删除，避免存储、调度和 API 目录同步等内部默认租户上下文失效；控制平面认证已不依赖它。

“进入企业”只做导航：

```text
https://acme.app.example.com/
```

不调用切换接口，不传令牌。

### 6.4 切换企业

- 租户页面“切换企业”菜单：
  - 已绑定平台账号：调 `GET /api/auth/account/person/tenants` 获取已关联租户元数据；
  - 未绑定或接口不可用：显示“输入企业代码”，直接导航；
- 点击目标企业：`window.location.assign('https://<target>.<base>/')`；
- 目标租户前端：
  - 本域 `tenant token` 有效 → 直接进入；
  - access 过期、refresh 有效 → 刷新；
  - 都无效 → 登录页；
- 不做跨租户 token 交换。

> 切换企业只读取租户元数据，不包含任何令牌；目标租户的登录态仍由目标子域自己的租户令牌决定。

### 6.5 登出

| 动作 | tenant session |
|---|---|
| 租户内退出 | 撤销当前租户会话 |
| 退出所有企业 | 按 `personId` 撤销该平台账号的全部租户会话 |
| 平台账号禁用 | 撤销该 person 全部租户会话 |
| 关联撤销 | 撤销该租户会话 |

“退出所有企业”先扫描 `authSessionCache` 按 `personId` 过滤，二期可加索引。

### 6.6 错误码

API 响应、日志与 i18n 查找均使用完整错误码，详见[异常处理规范](./07-exception.md)。

| 完整错误码 | 常量 | 含义 |
|---|---|---|
| `tenant.01030001` | `TENANT_CONTEXT_MISSING` | 租户上下文未设置 |
| `auth.19001` | `TENANT_REQUIRED` | 未指定租户 |
| `auth.19002` | `TENANT_NOT_FOUND` | 租户不存在 |
| `auth.19003` | `TENANT_DISABLED` | 租户暂停/过期 |
| `auth.19004` | `TENANT_LOGIN_METHOD_DISABLED` | 当前租户未启用该登录方式 |
| `auth.19005` | `TENANT_OAUTH2_PROVIDER_NOT_CONFIGURED` | 当前租户未配置该 OAuth provider，或配置非法（不支持的 Provider/渠道、URL/前端承接页非站内相对路径、启用但必填缺失） |
| `auth.19006` | `TENANT_MISMATCH` | 令牌租户与请求断言不一致 |
| `auth.19007` | `PERSON_BINDING_REQUIRED` | 需要完成平台账号绑定 |
| `auth.19008` | `BINDING_TICKET_INVALID` | 绑定票据失效 |
| `auth.19009` | `PERSON_USERNAME_TAKEN` | 平台用户名已存在 |
| `auth.19010` | `PERSON_USERNAME_INVALID` | 平台用户名格式非法 |
| `auth.19011` | `TENANT_USER_DISABLED` | 租户用户已禁用 |
| `auth.19012` | `PERSON_DISABLED` | 平台账号已禁用 |
| `auth.19013` | `TENANT_INVITATION_INVALID` | 邀请无效、过期、撤销或达到使用上限 |
| `auth.19014` | `PLATFORM_ADMIN_REQUIRED` | 仅平台管理员可操作（常量名保留，语义为平台管理员） |
| `auth.19016` | `TENANT_SUBDOMAIN_RESERVED` | 子域名保留/不可用 |
| `auth.19018` | `PERSON_ALREADY_BOUND` | 该平台账号已关联本租户的其他用户 |
| `auth.19022` | `DEFAULT_TENANT_PROTECTED` | 默认租户不能暂停或删除 |
| `auth.19023` | `PERSON_NOT_IN_TENANT` | 平台账号未加入当前租户 |

i18n 必须中英成对新增。

---

## 7. OAuth2 租户化

### 7.1 Provider 目录与租户配置

平台级目录 `auth_oauth2_provider`：

```text
id (github/wechat/oidc), name, protocol, supports_channels,
tenant_configurable, allowed_endpoints, icon_url, status
```

租户级配置 `auth_tenant_oauth2_provider`（结构与 `docs/sql/init/` 一致，本次需求无 DDL 变更）：

```sql
CREATE TABLE auth_tenant_oauth2_provider (
    id CHAR(32) NOT NULL,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    provider_id CHAR(32) NOT NULL,                     -- github / wechat（小写）
    channel VARCHAR(20) NOT NULL,                      -- WEB / MINI（大写）
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    client_id VARCHAR(200) NULL,
    client_secret_cipher TEXT NULL,                    -- Client Secret 密文，只写不读
    redirect_uri VARCHAR(500) NULL,                    -- Web 渠道 OAuth 回调地址
    frontend_callback_uri VARCHAR(500) NULL,           -- Web 登录完成后的前端承接页
    frontend_callback_allowlist TEXT NULL,             -- 历史列（保留不删），承接页已统一为站内相对路径，代码不再读写
    authorize_url VARCHAR(500) NULL,
    token_url VARCHAR(500) NULL,
    userinfo_url VARCHAR(500) NULL,
    scope VARCHAR(500) NULL,
    config_json TEXT NULL,                             -- 微信小程序手机号接口 URL（字段名沿用历史命名）
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_tenant_oauth2_provider (tenant_id, provider_id, channel)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='租户OAuth2提供商配置';
```

通用规则：

- `client_secret` 使用 `nebula-base-crypto` 加密，API 永不返回明文，响应只返回 `hasClientSecret`；
- 保存时校验 Provider/渠道组合、URL 格式、前端承接页（仅站内相对路径）；启用时校验凭据完整性（见 7.1.3）；
- `redirect_uri` 建议统一使用中心回调；
- 租户管理员只能配置平台允许的 provider；
- 平台管理员可以代配任意租户，审计但不记录 secret 值。

#### 7.1.1 合法 Provider/渠道组合

| Provider | 允许渠道 | 说明 |
|---|---|---|
| `github` | `WEB` | GitHub OAuth App，仅浏览器授权回调，不支持小程序/APP 渠道 |
| `wechat` | `WEB` | 微信开放平台「网站应用」，`connect/qrconnect` 扫码 |
| `wechat` | `MINI` | 微信小程序，`jscode2session` 直连式登录 |

- 请求接受 `web` / `mini`（不区分大小写）与大小写混写的 providerId；服务端归一化为小写 providerId + 大写渠道后再校验、存储、读取，保证 DAO 与 Provider Client 口径一致；
- 其他组合（如 `github + MINI`）与未知 Provider/渠道一律返回 `auth.19005`，message 明确指出不支持的组合与可用渠道，不新增错误码；
- 唯一键 `(tenant_id, provider_id, channel)` 语义不变，同一租户同一组合只有一行，新增与更新统一走 `POST /api/auth/tenant/oauth2-providers` 的 upsert；
- 存量库可能已有 `github + MINI` 或不完整的启用记录：保存校验只阻止新增/更新，**读取侧保持不可用语义，不自动删除、不迁移**，由运维确认后手工清理。

#### 7.1.2 配置所有权与读取语义

OAuth 认证配置按精确所有者、Provider、渠道及配置 ID 解析。平台配置 (`tenant_id='0'`) 只供明确的平台 OAuth 发起使用；企业 OAuth 必须解析当前企业自有配置，不可继承或回退平台、部署 YAML、默认租户或其它企业设置。找不到、停用或所有者/作用域不匹配都不可用，必须失败关闭。单租户模式也把默认企业视为实际企业，企业登录只读取该企业行。当前源码 `TenantOAuth2ProviderServiceImpl.list` 为管理视图合并平台与租户行，不表示认证解析可以继承。

#### 7.1.3 启用校验（必填矩阵）

禁用状态允许保存不完整草稿；启用后必须满足下表，前后端规则一致：

| 场景 | 必填字段 |
|---|---|
| 所有新增/编辑 | `providerId`、`channel` |
| 任意启用配置 | Client ID / AppID；Client Secret / AppSecret（编辑且库中已有密文时留空表示保留原值） |
| `github + WEB` 且启用 | OAuth 回调地址（`redirectUri`） |
| `wechat + WEB` 且启用 | OAuth 回调地址、`scope` |
| `wechat + MINI` 且启用 | `userinfoUrl`（jscode2session 地址）、`tokenUrl`（access_token 地址）、`configJson`（手机号接口地址） |

- 启用校验必须在查到已有记录之后执行，才能判断 Secret 是否已存在；
- 协议端点若有代码级标准默认值，只是 provider 协议常量，不是另一个 OAuth client 配置所有者；企业 client credential、启用状态及前端承接页不得通过平台/YAML/其它租户继承；
- 端点类字段必须是 `http/https` 绝对地址（去首尾空格后校验），非法值返回 `auth.19005` 可读消息；`configJson` 仅在 `wechat + MINI` 下作为手机号接口 URL 校验，其他组合不使用。

#### 7.1.4 前端承接页（仅站内相对路径）

- `frontendCallbackUri`：Web 登录成功后的前端承接页；**只接受站内相对路径**——以 `/` 开头且不能以 `//` 开头（`//host/path` 是协议相对绝对地址，同样跳出站内）；
- 绝对地址（`http/https`、`javascript:` 等任何带协议的写法）在任何入口都不再被接受，直接拒绝：这是唯一的开放重定向防线；
- 判定收敛在共享工具 `OAuth2FrontendCallbackUri`（纯计算，不读上下文、不访问数据库），保存期与运行时共用同一份规则与同一句消息措辞，避免「保存成功、登录 302 才失败」；
- 保存期：`frontendCallbackUri` 非空但不是合法相对路径时返回 `auth.19005` 可读消息，消息内只回显配置值本身；
- 运行时按 `github + WEB` / `wechat + WEB` 解析：必须先命中当前企业精确配置；企业未配置、停用、owner/config 不匹配或承接页缺失即失败关闭，不回退 YAML、平台、默认租户或其他企业；
- 企业承接页只接受站内相对路径；部署级示例绝对地址不得成为运行时隐式回退；
- 账号绑定流程返回的 `frontendRedirect` 优先，不被登录承接页覆盖；`/profile/bind-callback` 逻辑不变；
- 配置非法时返回可读配置错误，不执行未校验的跳转（防开放重定向），错误消息只包含配置值，不含任何 Secret。

#### 7.1.5 微信小程序的字段映射

`config_json` 字段名沿用历史命名，**不是任意 JSON 配置**，当前只承载微信小程序手机号接口 URL：

| 接口字段 | 微信小程序语义 | YAML 对应项 |
|---|---|---|
| `userinfoUrl` | 授权码换会话（`jscode2session`） | `mini.js-code2-session-url` |
| `tokenUrl` | 接口调用凭证（`access_token`） | `mini.access-token-url` |
| `configJson` | 手机号接口地址 | `mini.phone-number-url` |

### 7.2 管理权限

| 操作 | 平台管理员 | 租户管理员 |
|---|---|---|
| 维护 provider 目录 | ✅ | ❌ |
| 配置任意租户 OAuth | ✅（审计） | ❌ |
| 配置本租户 OAuth | ✅ | ✅（仅允许的 provider） |
| 查看 secret 明文 | ❌ | ❌ |
| 启用/停用租户 | ✅ | ❌ |
| 修改子域名 | ✅ | 申请，平台审核 |

“新增 provider 类型”是平台代码/插件能力；“新增某租户配置”才是租户管理员操作。

### 7.3 回调与 state

- 中心回调：

```text
https://<tenant>.<base>/api/auth/oauth2/{provider}/callback
```

- `state` 包含：`tenantId`、`providerConfigId`、`channel`、`nonce`、`redirectAfterLogin`；
- state 一次性、短 TTL、存哈希；
- 回调先解析 state，设置租户上下文，再用该租户的凭据兑换 code；
- 租户 A 的 state/code 不能在租户 B 兑换；
- 前端最终回到租户子域的回调页：登录 GET 回调的 302 承接页在运行时按 7.1.4 解析（只接受命中的企业配置；缺失、停用或非法值直接拒绝，不回退 YAML）；
- 微信小程序 `appId` 按租户配置；登录请求带 `appId`，服务端按 `appId` 反查唯一租户，多个命中拒绝并告警。

### 7.4 外部身份绑定

绑定命名空间、唯一键、撤销和会话约束见[全局账号规范](./12-global-identity.md)。不得仅用 `(provider_id, provider_user_id)`、裸 provider subject、同名账号或第三方联系方式自动匹配。平台绑定是全局范围，企业绑定还需精确租户及 `provider_config_id`；企业 OAuth 只建立/认证本企业成员，不代表全局登录，也不使用旧租户绑定挑战。OIDC 是目标契约，当前未证实完整接入或集成验收。

---

## 8. 管理员与权限边界

### 8.1 角色

| 角色 | 身份 | 权限 |
|---|---|---|
| 平台管理员 | `auth_person.platform_admin=1`；初始账号 `platformadmin`（不绑定租户） | 控制平面登录、租户生命周期、子域名、provider 目录、代配 OAuth |
| 租户管理员 | 租户内 `ADMIN` 角色 | 成员、角色、组织、租户 OAuth、租户登录策略 |
| 普通成员 | 租户内角色 | 按权限码 |

### 8.2 平台管理员排障

- 平台管理员没有跨租户会话、只读令牌或代登录接口；
- 需要进入租户排障时，由租户提供该租户内的账号和密码，平台人员按普通租户用户登录；
- 平台管理员不能获取用户密码、OAuth secret、会话令牌。

### 8.3 租户管理员

- 只能操作当前租户；
- 不能创建/停用租户；
- 不能修改平台账号密码；
- 不能查看平台账号的其他租户；
- 可以邀请/移除成员、分配角色/组织、配置 OAuth、调整登录策略；
- 可以撤销本租户的 person 关联。

---

## 9. 数据模型

### 9.1 新增表

| 表 | 分类 | 说明 |
|---|---|---|
| `auth_tenant` | G | 租户元数据 |
| `auth_tenant_domain` | G | 租户子域名 |
| `auth_person` | G | 平台账号 |
| `auth_person_user` | G | 平台账号-租户账号关联（显式按 tenant_id 查询） |
| `auth_oauth2_provider` | G | 平台 provider 目录 |
| `auth_tenant_oauth2_provider` | T | 租户 OAuth 配置 |
| `auth_tenant_invitation` | T | 租户邀请 |

### 9.2 改造表

所有租户表的 `tenant_id` 统一为 `CHAR(32) NOT NULL CHECK (tenant_id <> '')`，**不设数据库 DEFAULT**。写入值只有两个来源：显式租户上下文，或单租户模式下的 `nebula.tenant.default-tenant-id`。实体插入由 `TenantIdResolver` 统一解析并显式写入，禁止依赖数据库默认值或空串。所有初始化/升级 SQL 的 `INSERT` 必须显式包含 `tenant_id`，并把它放在 `id` 之后。

| 表 | 改动 | 新唯一键 |
|---|---|---|
| `auth_tenant` | `+ short_name`、`+ contact_phone`、`+ website`、`+ address`、`+ industry`、`+ description`、`+ locale`、`+ timezone`、`+ branding_json` | 现有唯一键不变 |
| `auth_user` | `+ tenant_id`、`+ employee_no` | `(tenant_id, username)`、`(tenant_id, phone)`、`(tenant_id, email)`、`(tenant_id, employee_no)` |
| `auth_role` | `+ tenant_id` | `(tenant_id, code)` |
| `auth_org` | `+ tenant_id` | `(tenant_id, code)` |
| `auth_user_role` | `+ tenant_id` | `(tenant_id, user_id, role_id)` |
| `auth_user_org` | `+ tenant_id` | `(tenant_id, user_id, org_id)` |
| `auth_menu` | `+ tenant_id` | `(tenant_id, code)` |
| `auth_button` | `+ tenant_id` | `(tenant_id, code)` |
| `auth_api` | `+ tenant_id` | `(tenant_id, code)` |
| `auth_permission` | `+ tenant_id` | `(tenant_id, subject_type, subject_id, resource_type, resource_id)` |
| `auth_data_scope` | `+ tenant_id` | `(tenant_id, subject_type, subject_id, resource_type)` |
| `auth_oauth2_account` | `+ tenant_id`、`+ provider_config_id` | `(tenant_id, provider_config_id, provider_user_id)` |
| `auth_login_record` | `+ tenant_id`、`+ person_id` | `idx(tenant_id, login_time)` |
| `frontend_user_preference` | `+ tenant_id` | `(tenant_id, user_id)` |
| `sys_dict_type` / `sys_dict_item` | `+ tenant_id` | 以 `tenant_id` 开头 |
| `sys_param` | `+ tenant_id` | `(tenant_id, param_key)` |
| `sys_notify_*` | `+ tenant_id` | 现有唯一键前置 `tenant_id` |
| `sys_site_message` / `sys_announcement*` | `+ tenant_id` | 以 `tenant_id` 开头 |
| `scheduler_job` / `scheduler_job_run` | `+ tenant_id` | `(tenant_id, job_code)` 等 |
| `audit_record` | `+ tenant_id`、`+ person_id` | `idx(tenant_id, create_time)` |
| `storage_upload_task` / `part` / `file` / `variant` / `content` | `+ tenant_id` | 以 `tenant_id` 开头 |
| `event_outbox` / `event_consume_record` | `+ tenant_id` | 幂等键前置 `tenant_id` |

### 9.3 表分类

- **G（全局）**：`auth_tenant`、`auth_tenant_domain`、`auth_person`、`auth_person_user`、`auth_oauth2_provider`、`frontend_app_release`。
- **T（租户）**：`auth_user`、`auth_role`、`auth_org`、`auth_user_role`、`auth_user_org`、`auth_menu`、`auth_button`、`auth_api`、`auth_permission`、`auth_data_scope`、`auth_oauth2_account`、`auth_login_record`、`auth_tenant_oauth2_provider`、`auth_tenant_invitation`、`sys_dict_type`、`sys_dict_item`、`sys_param`、`sys_notify_*`、`sys_site_message`、`sys_announcement*`、`sys_i18n_message`、`scheduler_*`、`audit_record`、`storage_*`（含 `storage_content`）、`event_outbox`、`event_consume_record`、`frontend_user_preference`。
- **只有 G / T 两类，没有继承类。** 租户表查不到就是没有；平台配置通过 `tenant_id='0'` 单独访问，不作为登录租户。
- **平台行（`tenant_id='0'`）**：配置类表（`sys_dict_*`、`sys_param`、`scheduler_job`、`scheduler_job_param`、`sys_notify_*`、`auth_tenant_oauth2_provider`、`auth_menu`/`auth_button`/`auth_api`/`auth_role`/`auth_permission` 的目录行）允许 `tenant_id='0'` 作为平台默认行。平台行不是租户：不能登录、不能分配域名、不能出现在令牌/会话/`X-Tenant-Id`/域名解析结果中，也不能作为 `default-tenant-id`。业务代码只能通过 `PlatformConfigStore` 读写平台行，禁止使用 `TenantContext.ignore()`。
- **`sys_param` 专用规则**：解析顺序为租户行 → 平台行（`tenant_id='0'`）→ 代码默认值（`SystemParamDefinitions`）。平台行由启动初始化器播种，开户不再复制参数行；租户显式写入才产生覆盖行。验证码通道 `auth.code.*`、邮件通知 `notify.email.*`、存储后端 `storage.backend.*` 都是租户级配置，每个租户各有一份，不存在跨租户兜底。认证/租户事务邮件复用同一组 `notify.email.*`，由 `auth.code.email.provider` 控制开关；邮件中的企业入口由部署级 `nebula.tenant.entry-url-template` 生成。默认租户只是一个普通租户，不代表控制平面；数据平面事务邮件只用当前租户自己的配置，控制平面邀请等平台级邮件使用部署级 `nebula.tenant.email.*`，不读取默认租户参数。
- **Q（Quartz 物理表）**：`QRTZ_*`，不加 `tenant_id`，租户进 JobKey/TriggerKey。

> `auth_person_user` 是 G，但含 `tenant_id`。禁止让租户拦截器自动填充/过滤它；租户侧查询显式 `tenant_id = ?`，平台侧用 `ignore` 或显式条件。
>
> `auth_menu` / `auth_button` / `auth_api` 是 T：菜单排序、显隐、删除、按钮和接口权限码都属于租户自己的资源。一个租户删除或调整菜单不能影响其他租户；各自拥有独立的 `auth_permission` 授权行。
>
> `sys_i18n_message` 也按 T 处理：每个租户只读自己那几行覆写（唯一键以 `tenant_id` 开头），查不到就用代码基线（后端 `i18n/{module}/messages_*.properties`、前端 `web/src/i18n/locales/*`），不跨租户回退。因此该表不需要 `TenantDataProvisioner`——新租户 0 行即为正确初始状态。前端的 `scope=FRONTEND` 覆写随 `GET /api/frontend/init` 的 `i18n` 节点下发（按 `X-Tenant-Code` / 域名解析租户，无独立覆写接口），`scope=BACKEND` 的行只走服务端解析链，绝不出现在该匿名响应里。

### 9.4 数据迁移（0.4.0 SaaS 重构）

- `docs/sql/init/**` 始终是全量最终态；`docs/sql/unreleased/**` 提供一次性、破坏式增量脚本：
  `14-saas-platform-config.sql`（DDL）、`15-saas-platform-data-migration.sql`（数据迁移）、`99-verify-saas-platform.sql`（校验）；
- **不做双读/双写/灰度双路径**：旧模板租户与旧 Provisioner 不属于当前运行路径，不存在运行时开关切回旧逻辑；
- 历史目录类数据已经转为 `tenant_id='0'` 平台行；当前运行模型不保留历史模板租户的组织、账号、关联与租户行；
- 与平台行完全等值的租户复制行必须删除，否则平台升级无法下发；
- 参数密文 AAD 改为 `tenantId:paramKey`，由 `param.encrypt.scope-migrate` 作业一次性重加密，不保留旧 AAD 读取分支。

### 9.5 初始化数据

- 新租户模板来自代码内置模板（`nebula-auth-core/src/main/resources/tenant-template/default.json`）+ `auth_tenant_template` 的 `default@1`；菜单/按钮/API/角色目录来自 `tenant_id='0'` 平台行。任何租户都不充当模板源；
- 默认租户：`id=0194f3c8b6b77c0d91a7d9af9c7d0100`、`code=default`，是普通租户，拥有自己的用户、角色、组织、菜单、参数和绑定关系。其内置 `admin` 成员关联的全局 person 为 `platform_admin=0`，只可通过数据平面登录默认租户；初始平台管理员 `platformadmin` 不绑定该租户，也不属于其用户列表；默认租户只保留内置 `ADMIN` 角色，不包含「租户配置」菜单；控制平面邮件使用部署级 `nebula.tenant.email.*`，不读取该租户的短信/邮箱参数；多租户下它仅可作为 `/api/frontend/init` 与 `/api/frontend/brand-assets/{slot}` 在无有效租户域名时的公开品牌兜底，不能作为普通 API 或其他匿名请求的缺上下文回退，也不代表控制平面；
- 新建租户：由 `TenantProvisioningService` 按步骤表开通，步骤独立事务、幂等、可重试。身份与授权物化到租户；平台配置按平台行引用。管理员凭证不得使用文档硬编码默认密码，必须由受控邀请/首管认领一次性提供，并遵守全局账号规范；当前 checkout 是否已完成该流程需单独核实；
- `TenantDataProvisioner` 与 `TenantResourceProvisioner` **已删除**，不存在"从某个租户复制"的路径；`provision_status != ACTIVE` 的租户禁止登录。
- 内置管理员 person 两个：`admin`（`platform_admin=0`）通过一条固定 ID 的 `auth_person_user` 关联绑定默认租户的 `auth_user`（`ACTIVE`、来源 `ADMIN`、已写 `verified_at`），是默认租户管理员；`platformadmin`（`platform_admin=1`）没有任何 `auth_user` / `auth_person_user` 关联，只用于控制平面。两者均在初始化 SQL 中内置初始密码 `12345678`（BCrypt 哈希）且已激活；不存在首次登录绑定页。`platformadmin` 在单租户模式下没有租户数据可见性，租户用户列表也不包含它。部署后应尽快修改默认密码。新建租户成员必须通过显式邀请/初始化流程获得全局 person 关联，不能隐式认领或沿用默认种子凭证。
- provider 目录：GitHub、微信 web/mini；
- 新增菜单/按钮/API：租户 OAuth 配置、成员邀请；企业资料相关按钮 `TENANT_PROFILE_QUERY` / `TENANT_PROFILE_UPDATE` 与存储配置按钮 `STORAGE_SETTINGS_UPDATE`、接口码 `STORAGE_SETTINGS_QUERY` 都挂在既有「高级配置」（`GENERAL_CONFIG`）菜单下——企业资料、登录方式、存储参数同属运行期可调的管理面配置，不各自占一个菜单。**「国际化文案」同理挂在「高级配置」下**（`/system/config/i18n`，component `I18nMessageManagementPage`，按钮码 `FRONTEND_I18N_MESSAGE_EDIT`、接口码 `FRONTEND_I18N_MESSAGE_QUERY`）。`ADMIN` 默认获得上述全部权限，自定义角色可由租户管理员授予；数据平面不再种下「租户配置」菜单组，控制平面 `control/` 不依赖租户菜单。

---

## 10. 运行时隔离

### 10.1 `TenantContext`

放在 `nebula-base-common`：

```java
public final class TenantContext {
    public static void set(String tenantId);
    public static String get();
    public static String requireTenantId();
    public static boolean isIgnored();
    public static <T> T runAs(String tenantId, Supplier<T> action);
    public static void runAs(String tenantId, Runnable action);
    public static <T> T runAsPlatform(Supplier<T> action);
    public static <T> T ignore(Supplier<T> action);
    public static void clear();
}
```

- 普通 `ThreadLocal`，显式 `try/finally` 恢复；
- `runAs` 保存旧值并恢复；
- `ignore` 用深度计数；
- 多租户模式下，普通 API 请求在进入业务层前必须解析出有效的 ACTIVE 租户上下文；缺失、未知、不可用或显式租户选择非法时直接返回租户错误，不得回退默认租户。只有第 3.3 节列出的公开品牌 GET 路径允许使用配置的默认租户兜底；
- 异步、事件、调度、Feign 必须显式传播，禁止依赖线程继承。

### 10.2 MyBatis

- `TenantLineInnerInterceptor` 必须在 `PaginationInnerInterceptor` 之前，且**单租户也注册**：非当前租户数据与默认租户数据同处租户表，只有追加 `tenant_id = ?` 才能把其他租户数据挡在运行时之外；
- 拦截器的租户 ID 统一由 `TenantIdResolver` 解析：单租户缺上下文回落到 `default-tenant-id`；多租户普通 API 缺上下文仍然失败，不能回落默认租户；第 3.3 节公开品牌 GET 路径的默认租户兜底只在请求过滤器解析阶段生效；
- `TenantTableRegistry` 启动校验所有表已分类：多租户下 `strict=true` 未分类直接启动失败，单租户只汇总提示一次并按全局表放行；
- `TenantBaseEntity` / `TenantTreeEntity`；
- 租户表实体继承 `TenantBaseEntity` 或实现 `TenantScoped`，由 `TenantIdResolver` 显式填充 `tenant_id`；无实体表登记 `nebula.tenant.tenant-tables`；
- 手写 SQL、注解 SQL、原生 JDBC 显式加 `tenant_id`；
- 无租户上下文访问租户表抛 `tenant.01030001`（`TENANT_CONTEXT_MISSING`）。

### 10.3 缓存

- 全局缓存：`authSessionCache`、`bindingTicketCache`、`oauth2LoginStateCache`、`oauth2BindStateCache`、登录失败/验证码/找回密码缓存、`tenantByDomainCache`。
- 租户缓存：参数、字典、通知模板、`authMenuEnabledListCache`、`authUserPermTsCache`、`onlineUserPageCache`、`wechatAccessTokenCache`。
- 未显式登记为全局的缓存默认租户前缀。
- `RedisDynamicTtlCache` 与 Spring `RedisCacheManager` 两条路径规则一致。

### 10.4 异步 / 事件 / 调度 / 存储 / 审计

- `NebulaContextTaskExecutor` 传播 `TenantContext`；
- 事件 envelope 带 `tenantId`，outbox relay 用 `ignore` 扫描，逐条 `runAs`；
- 消费幂等键带 `tenant_id`；
- Quartz `JobKey/TriggerKey = 0:jobCode`（任务定义属于平台层 `tenant_id='0'`）；`JobDataMap` 带 `tenantId`（fanout 时按租户逐个设置）。任务触发后按 ACTIVE 租户分页 fanout，每租户一次执行、独立事务与独立 `requestId`，单租户失败不影响其他租户；
- 触发器是平台层共享的 `0:jobCode`，不按租户暂停或恢复；租户状态离开 `ACTIVE` 时，执行期把该租户的本次运行记为 `SKIPPED`；
- 存储 key 前缀 `t/{tenantId}/`，内容复用只在租户内；
- `storage_content` 带 `tenant_id`；
- 审计记录 `tenant_id`、`person_id`、`targetTenantId`；
- MDC 增加 `tenantId`、`personId`，禁止打印令牌/密码/secret。

### 10.5 Feign / 网关

- 内部传播 `X-Tenant-Id`、`X-Tenant-Code`；
- 网关始终剥离外部 `X-Tenant-Id`，仅对 `/api/frontend/init`、`/api/auth/tenant-login-entry` 的精确 GET 请求保留外部 `X-Tenant-Code`；
- 已认证请求只从令牌取租户；
- 匿名发现请求只允许上述受控 `X-Tenant-Code` 用于选择租户和登录方式，普通匿名请求不得携带该头；
- 浏览器不发送 `X-Tenant-Id`。

---

## 11. API 表面

### 11.1 认证接口（当前代码契约；接线不等于完成）

```text
GET  /api/frontend/init                   Host 或 X-Tenant-Code，聚合返回品牌 + 登录配置
GET  /api/frontend/brand-assets/{slot}    固定品牌资源槽位的匿名图片响应
GET  /api/auth/tenant-login-entry          X-Tenant-Code；按企业代码返回企业专属登录页绝对地址
POST /api/auth/login                      业务密码入口（全局用户名 + 密码）
POST /api/auth/tenant-selection/continue   租户选择继续，body: selectionTicket + tenantId（多租户模式）
POST /api/auth/send-phone-code             全局 person 手机 OTP 发送，body: phone + purpose
POST /api/auth/send-email-code             全局 person 邮箱 OTP 发送，body: email + purpose
POST /api/auth/phone-login                 全局 person 手机 OTP 登录
POST /api/auth/email-login                 全局 person 邮箱 OTP 登录
POST /api/auth/platform-login             控制平面独立平台账号密码登录
POST /api/auth/login/binding/complete     旧绑定兼容路由；不属于新目标契约
POST /api/auth/register                   匿名普通自助注册；受企业普通注册策略约束
POST /api/auth/invitations/{code}/send-code  匿名发送邀请注册联系方式 OTP
POST /api/auth/invitations/{code}/register   匿名新用户邀请注册（不提交全局用户名或密码）
POST /api/auth/invitations/accept-for-person  既有账号以本人 ACCOUNT_ONLY 全局会话接受邀请
POST /api/auth/forgot-password/send-code  全局 person 找回验证码
POST /api/auth/forgot-password/verify-code 全局 person 验证并换取短时改密票据
POST /api/auth/forgot-password/change     全局 person 改密；返回 RESET_COMPLETE，不签发登录会话（代码级）
POST /api/auth/refresh                    续期当前租户
GET  /api/auth/current-user               当前租户用户 + 权限
POST /api/auth/logout                     退出当前租户
GET  /api/auth/oauth2/{provider}/...      租户 OAuth
```

`/api/auth/tenant-login-entry` 接受受控 `X-Tenant-Code`，并为兼容已有调用接受 `?tenantCode=`；两者都存在时必须大小写不敏感地相同，否则返回 `auth.19006`。该接口不接受客户端传入跳转 URL；专属登录地址由服务端已配置的企业主域名或入口模板生成。统一登录页验证企业码后必须停留在统一登录页：有专属地址时只显示用户主动点击的“前往企业登录页”按钮，无专属地址时直接展示该企业的统一登录配置，禁止自动跳转。上述服务路径须按版本验证请求、响应与客户端行为，不能以接线证明端到端验收。旧 `/api/auth/platform-login/handoff/exchange` 已退役，不是可用路由。selection ticket 只能用于目标候选选择，不能用于 handoff 或跨 Host 换令牌。

### 11.1.1 全局认证接口请求字段

以下列出主要字段；`tenantCode?` 表示可选的显式目标，不能覆盖可信 Host 或单租户默认企业：

```text
POST /api/auth/login                          {username, password, tenantCode?}；username 为全局用户名
POST /api/auth/tenant-selection/continue       {selectionTicket, tenantId}
POST /api/auth/send-phone-code                 {phone, purpose, tenantCode?}
POST /api/auth/send-email-code                 {email, purpose, tenantCode?}
POST /api/auth/phone-login                     {phone, code, tenantCode?}
POST /api/auth/email-login                     {email, code, tenantCode?}
POST /api/auth/register                        {platformUsername, platformDisplayName, platformPassword, tenantCode?, personalPhone?, personalPhoneCode?, personalEmail?, personalEmailCode?, ...}
POST /api/auth/invitations/{code}/send-code     {channel, contact}；channel 为 EMAIL 或 PHONE
POST /api/auth/invitations/{code}/register      {email?, emailCode?, phone?, phoneCode?, displayName?}
POST /api/auth/invitations/accept-for-person    {token}；token 为邀请码
```

普通自助注册填写个人联系方式时，使用顶层 `send-phone-code` / `send-email-code` 的 `REGISTER_CONTACT` 用途，不验证租户工作联系方式。独立全局 person 注册路由已延期。`POST /api/auth/platform-login` 是独立控制平面用户名 + 密码入口，不与数据平面统一登录混为一谈。

在允许自助注册的目标企业中，`/api/auth/register` 使用 `platformUsername/platformDisplayName/platformPassword` 创建全局 person 与该企业的成员及关联。旧 `username/password` 字段不是必填凭证，服务忽略这些字段，不写入成员密码。`personal*` 字段是可选且须 OTP 验证的个人联系方式，不是租户工作联系方式。多租户与单租户的客户端请求、目标企业解析和注册结果须分别验收。

邀请注册使用独立的 `{code}/send-code` 与 `{code}/register`，路径参数 `{code}` 为 8 位邀请码。OTP 绑定邀请码、通道和规范化后的个人联系方式，不是顶层 `REGISTER_CONTACT` OTP；每项提交的联系方式须带对应 OTP，必验项按第 5.6 节判定。两个入口从邀请码确定企业，不接受企业码覆盖；可信企业 Host 或单租户默认企业不得与邀请码绑定的企业冲突。普通自助注册开关不控制邀请注册；无效邀请不能降级到普通注册。

`accept-for-person` 不在匿名注册白名单，要求本人全局认证的 `ACCOUNT_ONLY` 会话；企业 OAuth、业务或平台管理员会话不能代替。旧匿名 `/api/auth/invitations/accept` 不属于目标注册契约。新匿名白名单仅放行带一段邀请码路径参数的 `POST .../{code}/send-code` 和 `POST .../{code}/register`，不放行整个邀请路径前缀。

公开品牌接口只覆盖两个精确的 GET 路径：`/api/frontend/init` 与
`/api/frontend/brand-assets/{slot}`，并按第 3.3 节解析租户；企业码请求头只允许出现在
`/api/frontend/init`，不随品牌资源请求接收或传播。资源接口的 `{slot}` 只能是固定槽位
`logo`、`favicon`、`login-background`，客户端使用稳定的槽位 URL，并用 `v` 参数标识当前资源版本，例如：

```text
/api/frontend/brand-assets/logo?v=8ff77d3176c501455b963958abd05ebe1fd676e82977bf886ed9546a0bd9db9b
/api/frontend/brand-assets/favicon?v=opaque-version
/api/frontend/brand-assets/login-background?v=opaque-version
```

`v` 与响应的强 ETag 使用同一个服务端生成的 opaque 版本令牌（例如 64 位小写十六进制摘要）；内部 `fileId` 只能作为服务端计算输入，禁止出现在公开 URL、ETag、DTO 或 HTTP header 中。

- `/api/frontend/init` 只返回公开身份与品牌数据；不得夹带联系人、内部配置、权限或其他私有租户资料，唯一例外是租户显式配置的登录页页脚字段（`footerCopyright`、`footerIcp`、`footerContactEmail`、`footerContactPhone`、`footerWebsite`），未配置时保持 `null`；
- 槽位名非法、资源不存在或资源不可用时，资源接口必须返回真实 HTTP `404`，不能返回成功的 `ApiResult` 包装、默认图片、其他槽位内容或通用存储 URL；存在的图片以 `inline` 返回，并可使用 `ETag`、`Last-Modified` 与 `Cache-Control: public`；
- `GET /api/storage/download?fileId=...` 是通用文件下载接口，仍要求登录态并受 `STORAGE_FILE_QUERY` 权限与当前租户文件归属校验保护；固定品牌资源的匿名访问不得扩大为任意存储文件公开下载。

### 11.2 平台账号自助接口

```text
GET    /api/auth/account/person
PUT    /api/auth/account/person/profile
PUT    /api/auth/account/person/password
GET    /api/auth/account/person/tenants
GET    /api/auth/account/person/links
DELETE /api/auth/account/person/links/{id}
POST   /api/auth/account/person/logout-all
```

### 11.3 租户管理员接口

```text
GET  /api/auth/tenant/profile                 当前企业资料、登录页品牌与域名（域名只读）
PUT  /api/auth/tenant/profile                 企业名称/简称/Logo/联系方式/官网/地址/行业/简介/语言/时区/品牌
GET  /api/auth/tenant/oauth2-providers
POST /api/auth/tenant/oauth2-providers
PUT  /api/auth/tenant/oauth2-providers/{id}
DELETE /api/auth/tenant/oauth2-providers/{id}
GET  /api/auth/tenant/members
GET  /api/auth/tenant/invitations
POST /api/auth/tenant/invitations              邀请本企业成员，仅创建时返回邀请码与邀请链接
DELETE /api/auth/tenant/members/{userId}
GET  /api/auth/tenant/person-links
DELETE /api/auth/tenant/person-links/{id}
```

- `GET/PUT /api/auth/tenant/profile` 只读写当前令牌所属租户，不接受客户端传入 `tenantId`；平台会话调用直接返回未授权；
- 读接口要求 `BUTTON:TENANT_PROFILE_QUERY:Allow`，写接口要求 `BUTTON:TENANT_PROFILE_UPDATE:Allow`；`ADMIN` 角色始终放行，其他角色需显式授权；
- 可编辑字段：`name`、`shortName`、`logo`、`contactEmail`、`contactPhone`、`website`、`address`、`industry`、`description`、`locale`、`timezone`、`branding`；`branding` 持久化到 `auth_tenant.branding_json`，包含 `loginTitle`、`loginSubtitle`、`themeColor`、`favicon`、`loginBackground` 与登录页页脚 `footerCopyright`、`footerIcp`、`footerContactEmail`、`footerContactPhone`、`footerWebsite`；登录页 Logo 直接复用企业 Logo（`auth_tenant.logo`），不单独配置；页脚字段是唯一会随公开品牌接口下发的租户联系信息，`website` 与 `footerWebsite` 必须为 `http(s)` 绝对地址；
- `code`、`status`、`domains` 由平台维护，接口只读返回；保存后清理 `TENANT_BY_DOMAIN` 下 `code:` 与 `host:` 两类缓存。

### 11.4 控制平面接口（平台管理员）

```text
POST   /api/auth/platform-login               仅账号 + 密码；认证 auth_person，无租户头
GET    /api/auth/current-user                 校验 sessionType=PLATFORM 且 platformAdmin=true
GET    /api/auth/tenants
POST   /api/auth/tenants
PUT    /api/auth/tenants/{id}
PUT    /api/auth/tenants/{id}/status
DELETE /api/auth/tenants/{id}
GET    /api/auth/tenants/{id}/domains
POST   /api/auth/tenants/{id}/domains
GET    /api/auth/tenants/{id}/invitations
POST   /api/auth/tenants/{id}/invitations
GET    /api/auth/persons                     全局用户列表
GET    /api/auth/oauth2-providers            平台 provider 目录
POST   /api/auth/oauth2-providers
PUT    /api/auth/oauth2-providers/{id}
```

- 控制平面只支持账号 + 密码登录，不接受邮箱验证码、手机验证码或数据平面的 OAuth 登录方式；
- 邮箱、手机号只作为全局用户信息字段展示，不作为控制平面登录凭据；
- 以上接口统一要求 `PLATFORM` 会话且 `platformAdmin=true`；平台会话不绑定租户，`PlatformAdminGuard` 不再比较默认租户。默认租户仍不能暂停或删除（存储、调度等内部启动逻辑仍以它作为默认租户上下文）。

**禁止：**

- 公开租户列表/租户选项接口；
- 用 `X-Tenant-Id` 选择租户的已认证接口；
- 跨租户换令牌接口；
- 平台管理员代登录/模拟登录接口；
- 控制平面使用邮箱/手机号验证码登录。

---

## 12. Web / Control / Mobile / SDK

### 12.1 数据平面 `web/`

- 同一套 SPA 部署在所有租户子域，不承担控制平面职责；
- 租户 token 存本子域 `localStorage`，key 带租户编码；
- 全局用户名密码登录仅使用 `/api/auth/login`；经验证的全局个人邮箱/手机号 OTP 使用 `/api/auth/send-phone-code`、`/api/auth/send-email-code`、`/api/auth/phone-login`、`/api/auth/email-login`。这些顶层路由不代表租户本地账号认证。旧 `/api/auth/unified-login` 和 `/api/auth/person-login` 已移除，不能作为兼容或降级入口；
- 租户登录页不得把旧绑定挑战或 tenant-local 密码作为新契约；全局登录、`ACCOUNT_ONLY`、`SESSION` 与租户选择 UI 是否完成必须按真实客户端版本验收；路由存在不证明页面/调用链完成；
- 个人详情页 `/profile/info` 的企业资料、平台账号资料和「我的企业」显隐规则见第 2.4 节；
- 「系统管理 → 高级配置」(`/system/config/general`) 是租户管理员自助维护运行期配置的唯一入口，页签依次为「企业信息 / 认证 / 审计、通知、前端等参数页签 / 存储」；「高级配置」菜单下另有「国际化文案」(`/system/config/i18n`，component `I18nMessageManagementPage`) 一个独立子页面；
  - 「企业信息」把企业资料、登录页品牌与企业标识合到一块，企业代码、域名、状态只读；保存走 `PUT /api/auth/tenant/profile`，成功后写回品牌 store，布局与登录页品牌即时生效；
  - 「认证」同屏放企业第三方登录（`/api/auth/tenant/oauth2-providers`）与登录/注册策略参数；
  - 「前端」放平台语言参数 `frontend.default-locale` / `frontend.locale-options`（参数中心同源，企业设置里的语言下拉读同一份）；
  - 「存储」放正式内容后端的在线配置与上传策略（`/api/storage/settings`）；
  - 「国际化文案」是 `sys_i18n_message` 的管理入口：双 tab（`FRONTEND` 界面文案 / `BACKEND` 错误消息），按 `scope/locale/module/keyword` 筛选，编辑即新增或覆盖本租户文案，删除即恢复基线；读写走 `GET/PUT/DELETE /api/i18n/messages` 与 `GET /api/i18n/baseline-keys`，保存/删除后本租户覆写缓存整体失效。`common.*` 这类全局 key 覆写会提示「影响全站所有使用处」；
  - 各页签按权限显隐：无 `TENANT_PROFILE_QUERY` 不显示「企业信息」，无 `STORAGE_SETTINGS_QUERY` 不显示「存储」；「国际化文案」的列表接口走接口权限 `FRONTEND_I18N_MESSAGE_QUERY`，保存/删除走按钮权限 `FRONTEND_I18N_MESSAGE_EDIT`；
- 登录页与布局从 `/api/frontend/init` 的 `tenant` 节点读取名称、Logo、登录页标题/欢迎语/背景、主题色、favicon 与登录页页脚（版权、备案号、联系邮箱、联系电话、官网）；未配置时回落到企业名称与默认品牌，页脚只显示版权；图片资源统一使用 `/api/frontend/brand-assets/{slot}?v={version}` 的固定槽位 URL，不把通用 `/api/storage/download` URL 写入公开品牌响应；
- `/api/frontend/init` 与固定品牌资源路径在裸基域或未知租户子域上按第 3.3 节使用各自的既有 ACTIVE 默认租户兜底；`X-Tenant-Code` 仅对 `/api/frontend/init` 受理，显式无效值不触发兜底并返回租户错误；品牌资源不接收企业码头，非法槽位、缺失或无效资源返回真实 HTTP `404`；
- 切换企业菜单只展示已关联租户，点击导航；
- 切换后清空权限/字典/参数/菜单缓存，重建 SSE；
- 页面位置：
  - `web/src/pages/profile/info/**`：企业资料与平台账号设置；
  - `web/src/pages/system/config/general/**`：高级配置页（企业信息、认证、存储与参数页签）；
  - `web/src/pages/system/config/general/tenant-settings/**`：企业资料/品牌/企业标识与租户 OAuth 配置；
  - `web/src/pages/tenant-config/tenant-management/**`：默认租户的租户管理（过渡入口）；
  - `web/src/pages/tenant-config/person-management/**`：默认租户的平台用户管理（过渡入口）；
  - `web/src/pages/login/binding.tsx`：平台账号绑定；
- i18n 中英成对新增。

### 12.2 控制平面 `control/`

独立的 Vite + React + TypeScript + Ant Design 工程，部署在独立域名或独立端口：

- 独立登录页，**只提供账号 + 密码**，不展示邮箱/手机号登录、验证码登录或 OAuth 登录；
- 登录使用 `/api/auth/platform-login`，只认证 `auth_person` 平台管理员，不携带租户头；数据平面全局用户名密码登录使用 `/api/auth/login`，多租户候选通过 selection-ticket 流程继续；
- 登录成功后调用 `/api/auth/current-user`，`sessionType !== 'PLATFORM'` 或 `platformAdmin !== true` 时立即清空令牌并提示无权登录；
- 本地令牌键为 `nebula-control.access-token` / `nebula-control.refresh-token`，与 `nebula-web.*` 完全隔离；
- 固定导航：概览、企业管理、全局用户；
- 企业管理：列表、创建、编辑、启用/停用、删除、域名、成员邀请；
- 企业编辑可维护企业简称、Logo、对外联系方式、官网、地址、行业、简介、默认语言/时区；控制平面编辑不写租户审计、不通知租户，仅作为排障/交付手段；登录页品牌由租户在数据平面自定义，控制平面只读展示；
- 全局用户：平台账号列表、状态、关联企业明细；
- 页面位置：
  - `control/src/pages/login/index.tsx`：平台管理员登录；
  - `control/src/pages/dashboard/index.tsx`：控制台概览；
  - `control/src/pages/tenants/**`：企业管理、域名、邀请；
  - `control/src/pages/persons/**`：全局用户查询；
- 控制平面不消费租户菜单树，不加载租户业务权限，不提供租户切换。

### 12.3 Mobile

- 没有子域名，租户来源：构建配置、上次选择、企业码输入、二维码/深链；
- Mobile 密码登录调用 `/api/auth/login`，全局个人手机/邮箱验证码发送与登录调用顶层 `/api/auth/send-phone-code`、`/api/auth/send-email-code`、`/api/auth/phone-login`、`/api/auth/email-login`。企业选择使用 `/api/auth/tenant-selection/continue` 兑换票据；`ACCOUNT_ONLY` 仅在内存保留受限凭据以接受邀请，不写入企业会话存储。注册提交全局账号字段。以上是源码状态，不是设备验收结果；控制面独立登录不属于 Mobile 业务入口；
- 「我的」页在多租户模式下提供「租户信息 / 平台信息」两个页签；平台信息包含平台资料、我的企业、退出所有企业；租户信息内只读展示 `/api/frontend/init` 下发的企业名称、代码、联系方式、官网、地址、行业与简介，不提供编辑入口；
- 租户 token 按 `tenantId` 存 Keychain/Keystore；
- 切换企业：选择租户 → 有 token 直接进入；没有 → 租户登录；
- 推送设备按 `(tenant_id, device_token)` 注册，切换/退出时重注册/注销；
- 深链/二维码携带 `tenantCode`。

### 12.4 `packages/client-sdk`

新增类型：

```text
BindingRequiredResp / CompleteBindingReq
PersonSummary / PersonTenant / PersonLink
TenantSummary / TenantBranding / FrontendTenantResp
```

新增端点：

```text
PERSON_CURRENT, PERSON_PROFILE, PERSON_PASSWORD, PERSON_TENANTS, PERSON_LINKS,
PERSON_LOGOUT_ALL, TENANT_LOGIN, TENANT_BINDING_COMPLETE
```

匿名端点白名单只应登记已审查的目标业务认证、登录初始化、租户选择、注册和 OAuth 回调路径；邀请注册只放行第 11.1.1 节列出的两条匿名 `POST` 路径。旧 `person-login`、tenant-local OTP、binding/handoff、旧注册路由不得因历史存在自动列入新规范白名单。`/api/auth/account/person/**` 需要相应个人/租户会话范围授权；品牌白名单只放行第 3.3 节规定的精确路径与固定资源槽位。客户端白名单更新和真实接线须按版本单独验证。

控制平面 `control/` 使用自己的轻量 API 层，不依赖 `packages/client-sdk`；邮箱/手机号登录端点不在控制平面调用范围内。

---

## 13. 安全

| 风险 | 处理 |
|---|---|
| 伪造 Host | 只接受配置的 base domain；网关剥离外部 `X-Forwarded-Host` |
| 伪造 `X-Tenant-Id` | 网关剥离；已认证只信令牌 |
| 跨租户令牌 | 令牌绑定 `tenantId`；不提供换令牌接口 |
| 租户枚举 | 不提供租户列表；解析接口限流；子域名公开是已知特性 |
| OAuth state/code 跨租户 | state 带 tenantId/configId；一次性；回调校验 |
| 平台账号接管 | 绑定必须验证/确认；不能按同名自动关联；平台密码不可由租户管理员重置 |
| 绑定用户名冲突 | 返回 `auth.19009`，由用户选择新用户名或登录已有平台账号 |
| 平台管理员代登录越权 | 不提供代登录接口；排障使用租户账号密码；不能读 secret/密码 |
| 控制平面登录越权 | 登录时只签发 `PLATFORM` 会话；后端平台接口由 `PlatformAdminGuard` 校验 `sessionType=PLATFORM` 且 `platform_admin=true` |
| 控制平面弱登录方式 | 控制平面只允许账号 + 密码，不调用邮箱/手机验证码登录接口 |
| 平台账号越权 | 平台接口要求 `PLATFORM` 会话；租户会话即使绑定 `platform_admin=true` 也被拒绝 |
| XSS 跨租户 | 租户令牌各子域独立；平台账号自助接口同样受租户令牌约束 |
| 登录暴力破解 | IP/设备/账号多维限流；person OTP 每码最多 5 次错误尝试并限流 IP、设备和联系方式；避免永久全局锁定 |
| 邀请码猜测或滥用 | 对发码、注册和接受按 IP、设备限流；仅存哈希；复核绑定企业、过期、撤销和使用上限；原子更新成功次数 |
| 验证码跨租户 | key 带 `tenantId` |
| 文件跨租户 | key 前缀、表 `tenant_id`、签名下载绑定租户 |
| 平台管理员滥用 | 审计、不能读 secret/密码；没有跨租户会话 |

---

## 14. 配置

后端：

```yaml
nebula:
  tenant:
    enabled: false                    # true 才启用多租户
    strict: true                      # 未分类表启动失败
    base-domains:
      - app.example.com
    reserved-subdomains:
      - auth
      - api
      - www
      - admin
      - login
      - static
      - docs
      - status
    default-tenant-id: "..."
    header: X-Tenant-Id               # 仅内部传播
    code-header: X-Tenant-Code        # 仅匿名选择租户
  person:
    # 旧 binding-ticket 仅为兼容字段；新契约以 selection/恢复票据专用 TTL 为准
    binding-ticket-ttl-seconds: 600
    username-min-length: 3
    username-max-length: 32
    password-min-length: 8
    password-max-length: 20
```

- `tenant.enabled=false`：全局 person 凭证仍用于业务登录，不提供租户选择；租户拦截器仍然注册，租户数据读写统一落到 `default-tenant-id`；平台默认配置仍在 `tenant_id='0'`，不进入业务查询；
- `tenant.enabled=true`：全局 person 认证按入口企业与有效成员关联决定会话或候选；租户成员不得依赖本地密码或旧绑定挑战。`nebula.person.*` 是全局凭证策略；bootstrap 密码规则见[全局账号规范](./12-global-identity.md)，不得从租户参数读取 bootstrap 密码；
- 平台账号的密码策略固定读取 `nebula.person.password-*`，不读取当前租户的 `login.username.password-*` 参数；
- 默认租户 ID 使用 UUIDv7 形状的固定值；平台层固定为 `'0'`（`TenantScopes.PLATFORM`，全仓唯一常量）；
- `default-tenant-id` 不再参与控制平面认证（平台会话不绑定租户），但仍用于存储 / 调度 / API 目录同步的默认租户上下文和默认租户保护。

控制平面 `control/` 环境变量：

```env
VITE_API_BASE_URL=http://localhost:8080
VITE_TENANT_ENTRY_URL_TEMPLATE=https://{code}.app.example.com
```

- `VITE_API_BASE_URL` 仅用于 Vite 开发代理，生产环境走同源 `/api`；
- 控制平面不再配置 `VITE_CONTROL_TENANT_CODE`，登录请求也不携带 `X-Tenant-Code`；
- `VITE_TENANT_ENTRY_URL_TEMPLATE` 仅用于生成数据平面企业入口和邀请链接，`{code}` 会被替换为租户编码。

---

## 15. 验收矩阵

### 15.1 登录与会话

本矩阵是目标行为，不是当前 checkout 的测试通过声明。`已接线`、旧绑定、tenant-local 密码/OTP、handoff 与当前 DTO 不能作为验收证据；实现完成须另有端到端验证。所有认证失败均需泛化并不泄露 person、link、租户候选或状态。

| 场景 | 期望 |
|---|---|
| 平台管理员账号 + 密码登录控制平面 | 签发 `PLATFORM` 会话（无 tenantId/userId），`platformAdmin=true` 后进入 |
| 非平台管理员账号 + 密码登录控制平面 | 返回 `auth.19014`，不签发令牌 |
| 平台管理员账号被禁用后登录或刷新 | 返回 `auth.19012`，不签发令牌 |
| 控制平面使用邮箱或手机号 OTP 登录 | 不提供入口；控制平面只使用独立全局账号密码登录，不依赖 handoff |
| 控制平面令牌与数据平面令牌 | 使用不同 localStorage key，互不读取/覆盖 |
| 全局登录使用全局 username + 密码，恰有一个 ACTIVE 关联 | 签发唯一关联租户会话（目标；需端到端验证） |
| 全局认证成功，无可用 ACTIVE 关联 | 未指定企业时返回受限 `ACCOUNT_ONLY`；指定企业时拒绝，不返回其他企业候选 |
| 全局登录有多个 ACTIVE 关联 | 返回受保护的候选元数据和一次性 `selectionTicket`，不签发 token |
| 使用无效/过期/已消费/不含目标租户的 selectionTicket | 拒绝兑换；不签发令牌，不泄露其他租户 |
| person OTP 无租户上下文且多个 ACTIVE link | 返回租户选择票据；不签发 token |
| person OTP 带当前租户上下文但 person 无当前租户 ACTIVE link | 通用认证失败，不枚举其他租户 |
| 已退役的 `/api/auth/unified-login`、`/api/auth/person-login` | 无 MVC 映射且不在固定匿名白名单中；请求可能先被租户或认证过滤器拦截，不保证固定 HTTP 状态。全局 person OTP 使用顶层 `/api/auth/send-phone-code`、`/api/auth/send-email-code`、`/api/auth/phone-login`、`/api/auth/email-login` |
| 显式目标企业没有可用关联 | 拒绝，不自动绑定、不列举其他企业；认领须独立完成 |
| 关联为 `PENDING` / `REVOKED` | 不签发租户令牌；按规范状态处理，不能由旧绑定挑战绕过 |
| 关联 ACTIVE 但全局 person 已禁用 | 通用认证失败，不签发令牌，不能重新绑定绕过 |
| 受控认领有效，且不存在关联冲突 | 经本人独立验证后建立关联；保留已有成员 `user_id`、角色、组织和业务引用 |
| 认领时全局用户名或成员关联冲突 | 拒绝，不自动绑定、合并或覆盖 |
| 普通自助 `/api/auth/register` | 普通注册启用时创建全局 person 和目标企业成员关联，不设置租户本地密码；分别验收单租户和多租户 |
| 匿名邀请注册与既有账号接受 | 新用户经邀请 OTP 验证，不提交用户名或初始密码；既有账号须本人 `ACCOUNT_ONLY` 全局认证；成功均不直接签发租户会话 |
| 邀请过期、撤销、使用上限与并发 | 无效邀请不回退普通注册；发码、失败、回滚和重复加入不计数，并发成功次数不超过上限 |
| 租户工作联系方式与 person 联系方式相同 | 字段仍独立；不自动复制、验证、合并或关联 |
| 同一全局 username 在 A/B 租户 | 一个全局 person，多条明确 tenant link；不创建重复 person |
| A/B 租户成员填写相同工作手机号 | 仅保留独立成员资料，不据此认证或建立全局关联 |
| 租户用户禁用 | 旧令牌失效，refresh 拒绝 |
| 平台账号禁用 | 所有租户不可进入/续期 |
| 全局 person 凭证找回 | 仅使用经验证的个人联系方式；改密返回 `RESET_COMPLETE`，不签发会话；租户管理员不能重置 person 密码 |
| 生成邀请，填写邮箱且发送成功 | 邀请落库，邮件包含邀请链接和原始邀请码 |
| 生成邀请，控制平面调用 | 使用 `nebula.tenant.email.*`；租户管理页调用时使用当前租户 `notify.email.*` |
| 接受邀请加入企业，欢迎邮件失败 | 加入成功，邮件失败只记日志 |
| 邮件通道 `none` 或收件人为空 | 跳过发信，主业务继续 |
| 事务邮件发送 | 不写 `sys_notify_record` / `sys_site_message`，无投递状态表 |

### 15.2 租户与子域名

| 场景 | 期望 |
|---|---|
| `acme.app.example.com` | 解析到 acme |
| 裸基域访问精确公开品牌路径 | 使用 ACTIVE 的 `default-tenant-id`，仅返回默认租户公开品牌数据 |
| 未知子域名访问精确公开品牌路径 | 使用 ACTIVE 的 `default-tenant-id`，不列出其他租户 |
| 未知子域名访问普通 API | 严格失败，不能回退默认租户 |
| 显式 `X-Tenant-Code` 无效 | 直接返回租户错误，不能回退 Host 或默认租户 |
| 固定品牌资源槽位不存在或资源无效 | 真实 HTTP `404`，不是成功的 `ApiResult` 或默认资源 |
| 租户暂停 | 品牌化停用页 |
| `?tenantCode=beta` 在 acme 子域 | 被忽略 |
| 保留子域名 | 不能分配给租户 |
| 子域名改名 | 旧域名 301 到新域名 |

### 15.3 切换

| 场景 | 期望 |
|---|---|
| 目标租户已有有效 token | 直接进入 |
| 目标 token 过期、refresh 有效 | 自动刷新后进入 |
| 目标无 token | 进入目标租户登录页 |
| 切换失败/无权限 | 停在目标租户登录/无权限页 |
| 跨租户 XSS | 不能读取其他子域 token |

### 15.4 数据隔离

| 场景 | 期望 |
|---|---|
| A 令牌按 ID 查 B 数据 | 404/403 |
| A/B 同名参数/字典 | 互不覆盖 |
| A 缓存 key 在 B | 不可见 |
| 异步任务 | 继承租户 |
| 事件消费 | 按事件租户执行 |
| Quartz 任务 | `tenantId:jobCode` 隔离 |
| 固定品牌资源槽位 | 仅三个公开槽位（`logo`、`favicon`、`login-background`）可匿名读取；缺失或无效资源返回真实 HTTP `404` |
| 通用 `/api/storage/download` | 仍需登录态、`STORAGE_FILE_QUERY` 权限和当前租户文件归属校验，不因品牌公开接口而公开任意文件 |
| 文件 | 不跨租户复用内容或下载 |
| 删除/更新 | 只影响当前租户 |

### 15.5 OAuth

| 场景 | 期望 |
|---|---|
| 租户 A/B 不同 client_id | 各自授权 |
| A 的 state 在 B 回调 | 失败 |
| 租户未配置 provider（多租户有上下文无记录） | `auth.19005`，不回退 YAML、不跨租户兜底 |
| 租户管理员配置本租户 | 成功，secret 不回显 |
| 租户管理员配置其他租户 | 403 |
| 微信小程序 appId 反查租户 | 唯一命中；多命中拒绝 |
| 保存 `github + WEB` / `wechat + WEB` / `wechat + MINI` | 成功 |
| 保存 `github + MINI` 或未知 Provider/渠道 | `auth.19005`，message 指出不支持的组合与可用渠道 |
| 启用但缺 Client ID / Secret / Web 回调 / 微信 Web Scope / 小程序三个端点 | `auth.19005`，错误消息指明缺失字段 |
| 禁用状态下保存不完整草稿 | 成功 |
| 编辑已有 Secret 配置且 Secret 留空 | 保留库中原密文，响应仍是 `hasClientSecret=true` |
| 单租户存在默认租户启用记录 | 登录使用企业凭据，不再固定读 YAML |
| 单租户存在默认租户停用记录 | 该渠道不可用，不回退 YAML |
| 单租户无任何企业记录 | 企业 OAuth 不可用并失败关闭；不沿用 YAML/platform/其他租户配置 |
| 单租户无租户上下文 | 只有显式平台 OAuth 才能读取平台 scope；企业 OAuth 必须先解析唯一目标企业 |
| 企业前端承接页为站内相对路径（`/xxx`） | 302 到该相对路径 |
| 企业前端承接页为绝对地址（`http/https`） | 保存期 `auth.19005`、运行时 `auth.19107`/`auth.19213` 拒绝，不发生跳转 |
| 企业前端承接页为 `//host/xxx` 或 `javascript:` 等非法前缀 | 保存期 `auth.19005`、运行时 `auth.19107`/`auth.19213` 拒绝，不发生跳转 |
| 企业未配置前端承接页 | 企业 OAuth 失败关闭；不回退 YAML 默认承接页 |
| 旧账号绑定流程回调 | 不属于新目标；不得覆盖规范化回调校验 |

### 15.6 命令

```bash
mvn -q -pl nebula-base/nebula-base-common,nebula-base/nebula-base-mybatis,nebula-base/nebula-base-cache,nebula-base/nebula-base-web -am test
mvn -q -pl nebula-auth/nebula-auth-api,nebula-auth/nebula-auth-core,nebula-auth/nebula-auth-local -am test
mvn -q -pl nebula-auth/nebula-auth-oauth2-provider-github,nebula-auth/nebula-auth-oauth2-provider-wechat -am test
mvn -q -pl nebula-dict/nebula-dict-core,nebula-param/nebula-param-core,nebula-notify/nebula-notify-core -am test
mvn -q -pl nebula-storage/nebula-storage-core,nebula-scheduler/nebula-scheduler-core,nebula-audit/nebula-audit-core -am test
mvn -q -pl nebula-event/nebula-event-core,nebula-event/nebula-event-remote -am test
cd web && npm run typecheck && npm test
cd ../control && npm run typecheck && npm test && npm run build
cd ../mobile && npm run typecheck && npm test
cd ../packages/client-sdk && npm run typecheck && npm test
```

---

## 16. 非目标与后续

本期不做：

- 自定义域名；
- 跨租户免密切换 / SSO；
- 跨租户令牌交换；
- 存量数据迁移/回填；
- 租户级 SAML/OIDC 企业 IdP；
- 机器对机器 API 客户端；
- 租户计费/配额。

后续可在现有模型上增加：

- 免密切换接口（目标租户调用，或中心 SSO）；
- 自定义域名 + 域名验证；
- 平台级 passkey/MFA；
- 租户级 IdP；
- API client / service account。
