# NEBULA 多租户需求与架构设计

> 状态：设计定稿；目标行为、当前 checkout 中已接线的路由与已验证发布部署的能力分开标注。
> 适用模块：`nebula-base-*`、`nebula-auth`、`nebula-dict`、`nebula-param`、`nebula-notify`、`nebula-storage`、`nebula-scheduler`、`nebula-audit`、`nebula-event`、`nebula-frontend`、`nebula-gateway`、`web`、`control`、`mobile`、`packages/client-sdk`  
> 目标：在 NEBULA 中实现“控制平面与数据平面分离 + 全局身份认证后选择已关联租户 + 每租户独立子域名 + 平台账号与租户账号分离 + 租户级登录配置”的多租户能力。

> 版本说明：本文区分目标行为、当前 checkout 中已接线的 HTTP 路由，以及已验证发布部署的能力。统一登录、租户选择、person OTP、handoff 和多租户 `/api/auth/register` person 扩展均已有 Controller、服务实现与认证路径；它们仅在多租户启用时开放，实际发送验证码和票据流程还依赖相应的发送通道及共享 Redis 配置。源码接线不单独证明某个部署版本已发布或配置完成。独立 `/api/auth/person/register` 仍已延期，当前没有 Controller 路由。当前 0.4.0 源码的部署配置、版本兼容及存量升级边界以[多租户配置说明](../projects/nebula/tenant/configuration.md)为准。`0` 是平台配置作用域，不是租户，不得配置为 `default-tenant-id`。当前版本不提供旧的平台租户配置键；部署配置必须与 starter 和初始化 SQL 使用同一版本契约。

---

## 0. 结论先行

1. **平台账号是全局身份，租户会话必须落到当前租户账号。**
   租户本地认证成功后，若该 `auth_user` 没有 ACTIVE 的平台关联，仍进入绑定挑战且不签发令牌。全局身份认证成功后，只能选择该身份已有的 ACTIVE 租户关联；没有候选时返回通用认证失败，不提供可枚举的空租户列表。

2. **平台账号与租户账号分离。**  
   `auth_person` 只回答“你是谁”；`auth_user` 回答“你在该租户是谁、有什么角色”。平台账号不携带任何租户权限。

3. **控制平面与数据平面分离。**  
   控制平面是独立前端工程 `control/`，部署在独立域名或独立端口，只允许超级管理员登录，负责企业生命周期、域名、成员邀请和全局用户查询；数据平面 `web/` 部署在各租户子域名，只承载租户业务与租户内管理。两者复用同一个后端，但使用独立的登录入口、导航和本地令牌存储。

4. **每个租户一个子域名，暂不做自定义域名。**  
   例如 `acme.app.example.com`。所有租户共享一个 base domain，使用通配证书。控制平面使用独立域名（如 `console.example.com`）或独立端口，不复用租户子域名，也不通过租户菜单进入。

5. **认证后选择租户，不做跨租户换令牌。**
   全局身份认证后，多租户候选通过短时、一次性的 `selectionTicket` 展示；选择前不签发任何租户令牌。选择确认后才签发目标租户会话。此票据只确认已认证身份可选择的候选租户，不是租户令牌、通用 SSO code 或可交换既有令牌的凭证。已登录后的企业切换仍是导航到目标子域，并使用其本域令牌或重新登录。

6. **统一全局身份认证与控制平面管理员认证相互独立。**
    数据平面已有 `POST /api/auth/unified-login`，以全局 username + password 认证 `auth_person`；全局邮箱/手机号 OTP、租户选择与平台 handoff 的 HTTP 和服务路径也已接线，多租户启用时可调用。OTP 实际发送依赖发送通道配置，选择/交接票据依赖共享 Redis。单独的 `POST /api/auth/person/register` 已延期，当前没有该路由。多租户启用时，现有 `POST /api/auth/register` 同时创建当前租户 `auth_user`、新的 `auth_person` 和 ACTIVE link，并可用 personal* OTP 字段验证全局联系方式；单租户模式沿用仅创建 `auth_user` 的注册行为。租户本地登录仍认证当前租户的 `auth_user`，不将全局联系方式作为租户身份凭据。控制平面仍有独立入口 `POST /api/auth/platform-login`，使用平台管理员用户名 + 密码直接签发 `PLATFORM` 会话。`username` 全局唯一、统一小写存储，`display_name` 负责展示。

7. **全局联系方式与租户工作联系方式是不同数据。**
    `auth_person` 可保存经验证的全局邮箱/手机号，供全局 OTP 登录与联系；`auth_user.email/phone` 是各租户独立维护的工作联系方式，可重复、可不同，不因全局验证或匹配而自动复制、验证、合并或绑定。多租户 `/api/auth/register` 可通过 `personal*` OTP 字段验证新建 person 的全局联系方式；单独的 `/api/auth/person/register` 已延期，当前没有可调用路由。当前没有已约定的登录后添加/修改全局联系方式端点/UI。

8. **OAuth2 配置按租户隔离，单租户默认租户配置同样生效。**  
    平台维护 provider 目录，租户管理员配置本租户的 client_id/secret/回调；超级管理员可以在控制平面代配。合法组合固定为 `github + WEB`、`wechat + WEB`、`wechat + MINI`。当前 0.4.0 的租户配置优先；明确停用不得回退，缺记录时可用已启用的 `tenant_id='0'` 平台默认。单租户在无启用的平台默认时才允许回退 YAML；多租户不继承其他租户的凭据。租户 OAuth 只签发租户会话，不自动成为平台账号。

9. **超级管理员不提供跨租户代登录。**  
   超级管理员排障时不签发任何跨租户令牌，也没有只读旁路；由租户提供该租户内的账号和密码，平台人员以普通租户用户身份登录查看。

10. **全量初始化与存量升级分开。**
    原始多租户改造方案不做存量回填。后续 0.4.0 平台层改造有单独的开发期迁移，生产只应使用目标发布版本交付的脚本，不执行 `unreleased` 增量或重跑全量初始化。

11. **默认单租户兼容。**  
    `nebula.tenant.enabled=false` 时不启用租户解析和平台账号绑定，租户读写统一归属 `default-tenant-id`；开启多租户后平台账号层随租户模式自动启用，并强制绑定。

12. **默认超级管理员账号为 `superadmin`。**  
    初始化 SQL 中只创建全局平台账号 `auth_person.username=superadmin`、`platform_admin=1`；它不绑定默认租户，也不在默认租户内创建同名 `auth_user`、角色或关联记录。超级管理员只存在于控制平面。后端能力标记仍保留字段名 `platform_admin`。

13. **企业资料由租户自助维护，平台保留兜底编辑能力。**
    数据平面「系统管理 → 高级配置 → 企业信息」页签由租户管理员维护企业名称、简称、Logo、对外联系方式、官网、地址、行业、简介、默认语言/时区与登录页品牌（含登录页页脚：版权文案、备案号、公开联系邮箱/电话、官网）；企业代码、域名、状态仍由平台持有，租户只读。企业资料读取使用 `TENANT_PROFILE_QUERY`，保存使用 `TENANT_PROFILE_UPDATE`，内置 `ADMIN` 默认授权，自定义角色可按需授予。控制平面仍可编辑同样字段，但属于排障/交付手段，不写租户审计、不通知租户。移动端只读展示企业资料，不提供编辑入口。

---

## 1. 术语与身份模型

| 术语 | 表 | 说明 |
|---|---|---|
| 控制平面 | `control/` | 独立前端工程，超级管理员专用：企业生命周期、域名、邀请、全局用户 |
| 数据平面 | `web/` | 部署在租户子域名的业务管理端，只承载租户内能力 |
| 租户 | `auth_tenant` | 企业/组织，多租户隔离边界 |
| 租户编码 | `auth_tenant.code` | 公开、不可变，可下发给用户 |
| 租户子域名 | `auth_tenant_domain.domain` | 如 `acme.app.example.com` |
| 平台账号 | `auth_person` | 全局身份，不自带登录会话 |
| 超级管理员 | `auth_person.platform_admin=1` | 可登录控制平面的平台账号；默认账号 `superadmin` |
| 平台账号-租户账号关联 | `auth_person_user` | 一个 person 关联多个租户用户 |
| 租户账号 | `auth_user` | 租户内身份，角色/组织/权限的授权主体 |
| 租户会话 | tenant session | 绑定 `tenantId + userId + personId`，是唯一登录态 |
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
- 平台账号不能直接访问租户数据，必须通过关联的 `auth_user` 签发租户会话。

---

## 2. 总体架构

### 2.1 域名布局

