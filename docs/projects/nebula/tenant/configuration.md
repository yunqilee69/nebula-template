# 多租户配置说明

## 1. 配置总览

多租户相关配置包括：

- `nebula.tenant.*`：租户开关、域名解析、表/缓存分类；
- `nebula.person.*`：平台账号绑定票据与用户名校验。
- `nebula.web.trusted-proxy-cidrs`：服务端识别转发客户端 IP 时允许信任的代理网段。
- `VITE_CONTROL_PLANE_URL`：数据平面 Web 构建时使用的控制台入口（完整 HTTPS URL，本地开发允许回环地址的 HTTP）。

```yaml
nebula:
  tenant:
    enabled: true
    strict: true
    header: X-Tenant-Id
    code-header: X-Tenant-Code
    default-tenant-id: "0194f3c8b6b77c0d91a7d9af9c7d0100"
    base-domains:
      - app.example.com
    reserved-subdomains:
      - www
      - admin
      - auth
      - login
      - static
      - docs
      - status
      - api
      - gateway
  person:
    binding-ticket-ttl-seconds: 600
    username-min-length: 3
    username-max-length: 32
```

### 1.1 可信反向代理客户端 IP

登录及验证码 IP 限流仅在应用能识别可信客户端地址时有效。默认空列表表示忽略所有转发 IP 头，直接使用
socket 对端地址。仅将实际入口代理的 CIDR 加入列表；入口代理须覆盖用户自带的 `X-Forwarded-For` 并按连接
地址生成可信链，应用网络访问也应限制为代理来源。详见[配置规范中的反向代理配置](../../../spec/10-config.md#56-反向代理客户端-ip-配置)。

```yaml
nebula:
  web:
    trusted-proxy-cidrs:
      - 10.20.0.0/16
```

## 2. `nebula.tenant.*`

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `enabled` | `false` | 是否启用多租户；关闭时不启用租户解析、租户选择和平台账号绑定，但租户拦截器仍然生效 |
| `strict` | `true` | 启动时校验所有 MyBatis 实体表已分类；多租户下未分类直接启动失败，单租户下只汇总提示 |
| `header` | `X-Tenant-Id` | 内部请求传播的租户 ID 头，仅用于可信内网 |
| `code-header` | `X-Tenant-Code` | 匿名请求选择租户的编码头 |
| `default-tenant-id` | `0194f3c8b6b77c0d91a7d9af9c7d0100` | 默认租户 ID；单租户下所有请求与写入都归属该租户，多租户下用于启动期和平台级操作 |
| `base-domains` | 空 | 允许的租户基础域列表，用于 Host 子域名解析 |
| `entry-url-template` | 未配置 | 邀请等邮件中的企业入口；支持 `{code}` 和 `{domain}`，留空时根据主域名或基础域拼装 |
| `entry-scheme` / `entry-port` | `https` / 协议默认端口 | 未配置入口模板时使用 |
| `email.*` | `provider=builtin-smtp` | 控制平面邮件，独立于租户 SMTP；可设 `provider=none` 关闭 |
| `reserved-subdomains` | 内置 9 个 | 保留子域，不能分配给租户 |
| `ignore-tables` | 空 | 额外按全局表处理的表名 |
| `tenant-tables` | 空 | 没有实体类的租户表扩展清单；有实体的表通过实现 `TenantScoped` 自动识别 |
| `ignore-caches` | 内置列表 | 额外按全局缓存处理的缓存名，不参与租户前缀 |

### 2.1 `enabled`

- `false`：不启用租户解析、强制绑定或租户缓存前缀；普通租户表访问仍由租户拦截器限定在默认租户，不混入平台配置行。
- `true`：启用完整链路；平台账号层自动启用，租户登录必须完成绑定；缺少租户上下文的后台写入直接失败，不回退默认租户。

这是部署级开关，不是运行时热切换开关。数据库结构必须先按多租户版本初始化。

### 2.2 `strict`

- `true`：多租户启动时通过 `TenantTableRegistry.validate()` 检查所有已注册实体表；发现未分类表直接抛异常，阻止启动。
- `false`：多租户下未分类表按全局表处理并汇总输出一条 WARN。
- 单租户下两种取值都不会阻止启动，未分类表按全局表放行，只汇总提示一次；开启 `enabled=true` 前必须完成分类。

生产环境建议保持 `true`，避免新表漏加租户条件导致数据串租户。临时接入历史表时可以用 `ignore-tables` 显式登记为全局表。

### 2.3 `base-domains`

用于判断 Host 是否是租户子域名：

- 只接受**一层**子域名，例如 `acme.app.example.com`；
- `app.example.com` 本身不是租户；
- `a.b.app.example.com` 不是租户；
- 不在列表中的域名不解析为租户。

通常配置一个基础域，配合通配证书 `*.app.example.com`。

### 2.4 `default-tenant-id`

- 必填；单租户模式下所有请求、后台任务和写入都由 `TenantIdResolver` 解析到该值；
- 数据库的 `tenant_id` 列没有 DEFAULT，值只来自租户上下文或该配置；
- 启动时校验该 ID 对应的 `auth_tenant` 行存在且状态为 `ACTIVE`；
- 多租户模式下用于启动期、平台级操作和显式 `TenantContext.runAs(defaultTenantId)`，普通请求仍以会话/域名租户为准；
- 新建租户的模板来自代码内置模板与 `auth_tenant_template`；平台默认配置在 `tenant_id='0'`；
- 控制平面会话不绑定租户，`PlatformAdminGuard` 不比较默认租户 ID；
- 默认租户不能暂停、不能删除（`auth.19022`）。

### 2.5 平台层 `'0'`

平台默认配置不属于任何租户，统一写在 `tenant_id='0'`（`TenantScopes.PLATFORM`）：

- 只存配置类数据：字典、参数、任务定义、通知模板、登录 provider 目录；
- 不是 `auth_tenant` 行，不分配域名，不能登录；
- 读写必须走 `PlatformConfigStore`（内部是 `TenantContext.runAsPlatform`），数据平面接口不得写入平台行；
- 租户侧看到的是「平台行 + 本租户覆盖」的合并结果，恢复默认就是删掉覆盖行。

#### 2.5.1 平台作用域的版本边界

当前版本统一使用 `tenant_id='0'` 表示平台配置作用域，通过 `TenantScopes.PLATFORM` /
`PlatformConfigStore` 访问；它不是 `auth_tenant`，不能登录，也不能作为 `default-tenant-id`。
应用配置、环境变量和示例工程均不再提供旧的平台租户配置键。backend 示例必须与发布的
starter 和初始化 SQL 成套升级，不能混用不同版本的数据库契约。

### 2.6 `ignore-tables`

用于把额外的表按全局表处理，不参与自动租户过滤。适用于：

- 确实没有 `tenant_id` 的全局配置表；
- 第三方/框架表；
- 迁移期间的临时表。

不要把租户表误登记到 `ignore-tables`，否则会绕开自动隔离。

### 2.7 `ignore-caches`

默认全局缓存包括：

```text
authSessionCache
bindingTicketCache
oauth2LoginStateCache
oauth2BindStateCache
loginFailCountCache
loginLockCache
phoneVerificationCodeCache
emailVerificationCodeCache
phoneSendTimestampCache
emailSendTimestampCache
forgotPasswordCodeCache
forgotPasswordSendTimestampCache
forgotPasswordChangeTokenCache
tenantByDomainCache
personBindCodeCache
personBindCodeSendTimestampCache
```

这些缓存可能在租户上下文建立前读取，或管理全局身份，需要保持全局命名空间。显式配置 `ignore-caches` 会替换列表而不是追加；自定义时须保留仍在使用的默认项，不要把普通业务缓存加进去。

## 3. `nebula.person.*`

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `binding-ticket-ttl-seconds` | `600` | 绑定票据有效期，单位秒 |
| `username-min-length` | `3` | 平台用户名最小长度 |
| `username-max-length` | `32` | 平台用户名最大长度 |
| `password-min-length` / `password-max-length` | `8` / `20` | 平台密码长度范围，与租户登录密码策略独立 |

平台账号层不单独开关，随 `nebula.tenant.enabled=true` 自动启用。

## 4. 初始化数据

初始化 SQL 中有一个受保护的真实租户，平台默认配置不占租户行：

| 标识 | ID | 编码 | 说明 |
| --- | --- | --- | --- |
| 默认租户 | `0194f3c8b6b77c0d91a7d9af9c7d0100` | `default` | 第一个真实租户；单租户模式下所有请求都归属这里 |
| 平台层 | `'0'` | 无 | `TenantScopes.PLATFORM`，只存平台默认配置，不是 `auth_tenant` 行 |

默认租户包含：

- 管理员账号 `admin`；
- `ADMIN` 角色、`ROOT` 组织；
- user-role、user-org 关联；
- 菜单、按钮、API 目录与 `ADMIN` 授权；

默认租户的内置管理员 `admin` 对应的全局 person 设置 `auth_person.platform_admin=0`，只能登录默认租户数据平面。平台管理员 `platformadmin` 的 `auth_person.platform_admin=1`，不绑定任何租户（没有 `auth_user` / `auth_person_user` 关联），只能通过控制平面登录；单租户模式下它没有租户数据可见性，也不出现在租户用户列表。

新建租户按代码内置模板与 `auth_tenant_template` 开通，不复制任何现有租户。创建租户时请显式指定管理员密码，避免使用内置开发默认值；可通过 `adminUsername` / `adminPassword` / `adminNickname` / `adminEmail` 覆盖模板资料。

## 5. SQL 文件

| 文件 | 说明 |
| --- | --- |
| `docs/sql/init/postgresql/01-init-structure.sql` | PostgreSQL 表结构（默认方言，含租户字段与新增表） |
| `docs/sql/init/postgresql/02-init-data.sql` | PostgreSQL 初始化数据（默认租户、平台层 `'0'`、平台管理员等） |
| `docs/sql/init/mysql/01-init-structure.sql` | MySQL 表结构（可选方言） |
| `docs/sql/init/mysql/02-init-data.sql` | MySQL 初始化数据（可选方言） |

全量 SQL 只用于新库。存量库按目标发布版的版本目录执行增量脚本，不能重跑全量初始化，也不能把 `unreleased` 当作生产升级包。

当前 `0.4.0-SNAPSHOT` 主线的 MySQL / PostgreSQL 开发脚本 `14-saas-platform-config.sql`、`15-saas-platform-data-migration.sql`、`16-auth-person-contact-identifiers.sql` 和 `99-verify-saas-platform.sql` 分别用于结构准备、数据迁移、新增全局联系方式列及唯一约束、以及结果校验。`15` 会移动部分 `__system__` 配置行并物理删除旧租户等数据；它使用固定 ID，不涵盖任意自定义旧系统租户 ID。`16` 不回填或自动验证既有联系方式。上线前须按目标版本说明停写、备份并在副本演练。

参数密文迁移不同于 SQL 改 `tenant_id`：当前源码包含 `PlatformParamScopeMigrationRunner`（启动时处理平台行）和 `param.encrypt.scope-migrate`（需显式执行，按 ACTIVE 租户分发）。它们把旧 AAD `paramKey` 改为 `tenantId:paramKey`；需保留可解密旧值的密钥并检查迁移失败项。SQL 执行、应用启动或其他分支有同名脚本，都不能证明目标构建已完成重加密。

## 6. 配置与部署建议

- **域名与证书**：为租户子域准备 `*.app.example.com` 通配 DNS 与证书；控制平面用自己的域名或端口；
- **统一登录**：单实例也须配置 Redis；多实例须共用 Redis，以共享登录限流、验证码和一次性交接票据。邮箱验证码使用 `nebula.tenant.email.*`；手机号验证码需要可用的全局短信发送通道。控制台交接使用 `VITE_CONTROL_PLANE_URL`；未配置时仍可从控制台独立登录；
- **默认租户**：`default-tenant-id` 必须与初始化 SQL 一致；启动时会校验该租户存在且为 `ACTIVE`，不一致直接启动失败；
- **网关**：外部请求不要透传 `X-Tenant-Id`。仓库内置 Gateway 始终移除 `X-Tenant-Id`，仅为
  `GET /api/frontend/init`、`GET /api/auth/get-auth-config`、`GET /api/auth/tenant-login-entry`
  保留 `X-Tenant-Code`；其他路径和方法（含品牌资源）均删除该头。确保部署实际使用这套
  精确路径策略，并验证租户子域的 Host 正确到达 Auth；
- **反向代理**：确保 Host 正确传递，且只信任可信代理的 `Host` / `X-Forwarded-Host`；
- **监控**：关注 `TENANT_CONTEXT_MISSING`、租户解析失败、未分类表 WARN、绑定失败率；
- **备份**：删除租户是软删除，但域名会禁用、关联会撤销；恢复需要单独处理。

## 7. 相关文档

- [模块总览](./overview.md)
- [设计与实现](./design-and-implementation.md)
- [使用方式](./usage-guide.md)
- [建表与数据模型](./ddl.md)
