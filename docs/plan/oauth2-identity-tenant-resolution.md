# 多租户 OAuth2/OIDC：租户识别与外部身份模型调研

> 范围：平台默认第三方登录与租户自定义 OAuth2/OIDC 并存；只读调研，日期 2026-12-11。规范、厂商文档与 NEBULA 现状分别标注；建议不等于现有行为。

## 1. 核心结论

1. **外部授权前必须选择租户，回调后必须恢复同一次登录事务的租户上下文。** 租户不是从“用户是谁”反推的：同一外部身份可加入多个租户，首次登录也可能尚无绑定。推荐“可信域名/企业码选择租户 → prepare 固定 providerConfigId → 随机一次性 state 指向服务端事务 → 统一 callback 按 state 恢复租户、配置和回跳地址”。
2. 租户子域名/租户专用入口是默认首选；共享入口用企业码选择或 identifier-first/organization discovery。平台默认登录也不能省略租户选择，只能省略“选择哪套 IdP 凭据”。
3. **不能在 callback 仅凭 `openid`/`unionid` 选择租户。** 它们标识外部身份，不表示本次想进入哪个租户；一个身份可有多个租户绑定，无绑定、重复命名空间或换绑均不能唯一解析。即使候选只有一个，也只可作登录后的查找优化，不可越过 prepare/state 的租户约束。
4. Auth0 Organizations 是产品能力而非通用 OIDC 参数：已知组织时向 `/authorize` 传 `organization`；未知时可 Prompt for Organization、identifier-first + Home Realm Discovery，或以已验证邮箱域发现组织。最终仍须校验令牌 `org_id`，不能把它当本地租户选择的替代品。[Auth0-1][Auth0-2]
5. 微信 `openid` 命名空间是具体应用/AppID，`unionid` 是具体微信开放平台账号；通用 OIDC 的主体键是 **`(iss, sub)`**。三者都不是 NEBULA 的 `tenant_id/user_id/person_id`。[WX-1][OIDC-1]
6. 代码确认 NEBULA 微信 Web/小程序均使用 `providerUserId = unionid || openid`，原始值仅放 JSON 属性；这是不稳定的可变主键，不是两个独立、有命名空间的身份事实（`WechatOAuth2ProviderClient.java:146-165,298-319`）。
7. 外部身份与租户绑定应分层，但**不能全局只按裸 `provider_user_id` 归一**。租户配置隔离可作为强制底座；只有命名空间确实相同且产品明确要求跨租户同人时，才将严格命名空间身份关联到 `person_id`，仍不能自动获得租户权限。

## 2. 租户识别链路

### 2.1 方案比较

| 方案 | 外部授权前如何确定 | 优点 | 限制/结论 |
|---|---|---|---|
| 租户专用 URL/子域名 | 可信 Host/已验证域名映射 | 体验直接，租户与品牌一致 | Host 必须归一化并只信可信代理；统一回调不能仅靠 Host |
| 登录页先选租户 | 用户输入企业码/组织名 | 无子域也适用 | 不提供公开租户清单；选择写入 prepare 事务，不能只留在 URL |
| identifier-first | 先收 identifier，再按已验证域/组织路由 | 适合共享入口 | 邮箱域只负责路由，不等于认证或成员资格；多匹配让用户选，无匹配走平台默认或报错 [Auth0-1] |
| prepare 的 state 绑定 tenantId | 服务端事务同时保存 tenantId/configId/channel | 回调无需猜租户，统一凭据选择 | state 传不透明随机值；租户等存服务端，避免可篡改明文参数 |
| 统一 callback + state | 按 state 取出事务并原子消费 | 一个 IdP 回调即可服务多租户 | 成功与错误回调都先恢复上下文；校验请求实际 redirect URI/issuer |
| IdP `organization` | 已知组织时请求参数携带 | IdP 可限制组织登录并回传组织声明 | 产品特定，不替代本地 state；校验返回 `org_id` 与 prepare 一致 [Auth0-2] |

OAuth 规范定义 state 用于维持请求与回调间状态并防 CSRF，授权码绑定 client 与 redirect URI；它并不规定“根据用户 ID 发现租户”（RFC 6749 §4.1.1–4.1.3）。[RFC6749]

### 2.2 NEBULA 建议链路