```text
example.com                     官网/营销（可选）
console.example.com             控制平面：超级管理员专用（推荐独立域名）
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

既有租户本地登录（当前租户账号 / 租户 OAuth）：
  acme.app.example.com/login
    → POST /api/auth/login（用户名 + 密码）认证 auth_user
    → 校验 auth_person_user ACTIVE
    → tenant session（携带 tenantId、userId、personId）
  POST /api/auth/send-phone-code → /api/auth/phone-login
  POST /api/auth/send-email-code → /api/auth/email-login
    → 仅按当前租户 auth_user 的工作手机号/邮箱收发及校验 OTP；不认证 auth_person

当前已接线（要求多租户启用）：数据平面统一全局身份登录：
  POST /api/auth/unified-login
    → 请求字段 identifier + password；identifier 按全局 username 认证 auth_person，返回 LoginResultDto.flowStatus
        → PLATFORM_SESSION（平台管理员）：返回一次 handoff ticket；兑换前无 PLATFORM 会话
        → 0 个 ACTIVE 租户：通用认证失败
        → 1 个 ACTIVE 租户：SESSION + 该租户 access/refresh token
        → 多个 ACTIVE 租户：TENANT_SELECTION + selectionTicket/expiresIn/最小候选元数据；无 token
    → POST /api/auth/tenant-selection/continue
    → 重验 ticket 候选与当前 link 后返回 SESSION + 租户令牌

当前已接线（要求多租户启用）：person 全局联系方式 OTP 登录：
  POST /api/auth/person/send-phone-code /api/auth/person/send-email-code
  POST /api/auth/person/phone-login /api/auth/person/email-login
    → OTP 发送接口带 purpose（PERSON_LOGIN / REGISTER_CONTACT）；只针对 auth_person 的全局联系方式
    → 注册校验由 `/api/auth/register` 的 personal* 字段消费 REGISTER_CONTACT OTP
    → 没有租户上下文：复用统一 0/1/多候选流程
    → 有当前租户上下文：仅允许该 person 的当前租户 ACTIVE link；否则通用认证失败
    → 有上下文时不得列出其他租户
  POST /api/auth/register（租户自助注册；多租户时创建租户账号及平台身份）
    → 使用 username/password/nickname/email/phone 创建 auth_user
    → 多租户启用时还要求 platformUsername/platformDisplayName/platformPassword，创建新的 auth_person
    → 可选 personalEmail/personalEmailCode、personalPhone/personalPhoneCode 必须配对验证
    → 在同一事务内创建 ACTIVE auth_person_user；不按联系方式匹配/合并已有 person

当前已接线（要求多租户启用）：统一登录中的平台管理员 handoff；同时保留现有独立控制平面登录：
  unified-login 认证平台管理员 → PLATFORM_SESSION handoff ticket
  POST /api/auth/platform-login/handoff/exchange
    → 一次性 30 秒票据，兑换 PLATFORM 会话；selection ticket 有效期为 180 秒
  POST /api/auth/platform-login {username,password}
    → 现有独立控制平面账号密码认证入口，直接建立 PLATFORM 会话；不经过数据平面租户选择或 handoff

全局身份管理与租户工作资料分离；租户工作联系方式由当前租户的 `auth_user` 资料管理。已接线的平台管理员 handoff 只允许兑换控制平面 `PLATFORM` 会话，不能兑换租户令牌。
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

- 数据平面个人详情页（`/profile/info`）在多租户模式下提供「企业个人信息 / 平台个人信息」页签；
- 平台个人信息页签顶部直接展示完整平台资料，下方按「账号安全」「我的企业」分块纵向排列，不再嵌套二级页签；
- 所有接口使用当前租户令牌，`personId` 从会话读取，不接收客户端传入。

平台管理放在独立控制平面 `control/`：

- `control/` 是独立的 Vite + React 工程，拥有自己的登录页、硬编码导航和令牌存储，不消费租户菜单树；
- 固定导航：控制台概览、企业管理、全局用户；
- 登录使用 `/api/auth/platform-login`，直接认证 `auth_person` 中的平台管理员账号，不携带租户头，也不绑定默认租户；
- 登录成功后必须调用 `/api/auth/current-user`，只有 `sessionType=PLATFORM` 且 `platformAdmin=true` 才允许进入；否则立即清空令牌并提示“无权登录控制台”；
- 控制平面只面向超级管理员，不提供租户切换、租户业务菜单或租户内管理；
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
- 域名由超级管理员在控制平面「企业管理 → 企业详情 → 域名」中统一分配和维护，租户成员不能自行修改；
- 添加域名时按 `<code>.<base-domain>` 预填，超级管理员确认后写入；DNS 解析由运维侧配合完成；
- 子域名改名后旧域名保留 30 天 301 跳转，并同步更新邀请链接、OAuth 回调、邮件模板；
- 租户删除后子域名保留期至少 90 天，不能立即分配给新租户。

### 3.3 解析规则

普通请求的解析顺序为：

```text
已验证的租户域名
  > 显式 tenantCode（仅平台主域、开发环境、邀请链接）
  > App/构建配置
```

仅以下两个精确的 GET 路径允许匿名品牌兜底：`/api/frontend/init` 和
`/api/frontend/brand-assets/{slot}`。这两个路径的解析顺序为：

```text
显式 X-Tenant-Code
  > 已验证的租户域名
  > 配置的 default-tenant-id 对应的 ACTIVE 普通租户
```

- Host 归一化：小写、去端口、去尾点、IDN 转 punycode、拒绝 IP；
- 只接受配置的 base domain 后缀，防止 `acme.app.example.com.evil.com`；
- 只信任可信代理的 `Host` / `X-Forwarded-Host`，网关剥离外部同名头；
- 租户子域上忽略 `?tenantCode=` 覆盖，避免跨租户钓鱼；
- 对允许匿名选择租户的请求，显式 `X-Tenant-Code` 一旦提供即为权威选择；编码无效、租户不存在或不可用时直接报错，不能再回退 Host 或默认租户；
- 多租户模式下，普通 API 以及除上述两个路径外的匿名请求必须严格解析租户上下文，不能因为裸基域、未知子域或解析失败而回退默认租户；
- `default-tenant-id` 必须指向 ACTIVE 的普通租户，不能指向平台层 `'0'`；默认租户解析失败时，品牌接口也直接报错；
- 租户状态为 `SUSPENDED`/`EXPIRED`/`DELETED` 时，已验证的租户子域名仍解析到品牌化停用页，不返回通用 404。

### 3.4 企业码下发

- 平台不提供公开租户列表、租户搜索、租户选项接口；
- 超级管理员在控制平面创建企业后拿到 `https://acme.app.example.com` 和 `acme` 编码，再交付给租户管理员；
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
    email_normalized VARCHAR(254) NULL,
    phone_normalized VARCHAR(16) NULL,
    email_verified_at DATETIME NULL,
    phone_verified_at DATETIME NULL,
    password_hash VARCHAR(100) NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE', -- ACTIVE/DISABLED/LOCKED
    platform_admin TINYINT NOT NULL DEFAULT 0,
    last_login_time DATETIME NULL,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_person_username (username),
    UNIQUE KEY uk_person_email_normalized (email_normalized),
    UNIQUE KEY uk_person_phone_normalized (phone_normalized)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='平台账号';
