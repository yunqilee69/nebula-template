# 多租户使用方式

本文说明如何开启多租户、后端与前端如何接入，以及常用接口和错误码。

## 1. 开启步骤

多租户不是运行时热开关，开启前需要先确认数据库结构已经是多租户版本。

1. 新环境用与后端构建匹配的初始化 SQL 建库并配置[种子管理员凭证](#71-新库种子凭证)；已有库须先评估升级范围，不重跑全量 SQL；
2. 配置 `nebula.tenant.enabled=true`；
3. 配置 `nebula.tenant.base-domains` 与默认租户 ID；控制平面使用独立域名/端口，不依赖 `auth-domain` 配置；
4. 启动应用，确认 `TenantTableRegistry` 启动校验通过；
5. 使用内置平台管理员 `platformadmin` 登录独立的 `control/` 控制平面，在「企业管理」创建业务租户并配置域名；修改初始化凭据后再对外开放；
6. Web 端按子域名部署，移动端配置企业代码入口。

> 版本边界：当前 0.4.0-SNAPSHOT 使用平台层 `tenant_id='0'`，平台配置不是可登录租户。
> `backend/` 示例必须与实际使用的 `nebula-app-starter` 和初始化 SQL 版本保持一致。

最小配置示例：

```yaml
nebula:
  tenant:
    enabled: true
    strict: true
    base-domains:
      - app.example.com
    default-tenant-id: "0194f3c8b6b77c0d91a7d9af9c7d0100"
  person:
    binding-ticket-ttl-seconds: 600
    username-min-length: 3
    username-max-length: 32
```

完整配置项见 [配置说明](./configuration.md)。

## 2. 后端接入

### 2.1 租户表实体

租户表实体继承 `TenantBaseEntity`：

```java
@TableName("biz_order")
public class OrderEntity extends TenantBaseEntity {
    private String orderNo;
    // ...
}
```

- 查询、更新、删除由 MyBatis 拦截器自动追加 `tenant_id = ?`；单租户也生效，条件是默认租户；
- 插入时 `tenant_id` 由 `TenantIdResolver` 显式填充：优先当前请求租户，单租户回退 `nebula.tenant.default-tenant-id`；
- 数据库列没有 DEFAULT，也不允许 `NULL`/空串；
- 没有继承 `TenantBaseEntity` 的租户表实体，实现 `TenantScoped` 并提供 `tenantId` 字段即可；
- 全局表继续继承 `BaseEntity`。

### 2.2 手写 SQL

手写 SQL 必须显式带服务端解析的租户条件，不依赖拦截器是否能改写特定语句。原生 JDBC 不经过 MyBatis 租户插件：

```java
@Select("SELECT * FROM biz_order WHERE tenant_id = #{tenantId} AND id = #{id}")
OrderEntity selectById(@Param("tenantId") String tenantId, @Param("id") String id);
```

### 2.3 跨租户与忽略租户

```java
// 以指定租户身份执行，结束后恢复原上下文
TenantContext.runAs(tenantId, () -> orderDao.list());

// 平台默认配置通过 PlatformConfigStore 读取，不用平台层兜底业务数据
platformConfigStore.read(() -> configDao.list());

// 明确归属默认租户的启动期操作才使用配置的默认租户
TenantContext.runAs(defaultTenantId, () -> jobDao.list());

// 忽略租户过滤，仅用于全局扫描/运维任务，使用后务必恢复
TenantContext.ignore(() -> outboxDao.listPending());
```

规则：

- `runAs` 会保存并恢复旧值，可以嵌套；
- `ignore` 使用深度计数，适合全局表扫描；
- 无租户上下文访问租户表会抛 `tenant.01030001`（`TENANT_CONTEXT_MISSING`）；
- 不要直接把客户端传入的租户 ID 写入 `TenantContext`。

### 2.4 异步、事件与调度

- 使用框架提供的 `NebulaContextTaskExecutor`，它会传播租户、用户和请求上下文；
- 发布领域事件时确保 envelope 带 `tenantId`；消费端由框架恢复租户；
- 定时任务执行前校验租户状态，租户不可用时跳过本次执行；
- 租户停用/恢复需要联动资源时，实现 `TenantStatusListener`。
- 新租户初始化走 `TenantProvisioningService` 的步骤编排，不再使用旧的 `TenantDataProvisioner` SPI。

### 2.5 缓存

- 业务缓存默认按租户隔离，key 自动带 `{tenantId}::` 前缀；
- 会话、票据、OAuth state 等必须在租户上下文建立前读取的缓存，登记到 `nebula.tenant.ignore-caches`；
- 新增全局缓存前先确认其 key 是否已经包含租户信息，避免误隔离或跨租户串数据。

## 3. Web 端接入

### 3.0 全局身份登录（当前实现基线）

此节描述本分支已落地的目标模型及明确边界，不表示跨数据库、网关、设备和多实例的发布验收已经完成。全局身份 `auth_person` 与企业成员 `auth_user`/`auth_person_user` 分开：用户名+密码、已验证的个人邮箱/手机号+验证码是全局认证凭证；租户工作邮箱/手机号是成员资料，不可拿来当全局登录凭证。不会仅凭同值联系方式自动合并身份。

1. 以企业子域打开页面时，后端按可信 Host 锁定企业；单租户部署固定为配置的默认企业。Host/默认企业锁定后，冲突的显式企业代码不得切换目标。
2. 多租户裸 Host 可以留空；用户可显式输入企业代码指定目标。提交全局用户名+密码，或使用已验证个人邮箱/手机号+验证码。个人手机号按 E.164 归一化；无国际区号按 `+86` 处理。
3. 指定企业后只检查该企业的有效成员关联，不会因为在其他企业有成员而自动切换或向客户端列出其他企业。裸 Host 无目标时，若只有一个有效可用关联直接进入；有多个时使用 180 秒有效的一次性选择票据确认企业。
4. 没有可用企业的账号可能得到 `ACCOUNT_ONLY` 结果，但它是受限个人会话，不是企业业务会话。当前 Web 仅显示提示信息，个人资料/凭证 API 不等于已有完整个人账号管理页面。移动端会拒绝保存非企业会话结果；当前没有完整的移动端企业选择和个人账号 UX。
5. 平台 OAuth 是独立作用域；服务端平台配置与企业配置分开解析。Web 的 GitHub/微信第三方登录按作用域分为平台入口和独立企业入口：平台按钮使用平台 OAuth；企业入口仅在目标企业拥有完整启用的 GitHub/微信 `WEB` 配置且系统开关开启时展示，登录请求发送 `scope=ENTERPRISE` 并绑定当前目标企业，配置缺失或停用时不会回退平台配置。企业 OIDC 是已落代码的企业作用域登录方式：仅当目标企业有完整启用的 OIDC 配置且系统开关开启时在登录页展示入口，使用 PKCE/nonce、标准 ID Token 验签与准入组策略；平台作用域不展示也不接受 OIDC。其真实 IdP/隔离端到端验收仍未完成。
6. 控制平面是独立 SPA，仍只接受平台管理员账号+密码。没有从业务 Web 到控制平面的自动会话交接；旧 handoff 片段只清理，不可作为登录方式。

`/login/unified` 是旧页面 URL 的安全重定向，不是另一套表单。旧 `/api/auth/unified-login` 与 `/api/auth/person-login` 已移除；密码登录使用 `/api/auth/login`，全局个人邮箱/手机号 OTP 使用下方四个顶层接口（登录用途为 `PERSON_LOGIN`）。这些路径不认证租户 `auth_user` 本地密码或工作联系方式。旧全局 OAuth 绑定/解绑 API 属于独立接口边界，不能替代当前登录契约。当前登录基线不含跨 Host 自动令牌传递。

### 3.1 识别租户

Web 端按 `window.location.hostname` 判断：

- `<tenant>.<base>`：租户应用；
- 非子域名环境可通过 `VITE_TENANT_CODE` 指定企业代码。

控制平面单独部署，例如 `console.example.com`，不使用租户子域识别或租户令牌。

请求拦截器在需要时发送 `X-Tenant-Code`：

```ts
headers.set('X-Tenant-Code', tenantCode);
```

已登录请求不要发送 `X-Tenant-Id`；租户由令牌决定。

内置 Gateway 仅在 `GET /api/frontend/init`、`GET /api/auth/get-auth-config` 和 `GET /api/auth/tenant-login-entry` 保留 `X-Tenant-Code`，其他路径与方法均移除。匿名登录、验证码和绑定请求仍需经可信 Host 或登录目标字段解析租户；应通过实际部署入口验证，不能假定所有请求都会透传企业码头。

### 3.2 存储令牌

- 每个租户子域使用自己的 `localStorage` 存令牌；
- 不把令牌写到父域 Cookie，避免跨子域读取；
- 切换企业时导航到目标子域，由目标子域决定是否重新登录。

### 3.3 识别登录结果

企业会话才可进入业务页。`TENANT_SELECTION` 必须先由用户确认企业，再用 `POST /api/auth/tenant-selection/continue` 兑换；`ACCOUNT_ONLY`、待审批及要求升级客户端的响应均不能作为企业会话。旧绑定挑战不是新登录的必经流程。

### 3.4 切换企业

使用 `buildTenantUrl` 一类工具拼接目标地址：

```ts
const url = buildTenantUrl({ code: tenant.code });
window.location.assign(url);
```

不调用切换接口，不传令牌。目标 Host 不会自动承接另一个 Host 的当前业务会话；到另一个子域后需按该企业策略重新认证。

## 4. 移动端接入

移动端没有子域名，租户来源优先级：

1. 启动参数 / 深链 / 二维码中的 `tenantCode`；
2. 用户上次选择的企业；
3. 构建配置中的默认企业；
4. 登录页手动输入企业代码（仅多租户或配置未知时可用）。

约定：

- 后端明确 `tenantEnabled=false`（单租户）时登录页不显示企业代码输入框；多租户或配置未知（含 `init` 被 `auth.19001` 拦截、`loginConfig` 缺失）时保留输入框，可由深链 / 二维码带入后留空；
- 深链只接受显式 `?tenantCode=`，统一转小写；
- 当前用户名密码入口将所选企业代码放进请求体的 `tenantCode`，个人 OTP 请求也可按目标租户传入 `tenantCode`；不依赖网关透传 `X-Tenant-Code`；
- 同一时刻只保留一个租户会话；
- 切换企业时先注销当前租户推送，再清理会话并以新企业代码登录；
- 推送设备按租户注册，切换/退出时重注册或注销。

## 5. 常用接口

### 5.1 租户公开接口

```text
GET  /api/frontend/init                    当前租户品牌与启动配置
GET  /api/auth/get-auth-config             读取公开登录配置（可提供 X-Tenant-Code）
POST /api/auth/login                       全局用户名密码登录（可提供 tenantCode）
POST /api/auth/send-phone-code             发送全局个人手机号验证码
POST /api/auth/send-email-code             发送全局个人邮箱验证码
POST /api/auth/phone-login                 全局个人手机号 OTP 登录
POST /api/auth/email-login                 全局个人邮箱 OTP 登录
POST /api/auth/tenant-selection/continue   确认候选企业并兑换会话
POST /api/auth/register                    租户内自助注册
POST /api/auth/refresh                     续期当前租户会话
GET  /api/auth/current-user                当前租户用户与权限
POST /api/auth/logout                      退出当前租户
POST /api/auth/invitations/accept          接受成员邀请
```

### 5.2 平台账号自助

```text
GET    /api/auth/account/person                    当前平台账号
PUT    /api/auth/account/person/profile            修改平台资料
PUT    /api/auth/account/person/password           修改平台密码
GET    /api/auth/account/person/tenants            我的企业
GET    /api/auth/account/person/links              我的绑定关系
DELETE /api/auth/account/person/links/{id}         解绑
POST   /api/auth/account/person/logout-all         退出所有企业
GET    /api/auth/my/tenants                        当前租户内可切换企业
```

### 5.3 租户设置与 OAuth

```text
GET    /api/auth/tenant/settings                   读取当前租户设置
PUT    /api/auth/tenant/settings                   更新当前租户设置
GET    /api/auth/tenant/oauth2-providers           租户 OAuth 配置列表
POST   /api/auth/tenant/oauth2-providers           新增或更新配置
DELETE /api/auth/tenant/oauth2-providers/{id}      删除配置
```

OAuth 配置只有 `POST`（upsert，唯一键 `tenant_id + provider_id + channel`），没有单独的新增/更新接口。

**配置企业第三方登录**

入口：Web 端「系统管理 → 高级配置 → 登录与安全」页签内的第三方登录区块；也可以直接访问 `/tenant/settings/oauth-providers`。

步骤：

1. 新增一条配置，先选 Provider 与渠道：GitHub 只有 Web；微信可选 Web 或小程序（两者凭据独立）；
2. 填写 Client ID / AppID 与 Client Secret / AppSecret，Secret 保存后加密存储，接口只返回「已配置」，不回显明文；
3. Web 渠道填写 OAuth 回调地址，值必须与第三方后台登记的回调地址完全一致；
4. 「前端承接页」只填站内相对路径（以 `/` 开头且不是 `//`，例如 `/login/github-callback`）；绝对地址一律不支持，保存时会被拒绝，留空则沿用部署级默认承接页；
5. 打开「启用」后保存；校验失败会停在弹窗并提示具体字段，不会丢弃已填内容。

字段映射：

| 字段 | 含义与适用渠道 |
| --- | --- |
| `providerId` / `channel` | `github` / `wechat`，`web` / `mini`；服务端归一化为小写 Provider + 大写渠道 |
| `clientId` / `clientSecret` | GitHub Client ID / Client Secret，或微信 AppID / AppSecret；Secret 留空表示保留原值 |
| `redirectUri` | Web 渠道的 OAuth 回调地址；小程序不使用 |
| `scope` | Web 渠道授权范围；微信 Web 启用时必填，GitHub 留空时按默认 `read:user` 授权 |
| `authorizeUrl` / `tokenUrl` | Web 渠道的授权地址与 Token 地址；留空沿用默认端点 |
| `userinfoUrl` | GitHub 的用户信息地址；微信小程序为授权码换会话（`jscode2session`）地址 |
| `tokenUrl`（小程序） | 微信小程序的接口调用凭证（`access_token`）地址 |
| `configJson` | 微信小程序的手机号接口地址；字段名沿用历史命名，只存一个 URL，不是任意 JSON |
| `frontendCallbackUri` | Web 登录成功后的前端承接页，只能是站内相对路径（`/` 开头且非 `//`）；留空沿用默认 |

校验规则：

- Provider、渠道始终必填；启用时还要求 Client ID/AppID、Secret、Web 回调地址、微信 Web 的 Scope、小程序的三个端点齐全；
- 禁用状态可以保存不完整草稿；
- 端点必须是 `http/https` 完整地址；前端承接页只接受站内相对路径，绝对地址（含 `//host/xxx`、`javascript:`）保存时即被拒绝，返回 `auth.19005`；
- `github + mini` 等不支持的组合返回 `auth.19005`，错误信息会列出可用渠道。

新登录链路按发起时明确的 OAuth 作用域选择配置：企业 OAuth 仅使用目标企业拥有的有效配置，缺失或停用时不回退平台或 YAML；平台 OAuth 使用平台层 `tenant_id='0'` 自己的配置，不借用目标企业凭据。单租户固定企业目标，并不合并两个 OAuth 作用域。平台 OAuth 面向普通业务全局账号，不是控制面登录。业务 Web 仅在目标企业配置完整且开关开启时展示对应企业 GitHub/微信入口；平台内置 GitHub/微信按钮仍按平台作用域解析。企业 GitHub/微信与 OIDC 目前都只有自动化测试，真实 OAuth 提供商/IdP、隔离 PostgreSQL/Redis 与浏览器端到端尚未验收。

### 5.4 平台管理

```text
POST   /api/auth/platform-login                   平台管理员密码登录，签发 PLATFORM 会话
GET    /api/auth/tenants                           分页查询租户
POST   /api/auth/tenants                           创建租户
PUT    /api/auth/tenants/{id}                      更新租户
PUT    /api/auth/tenants/{id}/status               更新租户状态
DELETE /api/auth/tenants/{id}                      删除租户
GET    /api/auth/tenants/{id}/domains              租户域名列表
POST   /api/auth/tenants/{id}/domains              新增租户域名
POST   /api/auth/tenants/{id}/invitations          创建成员邀请
GET    /api/auth/tenants/{id}/invitations          邀请列表
GET    /api/auth/persons                           分页查询平台账号
```

管理接口要求 `PLATFORM` 会话且账号具有平台管理员标记，不要求绑定默认租户；普通租户令牌不能调用。

## 6. 错误码

客户端按 `ApiResult.code` 的完整字符串分支，不使用数字段或已翻译的 `message`。

| 完整错误码 | 常量 | 含义 |
| --- | --- | --- |
| `tenant.01030001` | `TENANT_CONTEXT_MISSING` | 租户上下文未设置 |
| `auth.19001` | `TENANT_REQUIRED` | 未指定租户 |
| `auth.19002` | `TENANT_NOT_FOUND` | 租户不存在 |
| `auth.19003` | `TENANT_DISABLED` | 租户已暂停或过期 |
| `auth.19004` | `TENANT_LOGIN_METHOD_DISABLED` | 当前租户未启用该登录方式 |
| `auth.19005` | `TENANT_OAUTH2_PROVIDER_NOT_CONFIGURED` | 当前租户未配置该 OAuth provider，或配置非法（不支持的 Provider/渠道、URL/前端承接页非站内相对路径、启用但必填缺失） |
| `auth.19006` | `TENANT_MISMATCH` | 令牌租户与请求租户不一致 |
| `auth.19007` | `PERSON_BINDING_REQUIRED` | 需要完成平台账号绑定 |
| `auth.19008` | `BINDING_TICKET_INVALID` | 绑定票据无效或已过期 |
| `auth.19009` | `PERSON_USERNAME_TAKEN` | 平台用户名已存在 |
| `auth.19010` | `PERSON_USERNAME_INVALID` | 平台用户名格式不合法 |
| `auth.19011` | `TENANT_USER_DISABLED` | 租户用户已禁用 |
| `auth.19012` | `PERSON_DISABLED` | 平台账号已禁用 |
| `auth.19013` | `TENANT_INVITATION_INVALID` | 邀请无效或已过期 |
| `auth.19014` | `PLATFORM_ADMIN_REQUIRED` | 仅平台管理员或租户管理员可操作 |
| `auth.19016` | `TENANT_SUBDOMAIN_RESERVED` | 租户子域名保留或不可用 |
| `auth.19018` | `PERSON_ALREADY_BOUND` | 该平台账号已关联本租户的其他用户 |
| `auth.19022` | `DEFAULT_TENANT_PROTECTED` | 默认租户不能暂停或删除 |
| `auth.19023` | `PERSON_NOT_IN_TENANT` | 平台账号未有效关联当前租户 |
| `auth.19026` | `TENANT_PROVISION_INCOMPLETE` | 租户开通未完成，不能登录 |
| `auth.19032` | `TENANT_INVITATION_CONFLICT` | 当前平台账号已是该企业成员，不能再次接受邀请 |
| `auth.19033` | `TENANT_INVITATION_PARAM_INVALID` | 邀请参数不合法 |
| `auth.19034` | `TENANT_INVITATION_GLOBAL_ACCOUNT_REQUIRED` | 请使用全局账号登录后接受邀请 |
| `auth.19035` | `TENANT_LOGIN_ENTRY_UNAVAILABLE` | 企业未配置可用的登录域名，无法跳转企业专属登录页 |

## 7. 上线检查清单

- [ ] 数据库已按多租户结构初始化，`auth_tenant`、`auth_person`、`auth_person_user` 等表存在
- [ ] 默认租户与平台层 `'0'` 初始化数据正确，默认租户 ID 与配置一致
- [ ] 初始化数据使用平台层 `tenant_id='0'`，配置与环境变量不包含已废弃的平台租户键
- [ ] `nebula.tenant.enabled=true` 且 `base-domains` 与证书域名匹配
- [ ] 启动日志中没有未分类表告警，`strict=true` 时启动成功
- [ ] 独立控制平面可用 `platformadmin` 登录；默认租户令牌不能调用平台管理接口
- [ ] 租户子域在代理链路中正确解析；使用企业码的客户端已通过实际入口验证
- [ ] 新租户可通过明确提供的首管凭证开通，管理员可用该全局账号进入相应企业
- [ ] 租户停用后会话失效；共享调度仍运行，但该租户的执行记录为 `SKIPPED`
- [ ] 文件上传、下载、内容复用在租户之间不串数据
- [ ] 企业与平台 OAuth 各用本作用域的配置；禁用或缺失时不借用其他作用域凭据，前端承接页仅允许站内相对路径
- [ ] 移动端企业码深链、切换企业、推送注销流程验证通过

### 7.1 新库种子凭证

MySQL/PostgreSQL 初始化 SQL 创建两个已激活的管理员账号，初始密码均为 `12345678`（`auth_person.password` 只存 BCrypt 哈希，`credentials_activated=1`）：

- `admin`：`platform_admin=0`，通过默认企业 `admin` 的 `ACTIVE` 成员关联（已写 `verified_at`）登录默认租户数据平面，不能登录控制平面；
- `platformadmin`：`platform_admin=1`，没有任何 `auth_user` / `auth_person_user` 关联，只能登录控制平面；单租户模式下没有租户数据可见性，也不出现在租户用户列表。

不需要通过环境变量注入初始凭证；重复执行初始化 SQL 不会覆盖已有凭证。部署完成后应尽快修改默认密码。新租户仍通过受控邀请/首管认领开通，不会生成共享默认凭证。

### 7.2 全局身份登录部署与验收边界

本次仅在用户明确授权下清空并全新初始化本地 PostgreSQL 目标库（不是 MySQL、存量迁移或生产库重建），完成了单实例首次启动和受控 bootstrap 验证；没有面向此改造的存量身份、绑定或会话迁移方案。不要在已有库重跑初始化 SQL，重建空库后必须同步清理对应 Redis 缓存。上线前仍需在隔离空库演练 MySQL/PostgreSQL 双方言初始化和首管登录；切换时停止旧入口并配套部署服务和客户端；若需回退，整体恢复旧环境，不在新库上启动旧服务。生产库重建需另行授权。

- 企业选择票据依赖共享 Redis；新找回服务的证明也依赖 Redis。OAuth 状态另有单实例 Caffeine 和 Redis 路径，多实例模式要求 Redis。按实际配置核对节点间状态、并发消费及刷新/撤销；本次未证明缓存模式和多实例行为。
- 实际 Gateway 仅在三个精确匿名发现 GET 路径保留 `X-Tenant-Code`，登录、验证码和 OAuth 请求须核对显式目标字段与可信企业 Host；通过真实代理链路验证，不能以本地 Vite 代理替代。网关入口必须对转发 Host 和外部请求头有明确的信任边界。
- 用正式对应渠道的测试 App 和账号验证 GitHub/微信授权及回调，并验证真实 SMTP/SMS 和目标移动设备。当前没有真实 IdP、网关、设备或双方言数据库的完整验收记录。

具体发布门槛见仓库中的《全局账号登录与 OAuth2：测试及验收计划》。未执行的门槛不能标记通过。新账号认领/绑定、邀请和首次设密的完整客户端流程仍不是本分支已验收的完整能力；企业 OIDC 已有代码和模拟协议/组件测试，但尚无真实 IdP 或隔离 PostgreSQL/Redis 端到端记录，不能算发布交付。

## 8. 相关文档

- [模块总览](./overview.md)
- [设计与实现](./design-and-implementation.md)
- [业务功能](./business-capabilities.md)
- [配置说明](./configuration.md)
- [建表与数据模型](./ddl.md)
