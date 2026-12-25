# 全局账号与业务认证规范（新库契约）

本规范是[多租户规范](./12-multitenancy.md)中全局身份和认证的规范性来源，适用于全新初始化的目标 schema。未发布及实现接线状态不构成部署或验收证据；初始化目标库，不迁移旧的租户本地凭证、绑定或会话。旧行为与本规范冲突时，以本规范为准，但客户端、服务端、SQL 和配置须同版本部署。

## 身份、权限与持久化

- `auth_person` 是跨企业身份主体，存全局唯一用户名、可空 `password`、全局启停状态、与账号启停独立的 `credentials_activated`，以及经本系统验证的个人联系方式。未激活目录记录可供成员归属和展示用户名投影，但不能登录、找回、充当已激活账号或作为联系方式归属证明。
- `auth_user` 只表示一个企业成员，保存成员资料、状态、角色/组织关系及租户工作联系方式。它不拥有全局用户名或密码。兼容 DTO 的 `username` 只能从当前企业有效关联投影；工作邮箱/手机不用于认证、找回、校验所有权、合并或自动关联。
- `auth_person_user` 对 `(person_id, tenant_id)` 和 `(tenant_id, user_id)` 分别唯一。认领保留 `user_id`、企业、角色、组织及业务外键；冲突、已激活目标或另有关联不能自动覆盖、合并、转移或丢弃。
- 平台外部身份键为 `(namespace_type, namespace_id, external_subject)`；企业键另含 `(tenant_id, provider_config_id)`。键非空、精确匹配。GitHub 使用可信 GitHub 来源和稳定 ID；微信使用 AppID + openid，不用 unionid 取代；OIDC 使用经过校验的 issuer + sub。昵称、登录名、邮箱/电话等第三方资料不构成匹配或联系方式验证。仅轮换同一身份命名空间的 secret 可保留绑定；AppID、issuer 或主体身份范围改变须显式处理，不得静默复用。

## 登录目标、会话与结果

- 裸域统一登录页的匿名企业发现仅允许精确 GET `/api/frontend/init` 和 `/api/auth/tenant-login-entry` 接收受控 `X-Tenant-Code`；`/api/frontend/init` 聚合返回企业品牌与登录配置（包括 `loginConfig`）。网关对其他路径/方法剥离该头，并始终剥离 `X-Tenant-Id`。企业码必须由后端归一化并显式校验，不能从旧缓存或环境变量偷偷推导。
- 可信企业 Host 锁定目标；冗余字段同值可兼容，冲突、未知、停用或未完成开通的目标直接拒绝。显式选择只检查指定企业，不能因拒绝而枚举其它成员关系。单租户部署固定默认企业，仍验证有效企业关联。
- 业务登录表单的密码请求使用 `POST /api/auth/login`，只接受全局用户名 + 密码；全局 person 手机/邮箱分别使用 `POST /api/auth/phone-login`、`POST /api/auth/email-login` 验证一次性验证码，对应发送端点为 `POST /api/auth/send-phone-code`、`POST /api/auth/send-email-code`。四个 OTP 路径为全局个人联系方式认证契约，不使用租户工作联系方式，也不得回退查 `auth_user` 本地凭证。`/login/unified` 只作为 Web 安全重定向入口，不是 API。
- 目标未指定时，全局认证成功后按符合本次登录策略的有效成员关系返回：零个为 `ACCOUNT_ONLY`，一个为 `SESSION`，多个为 `TENANT_SELECTION`。`ACCOUNT_ONLY` 是受限个人范围，不是企业或管理员会话，只允许本人资料/凭证、接受邀请和退出等端点；不得写入企业 token 槽或访问企业业务。`TENANT_SELECTION` 只携带短时一次性票据与服务端确认的候选，不签发企业令牌；兑换重查租户状态、关联和登录策略。不得用 URL 或持久化中转传递访问令牌。若无资格是显式目标拒绝，不返回其它候选。
- 每个服务端会话显式记录认证范围、`personId`、必要时的 `tenantId/userId`、来源、验证时间以及 OAuth 所需的绑定/配置上下文。租户会话所有权取自后端会话而非后续 Host/请求头。企业 OAuth 不升级为全局或 Control 会话；刷新保留原范围并重新验证该范围要求的账号、成员关联、状态、Provider 和绑定。Control `control/` 只独立使用平台管理员账号 + 密码登录，不签发或兑换业务 handoff。

## OAuth 与成员入驻