1. **Web 扫码（平台默认或租户自定义）**：`https://acme.app.example.com/login` 由域名确定租户；共享入口先收企业码。prepare 再确认租户 ACTIVE、登录方式启用，解析 `provider_config_id`（平台默认配置也分配稳定 ID），保存 `{tenantId, providerConfigId, channel, redirectUri, frontendOrigin/returnPath, nonce, PKCE verifier, expiresAt}`；state 只暴露不可猜随机键。
2. 跳转 IdP 时使用该配置的 client_id 与精确登记的 redirect_uri。统一回调收到 `code/state`（错误响应同样处理 state），先查事务并一次性原子认领，再在 `try/finally` 中按 state 的 tenantId 运行；复核租户/配置仍启用、事务渠道与 endpoint 一致，才兑换 code。恢复后重查绑定，走 `auth_user` 与既有平台账号绑定挑战，最终只回 prepare 保存的租户前端地址。
3. **多授权服务器防 mix-up**：每个请求保存预期 issuer（或授权/令牌端点唯一元组）并绑定 user agent；优先比较授权响应 `iss`，否则每 issuer 使用不同 redirect URI。统一 callback 并不免除这项校验（RFC 9700 §2.1、§4.4.2）。[RFC9700]
4. PKCE verifier 或 OIDC nonce 必须逐事务生成并绑定客户端/user agent；公共客户端必须 PKCE，机密客户端也建议 PKCE，S256 优先（RFC 9700 §2.1.1；RFC 7636 §4.1–4.6）。[RFC9700][RFC7636]
5. **微信小程序**：无浏览器 state 回调。先由可信租户入口/企业码建立上下文，再提交 `appId + wx.login code`；appId 仅定位已登记的 `(provider, MINI, client_id)` 配置，零匹配/多匹配/显式租户不一致均拒绝。用所选配置调用 `code2Session`，以 `(appId, openid)` 建身份；仅在同一开放平台命名空间内另关联 unionid。[WX-3]
6. **租户自定义 OIDC**：域名/企业码先选租户，再选具体 providerConfigId；state 恢复后用固定 discovery/JWKS 配置验证签名、精确 `iss`、`aud=client_id`、时间、nonce，最后以 `(issuer, subject)` 查绑定。UserInfo 的 `sub` 也必须与 ID Token 一致（OIDC Core §2、§3.1.3.7、§5.3.4）。[OIDC-1]

## 3. openid/unionid/iss+sub 详解

| 标识 | 权威语义与命名空间 | 可用边界 |
|---|---|---|
| 微信 `openid` | 微信用户对单个应用的身份；同一用户在不同产品/AppID 下不同 [WX-1][WX-2] | 键至少 `(appId, openid)`；不同 AppID 不得直接混用，亦不能单独跨 Web/小程序同人 |
| 微信 `unionid` | 微信用户对单个开放平台账号的身份；同一账号下多个应用一致 [WX-1][WX-2] | 键至少 `(openPlatformAccountId, unionid)`；不同开放平台账号不得直接混用 |
| OIDC `iss` | 签发者标识，区分大小写 HTTPS URL，无 query/fragment | 必须精确匹配预期 issuer，不可只比较 host |
| OIDC `sub` | **Issuer 内**局部唯一且绝不重新分配，区分大小写，最长 255 ASCII [OIDC-1] | 必须 `(iss, sub)`；public 与 pairwise subject 类型说明跨客户端关联还可能有额外限制 |
| `tenant_id` | NEBULA 企业/数据隔离边界 | 来自已验证入口与 state，不来自身份 ID |
| `user_id` | 某租户内授权账号 | `(tenant_id,user_id)` 定位，持角色/组织/权限 |
| `person_id` | NEBULA 全局平台账号/人 | 可关联多个租户用户，但无天然租户权限 |

微信网页授权正文已成功抓取：回调返回 `code,state`；`snsapi_base` 仅取 openid，`snsapi_userinfo` 才可取资料；其 token 响应的 unionid 仅在该 scope 返回，userinfo 中也只有服务号已绑定开放平台才出现。[WX-2] 小程序官方 `code2Session` 文档说明：小程序已绑定微信开放平台账号时返回 unionid，否则只有 openid 等字段。[WX-3]

因此，“本次没返回 unionid”不是全局否定事实；渠道、scope、绑定状态可能不同。**降级只意味着新增/保留该 AppID 的 openid 身份，不能把以前的 unionid 主键改成 openid，也不能仅凭相同昵称/手机号自动合并。** 微信这些正文均可达，无“正文抓不到”的未确认项；openid/unionid 与通用 OIDC 的 iss/sub 没有官方互换关系。

## 4. 推荐模型与 NEBULA 差距

### 4.1 表结构草图（设计建议，不是可直接执行 DDL）