```

PostgreSQL：`TINYINT` → `SMALLINT` 或 `BOOLEAN`，`DATETIME` → `TIMESTAMP`。

全局邮箱/手机号分别存于 `email_normalized` / `phone_normalized`（trim + lowercase / E.164），可空且全局唯一；空值必须为 `NULL`。仅在对应 `email_verified_at` / `phone_verified_at` 非空时，该联系方式才可作为 person OTP 登录标识。不得从租户 `auth_user` 工作联系方式、邀请收件人或 OAuth 返回值复制或验证。全局联系方式与各租户工作联系方式和邀请收件人相互独立。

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

统一全局身份数据平面密码入口 `POST /api/auth/unified-login` 仅支持**全局用户名 + 密码**；全局邮箱/手机号仅用于 OTP，不支持联系方式 + 密码。统一登录、person OTP、租户选择 continuation 和 handoff 均已有 HTTP 与服务实现，多租户启用时可调用；其中 OTP 发送和票据流仍依赖相应发送通道与共享 Redis。现有 `/api/auth/login` 与 `/api/auth/send-phone-code`、`/api/auth/phone-login`、`/api/auth/send-email-code`、`/api/auth/email-login` 仍是当前租户 `auth_user` 认证，不是 person 登录。控制平面独立入口只支持平台管理员用户名 + 密码：

| 方式 | 请求 | 前置条件 |
|---|---|---|
| 全局用户名 + 密码（已接线，多租户模式） | `POST /api/auth/unified-login`；请求 `identifier` + `password`，identifier 按全局 username 查询 | `auth_person` 有密码且状态允许登录 |
| 全局手机号 OTP（已接线，多租户模式） | `/api/auth/person/send-phone-code`、`/api/auth/person/phone-login` | 发送请求指定 `PERSON_LOGIN` 用途；OTP 有效，手机号已验证并绑定 `auth_person` |
| 全局邮箱 OTP（已接线，多租户模式） | `/api/auth/person/send-email-code`、`/api/auth/person/email-login` | 发送请求指定 `PERSON_LOGIN` 用途；OTP 有效，邮箱已验证并绑定 `auth_person` |

- 数据平面 person 认证后，按可用 ACTIVE 关联数返回会话或受保护的租户选择；零候选统一通用认证失败，不泄露账号/关联状态；
- 控制平面不使用全局身份租户选择流程；`/api/auth/platform-login` 独立入口与 `/api/auth/platform-login/handoff/exchange` handoff 兑换路由均已接线；
- 独立全局 person 注册（`POST /api/auth/person/register`）已延期，当前没有路由；若未来恢复，租户工作联系方式不能替代 person 联系方式 OTP。租户自助注册见 5.4。

### 4.5 找回与安全

- 多租户 `/api/auth/register` 创建 person 时，如提供全局邮箱/手机号，必须在同一请求中提交对应 OTP 并验证；独立 `/api/auth/person/register` 已延期。租户工作联系方式或邀请收件人不得作为全局验证依据。本分支不提供已认证 person 添加/更改联系方式的独立 API/UI；不得暗示支持此操作。密码找回不得绕过已验证联系方式、限流及审计。
- 租户管理员**不能**重置平台账号密码，只能重置本租户 `auth_user` 密码；
- 全局 person OTP 登录校验失败最多尝试 5 次，超限立即作废该验证码；发送和登录另按客户端 IP、设备指纹（X-Device-ID 或 User-Agent）及规范化联系方式实施短时限流；每个渠道/联系方式每小时最多请求 5 次发送。`PERSON_LOGIN` 对未验证/未启用的联系方式和发送失败返回相同的成功响应，不发送或保存验证码；
- 其他登录失败采用渐进延迟与 IP/设备限流，避免全局永久锁定被用于跨租户 DoS；
- 平台账号被禁用时，所有租户会话不可再续期；
- 平台账号删除/注销时撤销所有关联和会话，租户业务数据保留。

---

## 5. 租户账号与强制绑定

### 5.1 租户账号字段

`auth_user` 继续承载租户内身份；其中 `phone`、`email` 是租户本地工作联系方式与租户级认证属性，不构成全局 person 标识：

```text
id, tenant_id, username, password, nickname, phone, email,
employee_no, status, avatar, create_time, update_time, ...
```

唯一键：

```text
UNIQUE (tenant_id, username)
UNIQUE (tenant_id, phone)
UNIQUE (tenant_id, email)
UNIQUE (tenant_id, employee_no)
```

同一用户名/手机号/邮箱可以在不同租户重复存在，互不影响。即使其值与某个全局已验证联系方式相同，也不得把 `auth_user` 联系方式自动升级、复制或合并为 `auth_person` 联系方式。

### 5.2 绑定判定时机与依据

多租户下，全局身份认证与租户本地认证是两条独立路径。统一登录与 person OTP 已接入 HTTP 路由及服务实现；租户本地认证和 person-login 同样按现有路由描述：

1. **统一全局身份认证（已接线，多租户模式）**（`POST /api/auth/unified-login`）：先验证全局身份凭据，再按 ACTIVE 租户关联数决定会话流程；零候选返回通用认证失败，一条候选可直接建立该租户会话，多条候选进入带一次性 `selectionTicket` 的租户选择。平台管理员认证返回短时 `PLATFORM_SESSION` handoff ticket，须经 handoff 兑换路由建立平台会话，不签发租户 token。
2. **全局 person OTP 认证（已接线，多租户模式）**（`POST /api/auth/person/phone-login`、`/person/email-login`）：无当前租户上下文时复用 0/1/多候选流程；存在当前租户上下文时只允许签发当前租户 ACTIVE 关联的会话，否则返回通用认证失败，且绝不列出其他租户。
3. **租户账号登录**（`POST /api/auth/login`）：按当前已解析租户的用户名/租户工作联系方式与租户认证策略认证 `auth_user`，成功后再按本节规则校验该 `user_id` 的 person 绑定；不会按租户联系方式查找或登录 `auth_person`。

因此：

- 全局身份认证成功后仅返回该 person 可进入的 ACTIVE 租户最小元数据；无当前租户上下文时零候选为通用认证失败；OTP 请求若有当前租户上下文，仅返回当前租户会话或通用失败，不返回其他租户信息；
- 租户账号登录前不查询 `auth_person`，不根据用户输入的用户名、工作邮箱或工作手机号猜测其是否已有平台账号；
- `auth_user.username` 只在租户内唯一，跨租户同名是常态，不能拿它作为跨租户身份依据；
- `(tenantId, userId)` 必须由服务端从当前租户上下文和关联记录得到，不能接受客户端直接传入 `userId`；
- 租户账号认证失败时只返回租户内凭据错误，不进入绑定流程。

**有效绑定的唯一判定条件**是同时满足：

1. `auth_person_user` 中存在精确匹配 `(tenant_id = ?, user_id = ?)` 的记录；
2. 该记录 `link_status = ACTIVE`；
3. 该记录指向的 `auth_person.status = ACTIVE`。

```sql
SELECT pu.id, pu.person_id, pu.link_status, p.status AS person_status
FROM auth_person_user pu
JOIN auth_person p ON p.id = pu.person_id
WHERE pu.tenant_id = ?
  AND pu.user_id = ?
  AND pu.link_status = 'ACTIVE';