- OAuth/OIDC 发起必须固定身份范围（平台/企业所有者）、`provider_config_id`、目标企业、渠道、用途、回跳地址和客户端；状态一次性消费并绑定这些字段。标准 OIDC 需校验协议要求的 issuer、签名、audience、时间与 nonce/相关回调防护；只使用维护过的客户端/Provider 和允许的回调。企业配置缺失、停用或所有者不匹配必须失败，不回退平台或其它租户配置。
- 平台 OAuth 首次使用在单事务创建无密码、非管理员 `auth_person` 与全局绑定；同一外部键并发只建立一个账号。平台认证不自动加入任何企业。企业 OAuth 命中绑定仅认证本企业成员。首次未命中默认不入驻；有效邀请或该企业 OAuth 配置显式允许自助入驻时，方可创建最小权限成员和未激活目录记录。管理员角色不从外部属性推导。
- 企业 OAuth 配置的 `selfRegistrationAllowed` 默认关闭；更新请求省略字段时保留原值。它仅表示该企业首次 OAuth 入驻策略，不启用平台配置。邀请、首次授权和后续认领不得绕过已有撤销/禁用成员或关联冲突。
- OAuth 签发与刷新复核本次已确认的配置 ID、渠道、作用域和绑定 ID，不可用同一账号的其它绑定替换。已撤销绑定保留旧键语义，不重新解释为首次授权。旧客户端仅凭 Provider ID 执行绑定/接管/解绑应要求升级；兼容查询只返回当前企业本人未撤销绑定摘要，不返回外部主体或原始属性。

## 全局凭证、入驻和管理员

- 全局凭证激活与 person 启停是独立状态。改名、首次设密、变更绑定和认领需近期全局验证或相应独立验证。个人验证码按身份、用途和目标隔离；添加联系方式先验证新值；找回只使用本系统已验证的个人联系方式。第三方声明和租户工作联系方式不能替代验证。不能移除最后一个可用全局凭证；企业 OAuth、已停用 Provider、未验证联系方式不计入。高风险变更按策略撤销依赖会话/票据。
- 企业管理员仅管理本企业成员资料、角色/组织、邀请与企业登录策略，不得直接更改全局密码、用户名或个人联系方式。平台管理员也不能读取用户凭证或 OAuth secret。
- 首次新库初始化两个管理员账号，均内置初始密码 `12345678`（`password` 仅存 BCrypt 哈希、`credentials_activated=true`），不提供环境变量注入或启动期凭证初始化：
  - 默认企业管理员 `admin`：`auth_person.platform_admin=false`，通过唯一一条固定 ID、固定默认企业/成员的 `ADMIN` 来源 `ACTIVE` 种子关联绑定默认企业的 `auth_user` 并已写入 `verified_at`，只能登录默认企业数据平面。
  - 平台管理员 `platformadmin`：`auth_person.platform_admin=true`，没有任何 `auth_user` / `auth_person_user` 关联，只能通过 `/api/auth/platform-login` 登录控制平面取得 `PLATFORM` 会话；在单租户模式下没有租户数据可见性，也不出现在租户用户列表中。
  不存在新建/重绑其他种子关联、共享首管密码或首次登录绑定页等路径。部署后应尽快修改默认密码。新企业仍须遵循受控邀请/认领，其他关联不得隐式建立。
- 认证与审计日志仅记录必要稳定 ID、作用域和结果；不记录密码、验证码、secret、state、selection ticket、授权码或第三方原始资料。

## 实现与验收边界

- 旧密码别名 `/api/auth/unified-login`、`/api/auth/person-login` 不再注册，也不在固定匿名白名单中，不提供兼容、升级提示或降级登录。四个顶层 OTP 路由 `/api/auth/send-phone-code`、`/api/auth/send-email-code`、`/api/auth/phone-login`、`/api/auth/email-login` 保留为全局 person 联系方式认证端点，不承载旧租户本地认证语义。对已移除的旧密码别名，请求可能在到达 MVC 前被租户或认证过滤器拦截，不保证固定 HTTP 状态。
- 自助注册服务创建全局 person 与目标企业成员关联，不把密码写入 `auth_user`；Web 表单在单租户和多租户下均提交全局账号字段。两种模式的注册请求与运行结果须分别验收；具体字段见[多租户规范](./12-multitenancy.md#1111-全局认证接口请求字段)。
- `/api/auth/forgot-password/*` 调用全局 person 找回服务，改密成功仅返回 `RESET_COMPLETE`，不签发会话；Web 显示重置完成并提示重新登录。这里只确认静态调用链，不代表运行环境、客户端或端到端用例通过。

本契约不代表跨 Host 令牌交接、完整移动端 UI/调用、绑定管理、客户端升级、真实代理、双数据库、不同缓存模式、Provider 沙箱或设备的验收已完成。OIDC 是目标企业 IdP 合同；实际实现/集成证据缺失时标明待验，SAML、任意 OAuth2 端点兼容、目录同步和跨企业免密切换不在范围。发布需按目标全新 schema 重建并按测试计划补齐真实环境证据；无存量凭证迁移，任何生产清库需另行授权。