```text
auth_oauth2_provider_config（全局配置元数据，secret 分离加密）
  id, owner_scope(PLATFORM/TENANT), tenant_id(nullable), provider_type, channel,
  issuer(nullable), client_id, wechat_open_platform_id(nullable), status, ...
  约束：TENANT 行 tenant_id 必填；OIDC issuer 按精确字符串保存；
  微信如需 unionid 互通，open_platform_id 必须经可信配置/人工核验，而非用户自报。

auth_external_identity（可选全局层；仅在允许跨租户身份复用时启用）
  id, provider_type, namespace_type(OIDC_ISSUER/WECHAT_APP/WECHAT_OPEN_PLATFORM/...),
  namespace_id(issuer 或 appId 或经验证开放平台账号稳定标识),
  external_subject(sub/openid/unionid), person_id(nullable), status, ...
  UNIQUE(provider_type, namespace_type, namespace_id, external_subject)

auth_user_external_binding（租户授权事实，必需）
  id, tenant_id, user_id, provider_config_id, external_identity_id(nullable),
  local_subject_key（可冗余严格命名空间键）, status, linked_at, ...
  UNIQUE(tenant_id, provider_config_id, local_subject_key)
  UNIQUE(tenant_id, provider_config_id, user_id)  -- 若产品允许每配置多账号则取消
```

- 最小实现可暂不落全局表，但 tenant binding 必须有独立身份键与 configId；全局层存在也不意味着回调可跳过租户，更不自动建立 `auth_person_user`。
- 同一微信开放平台账号下 Web+小程序若要互通，可显式建立 unionid 外部身份，再分别保留各 AppID openid alias；不同 AppID openid、不同开放平台 unionid 永远各属不同命名空间。
- 通用 OIDC 即使两个租户配置相同 issuer，也先按各自 providerConfigId 找租户绑定；只有显式策略才把同一 `(iss,sub)` 关联同一 person，绝不把 `sub` 单独唯一化。

### 4.2 仓库已具备与不一致

- 已有 Host/企业码解析、ACTIVE 校验、域名缓存与严格多租户错误路径：`TenantResolver.java:36-81,105-191`、`TenantContextFilter.java:88-115,169-191`。
- prepare 在 `TenantContext.get()` 下创建 state，StateValue 已含 tenantId：`OAuth2LoginStateCacheService.java:72-76,282-297`。但 claim 要求“已存在的当前上下文”与它相等（同文件 `108-125,168-189`），没有统一匿名中心回调所需的“先 state 恢复 tenant”；微信 GET 回调直接进 login service（`WechatOAuth2Controller.java:143-152`）。
- 当前 state 保存 loginId/redirect/status/tenantId，未见规范要求的 providerConfigId/channel/nonce/PKCE/预期 issuer；`LoginServiceImpl.java:381-399,464-475,504-547,589-614` 也未在 claim 后按 state 重建租户上下文。
- 小程序已按 appId 反查，多命中拒绝，且空 appId 可沿用已解析上下文：`OAuth2MiniTenantResolverImpl.java:29-50`；还应补显式租户与 appId 归属一致性。
- 规范要求唯一键 `(tenant_id,provider_config_id,provider_user_id)`（`docs/spec/12-multitenancy.md:850-876`），但 MySQL 实际为 `(tenant_id,provider_id,provider_user_id)`，`provider_config_id` 可空且仅普通索引（`docs/sql/init/mysql/01-init-structure.sql:359-374`；PostgreSQL `:585-597` 同样）。DAO/登录查询只显式传 providerId+providerUserId（`OAuth2AccountDao.java:41-45`、`OAuth2LoginServiceImpl.java:100-127`），实体虽有 configId，登录创建路径未赋值（`OAuth2AccountEntity.java:16-31`）。这不能可靠隔离同租户多渠道/多配置，更不等于外部身份命名空间。

## 5. 风险与迁移注意