```

判定说明：

- 统一全局身份认证必须先校验密码/OTP，随后才确定 ACTIVE 租户关联数；零候选一律使用通用认证失败，不能返回 `auth.19023` 或其他可区分 person/关联存在性的结果；
- `auth_user.status` 和 `auth_tenant.status` 是租户认证与会话签发的前置条件，不属于绑定查询本身；认证成功后、签发令牌前仍要再次校验，防止认证后被禁用；
- `auth_person_user` 在 `(tenant_id, user_id)` 上有唯一键，正常只会有一行；如果出现多行，按数据异常处理，拒绝签发令牌并告警，不能“取第一条”；
- `auth_person` 是否存在本身不构成绑定关系；只有 `auth_person_user` 的 ACTIVE 记录才是唯一事实来源；
- `auth_person` 是否存在、是否同名，都不参与绑定判定；绑定判定阶段不查询 `auth_person` 做候选匹配。只有在 `CREATE_NEW` 检查用户名冲突、`BIND_EXISTING` 校验用户显式提交的平台凭据时，才会按提交值查询它，查询结果不能用于自动关联；
- 如果关联是 ACTIVE 但 `auth_person.status` 为 `DISABLED`/`LOCKED`，返回 `auth.19012`（`PERSON_DISABLED`），不签发令牌，也不进入绑定挑战，避免用户通过重新绑定绕过禁用。

### 5.3 判定结果

> 本节描述**租户账号登录**后的绑定判定。全局 person 认证不走绑定挑战：零个可用关联返回通用认证失败，多个候选需先完成租户选择。

| `auth_person_user` 状态 | `auth_person.status` | 结果 |
|---|---|---|
| 无记录 | — | 返回绑定挑战，`bindingReason=NO_LINK` |
| `PENDING` | 任意 | 返回绑定挑战，`bindingReason=LINK_PENDING`；不签发令牌 |
| `REVOKED` | 任意 | 返回绑定挑战，`bindingReason=LINK_REVOKED` |
| `ACTIVE` | `ACTIVE` | 绑定有效，继续签发租户会话 |
| `ACTIVE` | `DISABLED`/`LOCKED` | `auth.19012`（`PERSON_DISABLED`），不签发令牌，不提供重新绑定 |

没有有效绑定时，租户登录返回**绑定挑战**，不返回令牌：

```json
{
  "bindingRequired": true,
  "bindingReason": "NO_LINK",
  "linkStatus": "NONE",
  "pendingApproval": false,
  "bindingTicket": "随机票据",
  "tenantCode": "acme",
  "proposedUsername": "zhangsan",
  "proposedDisplayName": "张三",
  "email": "zhangsan@acme.com",
  "phone": "13800000000"
}
```

`PENDING` 的响应结构相同，但 `bindingReason=LINK_PENDING`、`pendingApproval=true`，且不带 `bindingTicket`。

各状态的处理：

- **无记录**：允许绑定页的两种动作（创建新平台账号或绑定已有平台账号）。必须签发 `bindingTicket`。
- **`PENDING`**：关联已存在但尚未生效（例如租户开启了加入审批，或邀请尚未被确认）。返回 `bindingRequired=true`、`bindingReason=LINK_PENDING`、`pendingApproval=true`；**不签发令牌**，也不允许再创建第二条关联。绑定页只展示“等待审批/等待确认”，不提供任何创建或改绑动作，也不签发 `bindingTicket`。审批通过后关联改为 ACTIVE，用户重新登录时才签发令牌。
- **`REVOKED`**：关联已被撤销。重新登录时仍走绑定挑战，必须重新完成一次显式绑定，不能在登录过程中自动恢复。由于 `(tenant_id, user_id)` 唯一，绑定完成时更新原记录（`person_id`、`link_status`、`verified_at`、`revoked_at`），不能插入第二行。更新使用 `WHERE id = ? AND link_status = 'REVOKED'`，受影响行数为 0 时回滚并重新判定，避免并发请求重复绑定。
- **ACTIVE 但 person 非 ACTIVE**：按 `auth.19012` 拒绝，不能通过重新绑定绕过平台账号禁用。

`bindingTicket`：

- TTL 10 分钟，单次使用，绑定成功后立即失效；
- 只有 `NO_LINK` 和 `REVOKED` 才签发 `bindingTicket`；`PENDING` 只返回挑战状态，不签发票据；
- 只包含 `tenantId`、`userId`、`loginType`、签发时间，不包含密码、验证码或平台账号信息；
- 服务端从票据恢复 `(tenantId, userId)`，请求体中的 `tenantId`/`userId` 一律忽略；
- 票据与发起登录的租户绑定，不能拿到其他租户使用；
- 票据中的关联快照（如有）只用于展示；完成绑定必须以数据库当前 `(tenant_id, user_id)` 记录为准，不能直接信任票据里的 `linkId`/`linkStatus`；
- 绑定失败不消耗票据；绑定成功与票据删除尽量在同一事务/原子操作中完成，避免重放。

### 5.4 绑定页：创建新账号或绑定已有账号

绑定页只提供两个动作，由用户显式选择，服务端分别校验，不能互相回退或自动推断。

| 动作 | 说明 |
|---|---|
| `CREATE_NEW`（默认） | 以租户用户名为建议值创建新的平台账号 |
| `BIND_EXISTING` | 使用已有平台账号的凭据完成验证后建立关联 |

两个动作的共同前置条件：

- 必须携带有效 `bindingTicket`，且票据中的 `(tenantId, userId)` 与当前租户认证结果一致；
- `proposedUsername`/`proposedDisplayName` 只从当前租户的 `auth_user` 读取，客户端不能指定绑定目标用户；
- 服务端重新确认 `auth_user`、`auth_tenant` 仍为 ACTIVE；
- 绑定完成前不得签发租户令牌；
- 绑定完成（或转为 PENDING）后，在同一请求内重新执行 5.2 的绑定判定，只有判定为有效绑定才签发令牌；
- 全程审计：`tenantId`、`userId`、`personId`、动作、结果、来源 IP、User-Agent；不记录密码和验证码；
- 限流、验证码/登录锁定策略与平台登录一致。

**`CREATE_NEW` 的绑定流程校验（适用于已存在的租户 `auth_user` 完成登录后的显式绑定挑战，不是租户自助注册）：**

1. `proposedUsername` 可以被用户修改，但必须重新做格式校验：`trim` + 小写、3–32 位、字母开头、只允许 ASCII 字母/数字/`.`/`_`/`-`、非保留字；
2. `display_name` 必填，可重复；
3. 必须设置平台密码，并符合平台级密码策略（`nebula.person.password-min-length` / `password-max-length`，默认 8–20 位）；不能复用租户密码作为默认值；租户自定义的登录密码长度不影响平台账号；
4. 全局检查 `auth_person.username` 是否已存在：存在则返回 `auth.19009`（`PERSON_USERNAME_TAKEN`），不覆盖、不自动加后缀；
5. 创建 `auth_person`，按租户策略创建 `auth_person_user`：默认 ACTIVE；需要审批时为 PENDING；
6. 返回绑定结果：ACTIVE 则签发令牌；PENDING 则返回 `pendingApproval=true`，不签发令牌。

**`BIND_EXISTING` 的服务端校验：**

1. 服务端独立验证平台账号的用户名 + 密码；
2. 租户密码、租户验证码、租户 OAuth 结果不能作为平台账号凭据；
3. 凭据验证失败按平台登录失败处理并计数，不提示“该平台账号是否存在”；
4. 凭据通过后校验 `auth_person.status = ACTIVE`，否则返回 `auth.19012`；
5. 校验该 person 是否已关联同租户的其他 `auth_user`：`uk_person_tenant (person_id, tenant_id)` 冲突时返回 `auth.19018`（`PERSON_ALREADY_BOUND`）；同一 person 可以关联不同租户；
6. 当前 `(tenant_id, user_id)` 无记录则插入；为 `REVOKED` 则更新原记录；为 `PENDING` 时拒绝本次创建/改绑，直接返回 `pendingApproval=true`，不新建记录、不擅自改为 ACTIVE；
7. 需要审批的租户，关联保持 PENDING，返回 `pendingApproval=true`，不签发令牌。

**现有租户自助注册（`POST /api/auth/register`）**创建当前租户 `auth_user`。多租户启用时，同一请求还创建新的平台身份和 ACTIVE 租户关联；单租户模式只创建 `auth_user`：

- 既有租户字段 `username`、`password`、可选 `nickname`、`email`、`phone` 只创建当前租户的 `auth_user`，不作为 person 身份凭据或 person 联系方式；
- 多租户启用且请求处于当前租户上下文时，必须另提供 `platformUsername`、`platformDisplayName`、`platformPassword`，在同一事务内创建新的 `auth_person` 和 `ACTIVE auth_person_user`；
- `personalPhone`/`personalEmail` 可选；若提供，必须同时提交并通过相应 `personalPhoneCode`/`personalEmailCode`，仅用于该注册请求中验证并写入 `auth_person` 的全局个人联系方式；它们不是也不替代 `auth_user` 租户 OTP 的手机号/邮箱与验证码字段。未提供时不从 `auth_user.phone/email` 复制；
- 联系方式重复或相同不得自动找到/关联已有 person；全局用户名冲突必须拒绝，不覆盖也不自动改名。已有 person 的重新关联仅可经上文 `BIND_EXISTING` 显式提交平台用户名 + 密码验证；
- 单租户模式按既有注册行为创建 `auth_user`；不得因注册而创建跨租户 person link；不能通过指定企业码自动选入其他租户。

**独立全局 person 注册（`POST /api/auth/person/register`）已延期，当前无路由。**不要将其描述为已交付或当前计划端点。

### 5.5 其他登录方式的首次绑定

- 手机/邮箱验证码登录：校验验证码并找到租户用户后，同样走 5.2 的绑定判定；
- 租户 OAuth 登录：回调后找到 `auth_oauth2_account` 对应租户用户，同样走绑定判定；
- 租户 OAuth 登录同样要求设置平台密码；
- 所有登录方式都必须先完成租户认证，再查询绑定；不允许在 OAuth 回调前按平台账号预查关联。

### 5.6 邀请成员

1. 租户管理员在用户管理页输入邮箱/手机号、角色、组织；该能力在多租户和单租户模式下都可用；
2. 校验该联系方式在本租户是否已有 `auth_user`；
3. 创建 `auth_tenant_invitation`，token 存 SHA-256，单次使用，7 天有效；填写了邮箱且邮件通道开启时，同步发送邀请邮件；
4. 创建接口一次性返回原始 token 和邀请链接，作为邮件未配置、发送失败或线下交付时的兜底；服务端不再提供二次查看；
5. 被邀请人接受：
   - 若租户内还没有 `auth_user`，先创建待激活账号；
   - 已有平台账号 → 通过平台用户名 + 密码验证后建立关联；仅联系方式相同不能自动关联；
   - 没有平台账号 → 创建 `auth_person` + 关联；
   - 需要管理员批准的租户，关联先为 `PENDING`，批准后 ACTIVE；
   - 激活 `auth_user`；
   - 平台用户名冲突时，要求被邀请人选择新用户名或登录已有平台账号，不能自动覆盖；
6. 邀请 token 绑定租户，不能跨租户使用；
7. 邀请被接受后：关联为 ACTIVE 才签发租户会话；`PENDING` 不签发令牌，只提示等待审批；其余情况引导用户登录并走绑定判定。

### 5.7 关联状态与撤销

| 事件 | 处理 |
|---|---|
| 租户用户被禁用 | 关联保留但不可登录；撤销该用户该租户的会话 |
| 租户用户被删除 | 关联置 `REVOKED`；撤销会话；平台账号保留 |
| 平台账号被禁用 | 关联保留但不可登录；撤销该 person 所有租户会话 |
| 关联被用户/管理员撤销 | 置 `REVOKED`；撤销该租户会话；重新登录时重新走绑定 |
| 关联处于 `PENDING` | 不签发令牌；不新建关联；审批通过后置 `ACTIVE` |
| 租户被暂停 | 保留关联；撤销该租户全部会话；不可进入 |

`auth_person_user`：

```sql
CREATE TABLE auth_person_user (
    id CHAR(32) NOT NULL,
    person_id CHAR(32) NOT NULL,
    tenant_id CHAR(32) NOT NULL,
    user_id CHAR(32) NOT NULL,
    link_status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE', -- PENDING/ACTIVE/REVOKED
    link_source VARCHAR(32) NOT NULL,                  -- INVITE/FIRST_LOGIN/BIND_EXISTING/ADMIN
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

平台账号丢失**不做自助找回，也不新增全局通知表**：由租户管理员联系平台管理员人工重置平台账号。认证/租户事务邮件只覆盖已有业务动作，同步发送，不落投递记录；成功或失败由调用方立即感知。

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
- 事务邮件文案不再写死在代码中，统一由 Thymeleaf 模板渲染：

| 场景 | 模板名（相对模板目录） | 模板来源 |
|---|---|---|
| 邮箱验证码 | `email/notify/verification-code-subject`、`email/notify/verification-code-body` | resources |
| 管理员重置密码 | `email/auth/password-reset-subject`、`email/auth/password-reset-body` | resources |
| 成员邀请 | `email/auth/invitation-subject`、`email/auth/invitation-body` | resources |
| 加入企业欢迎 | `email/auth/joined-tenant-subject`、`email/auth/joined-tenant-body` | resources |

- 模板目录、后缀、编码和缓存由 `nebula.template.*` 配置，默认 `classpath:/templates/`；业务方把自己的目录放在前面即可覆盖内置模板，无需改代码；
- 纯文本模板使用 Thymeleaf TEXT 语法，如 `[(${username})]`、`[(${notify.currentDateTime})]`、`[# th:if="${hasValue}"]...[/]`；HTML 模板使用 `th:text`、`th:if`、`th:href`，变量默认自动转义；
- 控制平面邮件统一发送 HTML 正文，纯文本作为不支持 HTML 客户端的兜底；控制平面 HTML 模板缺失视为配置错误，不静默降级；
- 通知中心模板仍存 `sys_notify_template_variant`，使用同一个渲染器。`EMAIL` 变体可选 `html_content_template`，配置后发送 `multipart/alternative`（纯文本 + HTML）；其他渠道配置 HTML 会被拒绝；
- 模板字段编码只允许 `^[A-Za-z_][A-Za-z0-9_]*$`，且不能使用保留变量 `notify`；旧语法 `${key}` 不再兼容，存量模板必须按 `docs/sql/unreleased/*/05-notify-template-thymeleaf-html.sql` 迁移为 `[(${key})]`；
- 发送事件与失败策略：

| 事件 | 收件人 | 配置来源 | 失败策略 |
|---|---|---|---|
| 租户用户密码重置 | `auth_user.email` | 当前租户 `sys_param` | 通道开启但配置缺失/发送失败 → 回滚重置并返回 `auth.10030` |
| 生成成员邀请（租户管理） | `invitation.email` | 当前租户 `sys_param` | 通道开启但配置缺失/发送失败 → 回滚邀请并返回 `auth.10030` |
| 生成成员邀请（控制平面） | `invitation.email` | `nebula.tenant.email.*` | 配置缺失返回 `auth.10031`，发送失败返回 `auth.10032`，回滚邀请 |
| 接受邀请、加入企业 | `auth_user.email` | 目标租户 `sys_param` | 尽力发送；失败只记日志，不阻断加入 |

- 重置密码邮件正文包含管理员重置后的临时密码（`login.username.reset-default-password`），提示用户登录后立即修改；该密码不写日志；
- 收件人为空、邀请只填手机号、或对应通道为 `none` 时跳过发信，主业务继续；
- 不在 `sys_notify_record` / `sys_site_message` 中记录这些邮件，也不提供投递状态查询；
- 控制平面仍只支持账号 + 密码登录；邀请邮件不改变平台账号绑定规则。

---

## 6. 登录、会话与切换

### 6.1 租户登录

本租户认证仍支持：

- 租户用户名 + 密码（`POST /api/auth/login`）；
- 兼容的平台账号 + 密码（`POST /api/auth/person-login`），必须处于已解析租户上下文；先确认该租户存在 ACTIVE person link，再校验平台用户名 + 密码并签发关联 `auth_user` 租户会话；无 ACTIVE 关联继续返回 `auth.19023`（`PERSON_NOT_IN_TENANT`）。该路由不提供跨租户选择；裸基域或需选择租户时使用已接线的 `/api/auth/unified-login` 与租户选择流程；
- 租户工作手机号 / 邮箱 OTP（`/api/auth/send-phone-code` + `/api/auth/phone-login`；`/api/auth/send-email-code` + `/api/auth/email-login`），只认证本租户 `auth_user`；
- 租户级 OAuth（GitHub/微信等）。

跨租户全局认证使用已接线的 `POST /api/auth/unified-login`（请求 `identifier` + `password`，identifier 按全局 username 认证）及 `/api/auth/person/send-phone-code`、`/person/send-email-code`、`/person/phone-login`、`/person/email-login`（全局 person 联系方式 OTP）。这些路由与上述既有 `auth_user` OTP 完全独立，不接受租户工作联系方式充当 person 登录凭据；须启用多租户模式，OTP 发送依赖对应发送通道。

流程：

1. 解析租户（子域名 / 企业码）；
2. 校验租户状态和登录方式开关；
3. **统一全局认证（已接线，多租户模式）**：可在裸基域/无租户选择的入口使用，不要求先解析某个租户；`/api/auth/unified-login` 接受 `identifier` + `password`，identifier 按全局 username 验证，再解析 ACTIVE 关联。零关联统一通用认证失败；一条关联时在裸基域或目标企业域直接签发会话；多条关联或当前企业域与唯一候选不一致时，返回短时一次性 `selectionTicket` 与最小候选元数据，不签发令牌；
4. **person OTP 认证（已接线，多租户模式）**：校验全局 person 邮箱/手机号 OTP 后复用同一 0/1/多关联流程，仅允许进入已开通且启用相应登录方式的租户；请求带当前租户上下文时，仅校验当前租户 ACTIVE 关联，不符合条件时通用失败且不列出其他租户；
5. 租户账号密码、既有租户 OTP 和租户 OAuth 只认证当前租户 `auth_user`，成功后按 5.2 判定 person 关联；无有效关联返回绑定挑战，不签发令牌；
6. 兼容的 `/api/auth/person-login` 要求当前租户 ACTIVE person link，再验证平台用户名/密码；无 link 保持 `auth.19023`，不得把此兼容接口用于全局租户发现；
7. 租户选择由 `POST /api/auth/tenant-selection/continue` 提交 `selectionTicket` 与 `tenantId`；服务端重验票据候选、关联、租户状态及对应登录方式开关后才签发租户会话。企业域名优先于客户端企业码；跨域续接使用服务端返回的有效主域名 `primaryDomain`，不按企业码猜测域名。代理部署须保留原始企业 Host。成功后在目标租户记录登录审计，使用租户账号标识，不记录个人联系方式。

租户会话的 `UserContextDto` 增加：

```text
sessionType=TENANT,
tenantId, tenantCode, tenantName,
personId,
platformAdmin（绑定的平台账号是超级管理员时为 true）
```

控制平面平台会话的 `UserContextDto`：

```text
sessionType=PLATFORM,
personId, username, nickname, email, phone,
platformAdmin=true,
无 id、无 tenantId、无角色/组织/菜单权限
```

平台会话与租户会话共用同一套不透明令牌缓存和刷新机制，但请求过滤器对 `PLATFORM` 会话只校验 `auth_person` 的状态与 `platform_admin` 标记，不解析租户、不查询 `auth_user`。统一登录返回的 `PLATFORM_SESSION` handoff 使用已接线的兑换 HTTP 路由建立平台会话。

### 6.2 平台账号登录与自助

控制平面提供独立的平台管理员登录入口，**只支持账号 + 密码**：

- 请求 `POST /api/auth/platform-login`，请求体只含 `username` / `password`，不携带 `X-Tenant-Code`；
- 后端按 `auth_person.username` 认证，要求 `status=ACTIVE` 且 `platform_admin=1`；
- 账号不存在或密码错误返回统一凭据错误 `auth.10004`；平台账号被禁用返回 `auth.19012`；账号不是平台管理员返回 `auth.19014`，均不签发令牌；
- 登录失败计数使用独立命名空间 `platform-admin:{username}`，与数据平面的平台账号登录、租户登录互不影响；
- 不接受邮箱验证码或手机验证码登录控制平面；
- 邮箱、手机号只作为全局用户的信息字段展示和找回联系方式，不参与控制平面登录；
- 独立登录入口成功直接签发 `PLATFORM` 会话；数据平面统一登录若返回 handoff ticket，调用已接线的 `/api/auth/platform-login/handoff/exchange` 兑换。`/api/auth/current-user` 返回 `sessionType=PLATFORM`；
- 控制平面令牌与数据平面租户令牌分开存储，互不覆盖。

平台会话刷新复用 `/api/auth/refresh`：会话自身带 `sessionType=PLATFORM`，刷新时重新校验 `auth_person` 仍为 ACTIVE 且仍是平台管理员，然后沿用原登录环境签发新令牌；不查询租户。

数据平面没有平台账号独立登录入口，也没有 person Cookie。平台账号自助接口全部使用租户令牌：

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

多租户模式下 `/profile/info` 提供两个页签：

- 企业个人信息：当前企业内的资料、密码、OAuth 绑定、登录记录；
- 平台个人信息：顶部直接展示完整平台资料，下方按「账号安全」「我的企业」分块排列，包含密码、已关联企业、解除关联、退出所有企业。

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
| `auth.19013` | `TENANT_INVITATION_INVALID` | 邀请无效/过期/已使用 |
| `auth.19014` | `PLATFORM_ADMIN_REQUIRED` | 仅平台管理员可操作（常量名保留，语义为超级管理员） |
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
- 超级管理员可以代配任意租户，审计但不记录 secret 值。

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

#### 7.1.2 单租户与多租户的读取语义

`TenantOAuth2ProviderConfigResolver` 按固定 Provider/渠道解析企业配置，规则如下：

| 部署模式 | 命中记录且 `enabled=true` | 命中记录且 `enabled=false` | 无记录 |
|---|---|---|---|
| 单租户（`nebula.tenant.enabled=false`） | 使用该记录（含解密后的 Secret） | **停用**，不回退 YAML 默认配置 | 返回 `null`，Provider Client 沿用部署级 YAML 默认配置 |
| 多租户（`nebula.tenant.enabled=true`） | 使用当前租户记录 | 停用 | 返回禁用设置，等价「未配置即不可用」 |

- 租户 ID 解析：优先当前 `TenantContext`；单租户下没有上下文（匿名/早期流程）回退 `nebula.tenant.default-tenant-id`；多租户没有上下文返回 `null`，由 Provider Client 沿用 YAML 默认配置；
- **单租户企业配置是生效的**：保存到 `auth_tenant_oauth2_provider` 的凭据会真正接管登录，不再固定读取 YAML；
- 多租户**不继承**其他租户凭据；有上下文但无记录时按平台默认配置规则处理，也不会跨租户兜底；
- 查询与解密始终使用当前租户 ID 与库中存储的 `provider_id`/`channel` 原值构造 `CryptoScope`，不跨租户读取、不打印 Secret。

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
- 其他端点可留空：GitHub 的授权/Token/用户信息地址、微信 Web 的授权/Token 地址留空时沿用 YAML 默认端点；Web 前端承接页留空时沿用 YAML 默认承接页；
- 端点类字段必须是 `http/https` 绝对地址（去首尾空格后校验），非法值返回 `auth.19005` 可读消息；`configJson` 仅在 `wechat + MINI` 下作为手机号接口 URL 校验，其他组合不使用。

#### 7.1.4 前端承接页（仅站内相对路径）

- `frontendCallbackUri`：Web 登录成功后的前端承接页；**只接受站内相对路径**——以 `/` 开头且不能以 `//` 开头（`//host/path` 是协议相对绝对地址，同样跳出站内）；
- 绝对地址（`http/https`、`javascript:` 等任何带协议的写法）在任何入口都不再被接受，直接拒绝：这是唯一的开放重定向防线；
- 判定收敛在共享工具 `OAuth2FrontendCallbackUri`（纯计算，不读上下文、不访问数据库），保存期与运行时共用同一份规则与同一句消息措辞，避免「保存成功、登录 302 才失败」；
- 保存期：`frontendCallbackUri` 非空但不是合法相对路径时返回 `auth.19005` 可读消息，消息内只回显配置值本身；
- 运行时按 `github + WEB` / `wechat + WEB` 解析：企业启用且承接页非空时用企业值；企业未配置或未启用则回退 YAML 默认承接页；企业值非法（绝对地址、`//host`、`javascript:` 等）**不回退**，直接以 GitHub `auth.19107` / 微信 `auth.19213` 的 Provider 配置缺失码报错（沿用既有 Provider 配置码，不新增错误码）；
- YAML 默认承接页不做相对路径强校验：仓库默认值为 `http://localhost:5173/...` 绝对地址，便于本地联调；强校验只作用于企业配置值；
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

| 操作 | 超级管理员 | 租户管理员 |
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
- 前端最终回到租户子域的回调页：登录 GET 回调的 302 承接页在运行时按 7.1.4 解析（企业配置优先、空值或未启用回退 YAML、承接页仅接受站内相对路径，非法值直接拒绝而不会回退 YAML）；
- 微信小程序 `appId` 按租户配置；登录请求带 `appId`，服务端按 `appId` 反查唯一租户，多个命中拒绝并告警。

### 7.4 账号绑定

`auth_oauth2_account` 唯一键：

```text
UNIQUE (tenant_id, provider_config_id, provider_user_id)
```

- 同一第三方账号可以在不同租户分别绑定；
- 同一租户同一 Provider/渠道只有一条配置（唯一键 `(tenant_id, provider_id, channel)`），不同租户各自独立配置；
- 租户 OAuth 登录只签发租户会话，不自动创建/登录平台账号；
- 如果该租户用户未绑定平台账号，仍走绑定挑战。

---

## 8. 管理员与权限边界

### 8.1 角色

| 角色 | 身份 | 权限 |
|---|---|---|
| 超级管理员 | `auth_person.platform_admin=1`；默认账号 `superadmin` | 控制平面登录、租户生命周期、子域名、provider 目录、代配 OAuth |
| 租户管理员 | 租户内 `ADMIN` 角色 | 成员、角色、组织、租户 OAuth、租户登录策略 |
| 普通成员 | 租户内角色 | 按权限码 |

### 8.2 超级管理员排障

- 超级管理员没有跨租户会话、只读令牌或代登录接口；
- 需要进入租户排障时，由租户提供该租户内的账号和密码，平台人员按普通租户用户登录；
- 超级管理员不能获取用户密码、OAuth secret、会话令牌。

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
- 默认租户：`id=0194f3c8b6b77c0d91a7d9af9c7d0100`、`code=default`，是普通租户，拥有自己的用户、角色、组织、菜单、参数和绑定关系。它不再包含超级管理员账号、`SUPERADMIN` 角色或「租户配置」菜单；控制平面邮件使用部署级 `nebula.tenant.email.*`，不读取该租户的短信/邮箱参数；多租户下它仅可作为 `/api/frontend/init` 与 `/api/frontend/brand-assets/{slot}` 在无有效租户域名时的公开品牌兜底，不能作为普通 API 或其他匿名请求的缺上下文回退，也不代表控制平面；
- 新建租户：由 `TenantProvisioningService` 按 12 步步骤表开通（`org-root`/`roles`/`admin-user`/`user-role-org`/`menus`/`permissions`/`entitlements`/`branding`/`domain`/`verify`/`activate`），每步独立事务、幂等、可从第一个非 `SUCCESS` 步骤重试。**身份与授权复制，配置与目录引用**：组织/角色/管理员/菜单/按钮/API/授权物化到租户；字典/参数/通知模板/provider 默认值走平台行继承，开户不复制。管理员默认 `admin / 123456`，创建请求显式传入 `adminUsername`/`adminPassword`/`adminNickname`/`adminEmail` 时覆盖；
- `TenantDataProvisioner` 与 `TenantResourceProvisioner` **已删除**，不存在"从某个租户复制"的路径；`provision_status != ACTIVE` 的租户禁止登录。
- 超级管理员 person：`username=superadmin`、`platform_admin=1`、强密码；只存在于 `auth_person`，不绑定任何租户，也不持有租户角色；
- 默认租户保留内置 `admin` 账号（`ADMIN` 角色、`ROOT` 组织），是普通租户管理员；`admin` 首次登录会进入绑定页，绑定后仍不能登录控制平面；
- 新建租户的模板管理员没有平台账号关联，首次登录仍需按第 5 章完成绑定；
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
- 多租户模式下，普通 API 请求在进入业务层前必须解析出有效的 ACTIVE 租户上下文；缺失、未知、不可用或显式租户选择非法时直接返回租户错误，不得回退默认租户。只有第 3.3 节列出的两个精确公开品牌 GET 路径允许使用配置的默认租户兜底；
- 异步、事件、调度、Feign 必须显式传播，禁止依赖线程继承。

### 10.2 MyBatis

- `TenantLineInnerInterceptor` 必须在 `PaginationInnerInterceptor` 之前，且**单租户也注册**：非当前租户数据与默认租户数据同处租户表，只有追加 `tenant_id = ?` 才能把其他租户数据挡在运行时之外；
- 拦截器的租户 ID 统一由 `TenantIdResolver` 解析：单租户缺上下文回落到 `default-tenant-id`；多租户普通 API 缺上下文仍然失败，不能回落默认租户；第 3.3 节两个精确公开品牌 GET 路径的默认租户兜底只在请求过滤器解析阶段生效；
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
- 网关剥离外部 `X-Tenant-Id`、`X-Tenant-Code`；
- 已认证请求只从令牌取租户；
- 匿名请求只允许 `X-Tenant-Code` 用于选择租户和登录方式；
- 浏览器不发送 `X-Tenant-Id`。

---

## 11. API 表面

### 11.1 当前已接线的认证接口

```text
GET  /api/frontend/init                   Host 或 tenantCode，返回品牌 + 登录配置
GET  /api/frontend/brand-assets/{slot}    固定品牌资源槽位的匿名图片响应
GET  /api/auth/get-auth-config            同上
POST /api/auth/login                      租户账号登录（当前租户 auth_user）
POST /api/auth/person-login               兼容：当前租户内平台账号密码登录（需 ACTIVE link）
POST /api/auth/send-phone-code            当前租户 auth_user 手机 OTP 发送
POST /api/auth/phone-login                当前租户 auth_user 手机 OTP 登录
POST /api/auth/send-email-code            当前租户 auth_user 邮箱 OTP 发送
POST /api/auth/email-login                当前租户 auth_user 邮箱 OTP 登录
POST /api/auth/unified-login               全局账号密码登录，body: identifier + password（多租户模式）
POST /api/auth/tenant-selection/continue   租户选择继续，body: selectionTicket + tenantId（多租户模式）
POST /api/auth/person/send-phone-code      全局 person 手机 OTP 发送，body: phone + purpose
POST /api/auth/person/send-email-code      全局 person 邮箱 OTP 发送，body: email + purpose
POST /api/auth/person/phone-login          全局 person 手机 OTP 登录，body: phone + code（多租户模式）
POST /api/auth/person/email-login          全局 person 邮箱 OTP 登录，body: email + code（多租户模式）
POST /api/auth/platform-login             控制平面独立平台账号密码登录
POST /api/auth/platform-login/handoff/exchange 兑换 handoff，body: ticket（多租户模式）
POST /api/auth/login/binding/complete     完成平台账号绑定并签发租户令牌
POST /api/auth/register                   当前租户自助注册
POST /api/auth/refresh                    续期当前租户
GET  /api/auth/current-user               当前租户用户 + 权限
POST /api/auth/logout                     退出当前租户
GET  /api/auth/oauth2/{provider}/...      租户 OAuth
```

上述统一登录、租户选择、person OTP 与平台 handoff 路由在当前 Controller 和服务实现中已接线；统一认证、selection、person OTP 登录与 handoff 兑换由多租户配置门控。person OTP 发送还需可用的发送通道，selection/handoff 票据需共享 Redis。独立 `/api/auth/person/register` 已延期且没有路由。现有 `/api/auth/person-login` 是有当前租户上下文的兼容接口，保留 `auth.19023` 无关联语义，不得将其描述为统一跨租户登录。既有租户 OTP 端点按 `auth_user` 工作联系方式认证；`/api/auth/person/*` OTP 端点访问全局 person 联系方式。

### 11.1.1 全局认证接口请求字段

以下路由均已接入当前 Controller；统一登录、selection、person OTP 与 handoff 在多租户配置启用时开放：

```text
POST /api/auth/unified-login                   {identifier, password}；identifier 为全局 username
POST /api/auth/tenant-selection/continue       {selectionTicket, tenantId}
POST /api/auth/person/send-phone-code          {phone, purpose}
POST /api/auth/person/send-email-code          {email, purpose}
POST /api/auth/person/phone-login              {phone, code}
POST /api/auth/person/email-login              {email, code}
POST /api/auth/platform-login/handoff/exchange {ticket}
```

person OTP 发送请求的 `purpose` 为 `PERSON_LOGIN` 或 `REGISTER_CONTACT`；`/api/auth/register` 中的 `personalPhone`/`personalEmail` 与对应验证码使用 `REGISTER_CONTACT` 校验。独立全局 person 注册 `/api/auth/person/register` 已延期，不属于现有路由。`POST /api/auth/platform-login` 是现有独立控制平面用户名 + 密码入口，不与数据平面统一登录或 handoff 混为一谈。

`/api/auth/register` 使用 `username`、`password`、可选 `nickname`、`email`、`phone` 创建 `auth_user`；多租户模式还要求 `platformUsername`、`platformDisplayName`、`platformPassword`，可选 `personalPhone` + `personalPhoneCode`、`personalEmail` + `personalEmailCode`。这些 `personal*` 字段只在注册请求内验证并设置新建 `auth_person` 的全局个人联系方式，不能与租户 auth_user OTP 请求里的 `phone`/`email`、`code` 字段混淆或互换。同一事务中新建 person 与 ACTIVE link；不允许根据相同邮箱/手机号关联现有 person。已有 person 只可通过绑定挑战下的显式 `BIND_EXISTING` 平台 username + password 验证关联。不得将这两个用户域的字段互相推导或覆盖。

公开品牌接口只覆盖两个精确的 GET 路径：`/api/frontend/init` 与
`/api/frontend/brand-assets/{slot}`，并按第 3.3 节解析租户。资源接口的 `{slot}` 只能是固定槽位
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
POST /api/auth/tenant/invitations              邀请成员，返回一次性 token 与邀请链接
DELETE /api/auth/tenant/members/{userId}
GET  /api/auth/tenant/person-links
DELETE /api/auth/tenant/person-links/{id}
```

- `GET/PUT /api/auth/tenant/profile` 只读写当前令牌所属租户，不接受客户端传入 `tenantId`；平台会话调用直接返回未授权；
- 读接口要求 `BUTTON:TENANT_PROFILE_QUERY:Allow`，写接口要求 `BUTTON:TENANT_PROFILE_UPDATE:Allow`；`ADMIN` / `SUPER_ADMIN` 始终放行，其他角色需显式授权；
- 可编辑字段：`name`、`shortName`、`logo`、`contactEmail`、`contactPhone`、`website`、`address`、`industry`、`description`、`locale`、`timezone`、`branding`；`branding` 持久化到 `auth_tenant.branding_json`，包含 `loginTitle`、`loginSubtitle`、`themeColor`、`favicon`、`loginBackground` 与登录页页脚 `footerCopyright`、`footerIcp`、`footerContactEmail`、`footerContactPhone`、`footerWebsite`；登录页 Logo 直接复用企业 Logo（`auth_tenant.logo`），不单独配置；页脚字段是唯一会随公开品牌接口下发的租户联系信息，`website` 与 `footerWebsite` 必须为 `http(s)` 绝对地址；
- `code`、`status`、`domains` 由平台维护，接口只读返回；保存后清理 `TENANT_BY_DOMAIN` 下 `code:` 与 `host:` 两类缓存。

### 11.4 控制平面接口（超级管理员）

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
- 超级管理员代登录/模拟登录接口；
- 控制平面使用邮箱/手机号验证码登录。

---

## 12. Web / Control / Mobile / SDK

### 12.1 数据平面 `web/`

- 同一套 SPA 部署在所有租户子域，不承担控制平面职责；
- 租户 token 存本子域 `localStorage`，key 带租户编码；
- 租户登录页支持绑定挑战，展示“设置平台账号”表单；
- 当前兼容平台账号入口 `/api/auth/person-login` 仅在当前租户上下文中验证 ACTIVE link 后签发该租户会话；跨租户统一登录 `/api/auth/unified-login` 和租户选择 continuation 已有 HTTP 路由及服务实现。登录页是否提供全局平台账号登录 UI 是独立的前端交付状态，不应与兼容入口混为一谈；
- 个人详情页 `/profile/info` 在多租户模式下显示「企业个人信息 / 平台个人信息」页签；
- 「系统管理 → 高级配置」(`/system/config/general`) 是租户管理员自助维护运行期配置的唯一入口，页签依次为「企业信息 / 认证 / 审计、通知、前端等参数页签 / 存储」；「高级配置」菜单下另有「国际化文案」(`/system/config/i18n`，component `I18nMessageManagementPage`) 一个独立子页面；
  - 「企业信息」把企业资料、登录页品牌与企业标识合到一块，企业代码、域名、状态只读；保存走 `PUT /api/auth/tenant/profile`，成功后写回品牌 store，布局与登录页品牌即时生效；
  - 「认证」同屏放企业第三方登录（`/api/auth/tenant/oauth2-providers`）与登录/注册策略参数；
  - 「前端」放平台语言参数 `frontend.default-locale` / `frontend.locale-options`（参数中心同源，企业设置里的语言下拉读同一份）；
  - 「存储」放正式内容后端的在线配置与上传策略（`/api/storage/settings`）；
  - 「国际化文案」是 `sys_i18n_message` 的管理入口：双 tab（`FRONTEND` 界面文案 / `BACKEND` 错误消息），按 `scope/locale/module/keyword` 筛选，编辑即新增或覆盖本租户文案，删除即恢复基线；读写走 `GET/PUT/DELETE /api/i18n/messages` 与 `GET /api/i18n/baseline-keys`，保存/删除后本租户覆写缓存整体失效。`common.*` 这类全局 key 覆写会提示「影响全站所有使用处」；
  - 各页签按权限显隐：无 `TENANT_PROFILE_QUERY` 不显示「企业信息」，无 `STORAGE_SETTINGS_QUERY` 不显示「存储」；「国际化文案」的列表接口走接口权限 `FRONTEND_I18N_MESSAGE_QUERY`，保存/删除走按钮权限 `FRONTEND_I18N_MESSAGE_EDIT`；
- 登录页与布局从 `/api/frontend/init` 的 `tenant` 节点读取名称、Logo、登录页标题/欢迎语/背景、主题色、favicon 与登录页页脚（版权、备案号、联系邮箱、联系电话、官网）；未配置时回落到企业名称与默认品牌，页脚只显示版权；图片资源统一使用 `/api/frontend/brand-assets/{slot}?v={version}` 的固定槽位 URL，不把通用 `/api/storage/download` URL 写入公开品牌响应；
- `/api/frontend/init` 与固定品牌资源路径在裸基域或未知租户子域上按第 3.3 节使用 ACTIVE 默认租户兜底；显式无效 `X-Tenant-Code`、非法槽位、缺失或无效资源不触发兜底，分别返回租户错误或真实 HTTP `404`；
- 切换企业菜单只展示已关联租户，点击导航；
- 切换后清空权限/字典/参数/菜单缓存，重建 SSE；
- 页面位置：
  - `web/src/pages/profile/info/**`：租户个人资料与平台账号页签；
  - `web/src/pages/system/config/general/**`：高级配置页（企业信息、认证、存储与参数页签）；
  - `web/src/pages/system/config/general/tenant-settings/**`：企业资料/品牌/企业标识与租户 OAuth 配置；
  - `web/src/pages/tenant-config/tenant-management/**`：默认租户的租户管理（过渡入口）；
  - `web/src/pages/tenant-config/person-management/**`：默认租户的平台用户管理（过渡入口）；
  - `web/src/pages/login/binding.tsx`：平台账号绑定；
- i18n 中英成对新增。

### 12.2 控制平面 `control/`

独立的 Vite + React + TypeScript + Ant Design 工程，部署在独立域名或独立端口：

- 独立登录页，**只提供账号 + 密码**，不展示邮箱/手机号登录、验证码登录或 OAuth 登录；
- 登录使用 `/api/auth/platform-login`，只认证 `auth_person` 平台管理员，不携带租户头；数据平面 `/api/auth/unified-login` + selection-ticket 流程已有可调用 HTTP 路由，但控制平面仍使用独立平台管理员登录；`/api/auth/person-login` 仅在租户上下文内兼容登录，不能用作全局入口；
- 登录成功后调用 `/api/auth/current-user`，`sessionType !== 'PLATFORM'` 或 `platformAdmin !== true` 时立即清空令牌并提示无权登录；
- 本地令牌键为 `nebula-control.access-token` / `nebula-control.refresh-token`，与 `nebula-web.*` 完全隔离；
- 固定导航：概览、企业管理、全局用户；
- 企业管理：列表、创建、编辑、启用/停用、删除、域名、成员邀请；
- 企业编辑可维护企业简称、Logo、对外联系方式、官网、地址、行业、简介、默认语言/时区；控制平面编辑不写租户审计、不通知租户，仅作为排障/交付手段；登录页品牌由租户在数据平面自定义，控制平面只读展示；
- 全局用户：平台账号列表、状态、关联企业明细；
- 页面位置：
  - `control/src/pages/login/index.tsx`：超级管理员登录；
  - `control/src/pages/dashboard/index.tsx`：控制台概览；
  - `control/src/pages/tenants/**`：企业管理、域名、邀请；
  - `control/src/pages/persons/**`：全局用户查询；
- 控制平面不消费租户菜单树，不加载租户业务权限，不提供租户切换。

### 12.3 Mobile

- 没有子域名，租户来源：构建配置、上次选择、企业码输入、二维码/深链；
- 当前兼容 `/api/auth/person-login` 只认证当前租户 ACTIVE link 并签发该租户会话；全局登录、租户选择与平台管理员 handoff 已有 HTTP 路由，但不据此断言 Mobile 客户端已提供相应界面或调用流程。平台管理员 handoff 也不等于复用当前租户令牌；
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

匿名端点白名单应包含 `/api/frontend/init`、`/api/frontend/brand-assets/**`、租户认证 `/api/auth/login`、兼容接口 `/api/auth/person-login`、`/api/auth/send-phone-code`、`/api/auth/phone-login`、`/api/auth/send-email-code`、`/api/auth/email-login`、已接线的 `/api/auth/unified-login`、`/api/auth/tenant-selection/continue`、`/api/auth/person/send-phone-code`、`/api/auth/person/send-email-code`、`/api/auth/person/phone-login`、`/api/auth/person/email-login`、`/api/auth/platform-login`、`/api/auth/platform-login/handoff/exchange`、`/api/auth/login/binding/complete`、现有 `/api/auth/register`、`/api/auth/get-auth-config` 及 OAuth 回调。全局 person 注册 `/api/auth/person/register` 已延期，不属于当前白名单。`/api/auth/account/person/**` 需要租户令牌，不在白名单内；品牌白名单只放行第 3.3 节规定的精确路径与固定资源槽位。控制平面绝不调用租户 `auth_user` OTP 端点或 person 注册端点。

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
| 超级管理员代登录越权 | 不提供代登录接口；排障使用租户账号密码；不能读 secret/密码 |
| 控制平面登录越权 | 登录时只签发 `PLATFORM` 会话；后端平台接口由 `PlatformAdminGuard` 校验 `sessionType=PLATFORM` 且 `platform_admin=true` |
| 控制平面弱登录方式 | 控制平面只允许账号 + 密码，不调用邮箱/手机验证码登录接口 |
| 平台账号越权 | 平台接口要求 `PLATFORM` 会话；租户会话即使绑定 `platform_admin=true` 也被拒绝 |
| XSS 跨租户 | 租户令牌各子域独立；平台账号自助接口同样受租户令牌约束 |
| 登录暴力破解 | IP/设备/账号多维限流；person OTP 每码最多 5 次错误尝试并限流 IP、设备和联系方式；避免永久全局锁定 |
| 验证码跨租户 | key 带 `tenantId` |
| 文件跨租户 | key 前缀、表 `tenant_id`、签名下载绑定租户 |
| 超级管理员滥用 | 审计、不能读 secret/密码；没有跨租户会话 |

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
    binding-ticket-ttl-seconds: 600
    username-min-length: 3
    username-max-length: 32
    password-min-length: 8
    password-max-length: 20
```

- `tenant.enabled=false`：不启用租户解析、租户选择和平台账号绑定；租户拦截器仍然注册，读写统一落到 `default-tenant-id`；平台默认配置仍在 `tenant_id='0'`，不进入业务查询；
- `tenant.enabled=true`：平台账号层随租户模式自动启用，租户登录必须完成平台账号绑定；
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

### 15.1 登录与绑定

| 场景 | 期望 |
|---|---|
| 超级管理员账号 + 密码登录控制平面 | 签发 `PLATFORM` 会话（无 tenantId/userId），`platformAdmin=true` 后进入 |
| 非超级管理员账号 + 密码登录控制平面 | 返回 `auth.19014`，不签发令牌 |
| 超级管理员账号被禁用后登录或刷新 | 返回 `auth.19012`，不签发令牌 |
| 控制平面使用邮箱或手机号 OTP 登录 | 不提供入口；控制平面只使用独立账号密码登录或兑换 PLATFORM_SESSION handoff |
| 控制平面令牌与数据平面令牌 | 使用不同 localStorage key，互不读取/覆盖 |
| 已接线：统一登录使用全局 username + 密码，恰有一个 ACTIVE 关联 | 签发唯一关联租户会话 |
| 已接线：统一登录无 ACTIVE 关联 | 通用认证失败；不返回 `auth.19023` 或 person/关联存在性 |
| 已接线：统一登录有多个 ACTIVE 关联 | 返回受保护的候选元数据和一次性 `selectionTicket`，不签发 token |
| 已接线：使用无效/过期/已消费/不含目标租户的 selectionTicket | 拒绝兑换；不签发令牌，不泄露其他租户 |
| 已接线：person OTP 无租户上下文且多个 ACTIVE link | 返回租户选择票据；不签发 token |
| 已接线：person OTP 带当前租户上下文但 person 无当前租户 ACTIVE link | 通用认证失败，不枚举其他租户 |
| `/api/auth/person-login` 兼容登录且当前租户已有 ACTIVE link | 先确认 link，再校验平台 username/password 并签发关联 `auth_user` 租户会话 |
| `/api/auth/person-login` 无当前租户 ACTIVE link（person 不存在或无关联） | 仍返回兼容语义 `auth.19023`；该接口不做全局选择 |
| 同名平台账号存在时使用租户用户名密码登录 | 仍走 `/api/auth/login` 的租户账号认证，互不影响 |
| 租户用户名密码登录，已有 ACTIVE 关联 | 签发租户令牌 |
| 租户用户名密码登录，无关联 | 返回 `bindingRequired` + `bindingReason=NO_LINK`，不签发令牌 |
| 同名 `auth_person` 已存在但无本租户关联 | `/person-login` 兼容入口返回 `auth.19023`；租户登录进入显式绑定挑战；已接线统一登录按该 person 的其他 ACTIVE link 规则处理，不自动关联 |
| 关联为 `PENDING` | `/person-login` 按无 ACTIVE link 返回 `auth.19023`；租户账号登录返回 `LINK_PENDING` + `pendingApproval=true`，不签发令牌/绑定票据 |
| 关联为 `REVOKED` | `/person-login` 按无 ACTIVE link 返回 `auth.19023`；租户账号登录返回 `LINK_REVOKED`，须重新显式绑定 |
| 关联 ACTIVE 但平台账号被禁用 | `auth.19012`，不签发令牌，不能重新绑定绕过 |
| 租户已有 auth_user 的显式绑定流程创建新 person，平台 username 全局未占用 | 创建 person + ACTIVE 关联，签发令牌 |
| 显式绑定时平台 username 已被占用 | `auth.19009`，不创建、不自动关联 |
| 已有平台账号已关联同租户其他用户 | `auth.19018`，拒绝建立第二条关联 |
| 绑定选择登录已有平台账号 | 服务端校验平台用户名 + 密码后建立关联 |
| 已接线：单租户 `/api/auth/register` | 仅创建当前租户 `auth_user`，不创建 person 或 link |
| 已接线：多租户 `/api/auth/register` person 扩展 | 用 platformUsername/platformDisplayName/platformPassword 创建新 person；可选 personalEmail/personalPhone 各自须以 personalEmailCode/personalPhoneCode 验证（仅此 register 请求；不使用 auth_user OTP 字段）；同事务创建 auth_user 和 ACTIVE link |
| 已接线：租户注册个人联系方式与现有 person 联系方式相同 | 不自动关联、不复制；若违反全局唯一则拒绝注册并回滚 |
| 租户注册 `auth_user.email/phone` 与全局 person 联系方式相同 | 仍为相互独立字段；不自动复制、验证、合并或关联 |
| 已延期的 `/api/auth/person/register` | 当前无路由；不属于当前交付范围 |
| 同一用户名在 A/B 租户 | 两个独立 `auth_user`，各自登录 |
| 同一手机号在 A/B 租户 | 两个独立账号，验证码不跨租户 |
| 租户用户禁用 | 旧令牌失效，refresh 拒绝 |
| 平台账号禁用 | 所有租户不可进入/续期 |
| 租户用户密码重置，邮件通道开启且发送成功 | 密码重置成功并同步发出通知邮件 |
| 租户用户密码重置，邮件通道开启但 SMTP 失败 | 重置回滚，返回 `auth.10030` |
| 生成邀请，填写邮箱且发送成功 | 邀请落库，邮件包含邀请链接和原始 token |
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
| 固定品牌资源槽位 | 仅四个公开槽位可匿名读取；缺失或无效资源返回真实 HTTP `404` |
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
| 单租户无任何记录 | 沿用 YAML 默认配置 |
| 单租户无租户上下文 | 按 `nebula.tenant.default-tenant-id` 查询企业配置 |
| 企业前端承接页为站内相对路径（`/xxx`） | 302 到该相对路径 |
| 企业前端承接页为绝对地址（`http/https`） | 保存期 `auth.19005`、运行时 `auth.19107`/`auth.19213` 拒绝，不发生跳转 |
| 企业前端承接页为 `//host/xxx` 或 `javascript:` 等非法前缀 | 保存期 `auth.19005`、运行时 `auth.19107`/`auth.19213` 拒绝，不发生跳转 |
| 企业未配置前端承接页 | 回退 YAML 默认承接页 |
| 账号绑定流程回调 | `frontendRedirect` 优先，不被登录承接页覆盖 |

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
