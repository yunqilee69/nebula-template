# 多租户使用方式

本文说明如何开启多租户、后端与前端如何接入，以及常用接口和错误码。

## 1. 开启步骤

多租户不是运行时热开关，开启前需要先确认数据库结构已经是多租户版本。

1. 新环境用与后端构建匹配的初始化 SQL 建库；已有数据按[版本升级说明](./configuration.md#5-sql-文件)处理，不重跑全量 SQL；
2. 配置 `nebula.tenant.enabled=true`；
3. 配置 `nebula.tenant.base-domains` 与默认租户 ID；控制平面使用独立域名/端口，不依赖 `auth-domain` 配置；
4. 启动应用，确认 `TenantTableRegistry` 启动校验通过；
5. 使用 `superadmin` 登录独立的 `control/` 控制平面，在「企业管理」创建业务租户并配置域名；修改初始化凭据后再对外开放；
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

### 3.0 登录时的租户选择与多租户账号

从企业入口登录时，先确定租户，再选择登录方式：

1. Web 通过 Host 子域名确定租户；移动端通过企业码、深链或上次选择确定租户；匿名请求也可由受控入口传递 `X-Tenant-Code`。
2. 服务端在该租户上下文中读取登录配置并执行用户名/手机/邮箱/OAuth 登录；用户名、手机和邮箱首先定位当前租户的 `auth_user`，不会用全局 `person` 反向推断租户，也不会从一个租户推断另一个租户。
3. 多租户开启时，租户用户首次成功认证后要完成平台账号绑定；已存在的平台账号必须由用户显式输入平台账号凭据确认，不能仅凭相同邮箱或手机号自动合并。
4. 绑定关系为当前租户用户与平台账号的一条关系。同一平台账号可在其他租户重复完成绑定，但每个租户都单独检查关联状态、审批状态和用户状态。
5. 绑定完成且为 `ACTIVE` 后，服务端才签发带当前 `tenantId` 的租户 access/refresh token。`PENDING` 只返回等待审批，不签发令牌。

平台账号登录接口 `/api/auth/person-login` 也不是租户选择器：它只能在已经解析出的当前租户中查找 ACTIVE 关联，不触发绑定挑战。平台账号未加入当前租户时返回 `auth.19023`（`PERSON_NOT_IN_TENANT`）；平台账号或关联的租户用户被禁用时分别返回对应禁用错误。需要进入另一个企业时，应打开另一个企业子域或重新选择企业代码，而不是把当前租户 ID 放到请求头中覆盖令牌。

未选择企业时，可从 Web 的 `/login/unified` 使用全局用户名和密码，或使用已验证的全局邮箱/手机号验证码。只有一个可用企业时直接建立租户会话；有多个时先选择企业，再用 180 秒有效、一次性的选择票据换取会话。企业入口使用全局联系方式验证码登录时，只能进入当前企业。全局手机号按 E.164 存储；使用非中国大陆号码时请显式输入 `+` 和国际区号，未带区号的号码按 `+86` 处理。

平台管理员使用统一用户名密码登录时，浏览器会转到配置的独立控制台。点击「继续进入控制台」可在 30 秒内兑换一次性交接票据；过期后可重新发起统一登录，或直接使用控制台的账号密码登录。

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

内置 Gateway 默认移除 `X-Tenant-Code`，因此应通过实际部署入口验证匿名登录、验证码和绑定请求能否解析到目标租户。无法使用子域的客户端需要可识别企业码的入口，不能假定网关会透传该头。

### 3.2 存储令牌

- 每个租户子域使用自己的 `localStorage` 存令牌；
- 不把令牌写到父域 Cookie，避免跨子域读取；
- 切换企业时导航到目标子域，由目标子域决定是否重新登录。

### 3.3 处理绑定挑战

登录响应满足 `bindingRequired && bindingReason` 时，跳转绑定页并保存挑战信息（建议放 `sessionStorage`，只保存票据与预填资料，不保存密码）：

```ts
if (result.bindingRequired && result.bindingReason) {
  saveBindingChallenge(result);
  navigate('/login/binding');
}
```

绑定页调用：

- `POST /api/auth/login/binding/complete` 完成绑定并换取租户令牌。

`pendingApproval=true` 时只展示等待审批，不跳转业务页。

### 3.4 切换企业

使用 `buildTenantUrl` 一类工具拼接目标地址：

```ts
const url = buildTenantUrl({ code: tenant.code });
window.location.assign(url);
```

不调用切换接口，不传令牌。

## 4. 移动端接入

移动端没有子域名，租户来源优先级：

1. 启动参数 / 深链 / 二维码中的 `tenantCode`；
2. 用户上次选择的企业；
3. 构建配置中的默认企业；
4. 登录页手动输入企业代码（仅多租户或配置未知时可用）。

约定：

- 后端明确 `tenantEnabled=false`（单租户）时登录页不显示企业代码输入框；多租户或配置未知（含 `init` 被 `auth.19001` 拦截、`loginConfig` 缺失）时保留输入框，可由深链 / 二维码带入后留空；
- 深链只接受显式 `?tenantCode=`，统一转小写；
- 请求头发送 `X-Tenant-Code`；
- 同一时刻只保留一个租户会话；
- 切换企业时先注销当前租户推送，再清理会话并以新企业代码登录；
- 推送设备按租户注册，切换/退出时重注册或注销。

## 5. 常用接口

### 5.1 租户公开接口

```text
GET  /api/frontend/init                    当前租户品牌与启动配置
GET  /api/auth/get-auth-config             当前租户登录方式开关
POST /api/auth/login                       租户登录
POST /api/auth/person-login                用已有平台账号登录当前租户（必须已关联）
POST /api/auth/login/binding/complete      完成绑定并签发租户令牌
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

生效范围：

- 多租户：优先使用本租户配置；本租户没有记录时可继承平台层 `tenant_id='0'` 的默认配置，
  但本租户明确停用时不继承；平台层不是可登录的系统租户，也不是其他租户凭据；
- 单租户：优先使用默认租户记录，明确停用不回退；无租户记录时先查平台默认，未启用的平台默认不阻止回退部署级 YAML。

### 5.4 平台管理

```text
POST   /api/auth/platform-login                   超级管理员密码登录，签发 PLATFORM 会话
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

## 7. 上线检查清单

- [ ] 数据库已按多租户结构初始化，`auth_tenant`、`auth_person`、`auth_person_user` 等表存在
- [ ] 默认租户与平台层 `'0'` 初始化数据正确，默认租户 ID 与配置一致
- [ ] 初始化数据使用平台层 `tenant_id='0'`，配置与环境变量不包含已废弃的平台租户键
- [ ] `nebula.tenant.enabled=true` 且 `base-domains` 与证书域名匹配
- [ ] 启动日志中没有未分类表告警，`strict=true` 时启动成功
- [ ] 独立控制平面可用 `superadmin` 登录；默认租户令牌不能调用平台管理接口
- [ ] 租户子域在代理链路中正确解析；使用企业码的客户端已通过实际入口验证
- [ ] 新租户创建后，管理员可以登录并完成平台账号绑定
- [ ] 租户停用后会话失效；共享调度仍运行，但该租户的执行记录为 `SKIPPED`
- [ ] 文件上传、下载、内容复用在租户之间不串数据
- [ ] 企业 OAuth 配置：启用的组合凭据完整，前端承接页为站内相对路径（绝对地址被拒绝）；单租户下停用记录不再回落 YAML
- [ ] 移动端企业码深链、切换企业、推送注销流程验证通过

## 8. 相关文档

- [模块总览](./overview.md)
- [设计与实现](./design-and-implementation.md)
- [业务功能](./business-capabilities.md)
- [配置说明](./configuration.md)
- [建表与数据模型](./ddl.md)