1. **先止损再换模型**：禁止依据 openid/unionid 自动选租户或跨租户 takeover；统一 callback 完成 state 恢复前，不回退默认租户、不用其他租户凭据换 code。state 一次性、短 TTL、原子消费，且绑定 user agent；开放平台/租户配置变更后使未完成事务失效。
2. `unionid || openid` 会使同一用户先无 unionid、后有 unionid 时从 O 变成 U，旧绑定查不到而重复建号；反向降级又会形成另一身份。跨租户不同 AppID/开放平台账号混用还可能错误归一。不能全局批量把 O 替换为 U。
3. 迁移先冻结新写入规则，保留旧表与 `provider_attributes` 原始 openid/unionid 快照；按历史配置补齐 `tenant_id/provider_config_id/appId/channel/issuer`。对存量分别标记 `WECHAT_APP_OPENID` 或经验证的 `WECHAT_OPEN_PLATFORM_UNIONID`；无法证明命名空间的记录进入人工隔离区，不猜。
4. 对“历史主键恰等于 unionid”只能证明值来源，不能证明各租户属于同一开放平台；开放平台账号 ID 若无法从既有数据/可信后台确认，标未确认。不同开放平台下相同字符串不得因相等而合并，不同 AppID 的 openid 同理。
5. 已发生 O→U 的账号，只有在同一既有租户用户、同一可信配置/平台归属且证据充分时建立 alias；冲突、跨用户、跨租户记录保持阻断并人工核验。新唯一键上线前查重，回滚保留新旧映射，避免二次迁移。
6. OIDC 迁移以 ID Token 已验证的精确 `iss,sub` 为准，不按 email/preferred_username 自动合并；issuer URL 改写、subject 类型变化或客户端迁移均需专门映射与审计。Auth0 organization name 可改/复用，长期校验应使用 org ID 并同时校验 issuer。[Auth0-3]
7. 现规范称“不做存量迁移、开发库重建”（`docs/spec/12-multitenancy.md:964-969`），上述仅适用于未来需要保留数据的部署；实施前应修正规范/DDL 差异并同步初始化与升级口径。

## 6. 引用（均为一手来源）

- [RFC6749] IETF RFC 6749 §4.1.1–4.1.3、§10.12：https://www.rfc-editor.org/rfc/rfc6749.html#section-4.1.1
- [RFC7636] IETF RFC 7636 §4.1–4.6：https://www.rfc-editor.org/rfc/rfc7636.html#section-4.1
- [RFC9700] IETF RFC 9700 §2.1、§2.1.1、§4.4.2、§4.7.1：https://www.rfc-editor.org/rfc/rfc9700.html#section-2.1
- [OIDC-1] OpenID Connect Core 1.0 errata set 2 §1.2、§2、§3.1.3.7、§5.3.4、§8：https://openid.net/specs/openid-connect-core-1_0.html#IDToken
- [Auth0-1] Auth0 Organizations 登录流、identifier-first 与域发现：https://auth0.com/docs/manage-users/organizations/login-flows-for-organizations
- [Auth0-2] Auth0 指定 organization、校验 org_id：https://auth0.com/docs/manage-users/organizations/custom-development
- [Auth0-3] Auth0 organization name/ID 风险与 iss 校验：https://auth0.com/docs/manage-users/organizations/configure-organizations/use-org-name-authentication-api
- [WX-1] 微信官方 UnionID 机制（正文已抓取）：https://developers.weixin.qq.com/doc/service/guide/product/unionid.html
- [WX-2] 微信官方网页授权（正文已抓取）：https://developers.weixin.qq.com/doc/service/guide/h5/auth.html
- [WX-3] 微信小程序 UnionID 获取：https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/union-id.html ；code2Session 返回条件：https://developers.weixin.qq.com/miniprogram/dev/server/API/user-login/api_code2session.html?lang=en
- NEBULA 代码完整相对路径：`nebula-auth/nebula-auth-oauth2-provider-wechat/src/main/java/cn/cloudomni/nebula/auth/oauth2/wechat/provider/WechatOAuth2ProviderClient.java:146-165,298-319`；`nebula-auth/nebula-auth-core/src/main/java/cn/cloudomni/nebula/auth/service/OAuth2LoginStateCacheService.java:72-76,108-125,168-189,282-297`。
- 其余代码：`nebula-auth/nebula-auth-core/src/main/java/cn/cloudomni/nebula/auth/service/impl/LoginServiceImpl.java:381-399,464-475,504-547,589-614`；`nebula-auth/nebula-auth-oauth2-provider-wechat/src/main/java/cn/cloudomni/nebula/auth/oauth2/wechat/local/WechatOAuth2Controller.java:143-152`；`nebula-auth/nebula-auth-core/src/main/java/cn/cloudomni/nebula/auth/service/impl/OAuth2MiniTenantResolverImpl.java:29-50`。
- 域名与 DAO：`nebula-auth/nebula-auth-core/src/main/java/cn/cloudomni/nebula/auth/service/TenantResolver.java:36-81,105-191`；`nebula-auth/nebula-auth-core/src/main/java/cn/cloudomni/nebula/auth/security/TenantContextFilter.java:88-115,169-191`；`nebula-auth/nebula-auth-core/src/main/java/cn/cloudomni/nebula/auth/dao/OAuth2AccountDao.java:41-45`；`nebula-auth/nebula-auth-core/src/main/java/cn/cloudomni/nebula/auth/service/impl/OAuth2LoginServiceImpl.java:100-127`；`nebula-auth/nebula-auth-core/src/main/java/cn/cloudomni/nebula/auth/model/entity/OAuth2AccountEntity.java:16-31`。行号以本次工作树为准。
