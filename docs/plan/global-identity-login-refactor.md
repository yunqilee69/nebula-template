# 全局账号、业务登录与 OAuth2 重构计划

> 计划目标（部分已实施，未完成验收；不是现行规范）：适用于可重建数据库的部署，不做存量账号、绑定和会话迁移。实施状态与剩余缺口见下方；测试验收见[测试计划](./global-identity-login-test-plan.md)。

## 当前分支实施状态（2026-12-22）

此分支已形成全局身份登录基线，不等于本计划完整交付或发布验收通过。代码和测试可见 `auth_person`/`auth_person_user` 模型、`PERSON`/`TENANT`/`PLATFORM` 登录会话分流、全局用户名密码及已验证个人邮箱/手机号验证码入口、显式企业代码目标、Web 单登录页、服务端平台/企业 OAuth 配置作用域，以及控制平面独立账号密码入口。可信 Host 锁定和单租户默认目标由服务端解析；裸 Host 可不填企业代码。MySQL/PostgreSQL 新初始化 SQL 已改动；MySQL 未做实库验证，PostgreSQL 先在隔离临时库完成部分真实冒烟，随后经用户明确授权清空本地目标库 `nebula_multitenant` 并按当前 init SQL 全新初始化、首次启动和受控 bootstrap 登录（测试计划 §0.5）。这是空库重建，不是存量迁移或生产数据迁移。

**当前已验证的边界**：全局找回密码的服务层测试覆盖返回 `RESET_COMPLETE` 而不签发会话；裸域 OAuth 与找回请求的租户过滤器行为已有测试。企业选择票据绑定客户端类型而非客户端实例。`POST /api/auth/invitations/accept-for-person` 只允许全局认证的 `ACCOUNT_ONLY` 会话接受邀请，不签发企业会话；旧 `/accept` 仍兼容已有全局账号，不再为邀请现场创建 Person。Web 登录页已接入新端点，受限凭证只留在页面内存；确认邀请接受后提示重新登录，企业会话仍由独立登录流程签发。验证范围与结果见[测试计划真实基础设施记录](./global-identity-login-test-plan.md#03-隔离-postgresql--redis-真实基础设施冒烟2026-12-22)；首管受控邀请闭环的隔离真实 PostgreSQL/Redis 证据见[测试计划 §0.4](./global-identity-login-test-plan.md#04-首管受控邀请闭环自动化验证2026-12-22)。

**2026-12-22 真实基础设施冒烟与注册修复**：应用原库 `nebula_multitenant` 是缺少全局凭证列的旧结构，该次运行未修改、迁移或清空它；在同一 PostgreSQL 实例新建隔离临时库 `nebula_multitenant_it`（当前初始化 SQL），真实应用仅连接该库和隔离的 Redis DB15。先在旧构建上真实发现注册缺陷：用户名密码注册接口创建了带密码哈希的 `auth_person`，但 `credentials_activated=false`、`credentials_version=0`，立即用注册密码调用统一登录或兼容登录均报 `auth.10004`。已在 `PersonContactService.prepareRegistration` 将已校验密码的新全局账号激活为版本 0，并补充真实服务与 BCrypt 的单元回归；重建可执行包后用新测试账号复测注册持久化、统一/兼容登录、多租户选择、真实租户 B 会话刷新/吊销与登出、无成员 `ACCOUNT_ONLY` 受限会话、显式租户目标及超管平台登录。第二租户、其成员关联及无成员账号是仅在临时库预置的 SQL 夹具，不能称为全 API 开通或 OTP/OAuth 验收；详细证据、脱敏结果与未覆盖面见[测试计划 §0.3](./global-identity-login-test-plan.md#03-隔离-postgresql--redis-真实基础设施冒烟2026-12-22)。上述“原库未动”仅描述该次运行；随后用户明确授权清空并全新初始化见测试计划 §0.5。

**冒烟观察项修复**：上述冒烟还观察到统一/兼容密码登录成功后 `auth_person.last_login_time` 未更新。现已在会话签发层集中写入最近登录时间，覆盖 tenant、`ACCOUNT_ONLY` 与平台会话；续期不重写、专门更新不推进凭证版本，并移除平台入口的重复整实体更新。证据和未重跑真实 PostgreSQL 冒烟的边界见[测试计划 §0.3](./global-identity-login-test-plan.md#03-隔离-postgresql--redis-真实基础设施冒烟2026-12-22)。

**首管 provisioning 受控邀请闭环（2026-12-22）**：新租户创建接口不再接收首管用户名/密码（提供任一字段明确拒绝），基础模板校验完成后由 `ActivateStep` 写入 `WAITING_BOOTSTRAP`，不再在编排末尾无条件置 ACTIVE。平台控制面为该租户生成首管邀请时，后端在租户作用域解析并强制写入 ADMIN 角色和 ROOT 组织；调用方传入不匹配的 roleId/orgId、非平台入口或矛盾状态均拒绝。接受仍只允许 `POST /api/auth/invitations/accept-for-person` 的全局受限会话，要求个人邮箱/手机已验证并匹配邀请；成功时以 `TENANT_BOOTSTRAP` 来源建立唯一成员关联、写入角色/组织、重跑激活步骤使企业变为 ACTIVE，并保留事务回滚与一次性消费语义。旧兼容 `/invitations/accept` 对 `WAITING_BOOTSTRAP` 仍然拒绝，禁止为首管现场创建密码 Person。Control 与 Web 旧租户管理创建表单均移除共享 `admin/123456` 字段和文案，Control 创建后可继续打开首管邀请；已有后端/前端自动化、生产构建及隔离真实 PostgreSQL/Redis 单实例 API 闭环证据（创建返回 `WAITING_BOOTSTRAP`、旧入口拒绝、`ACCOUNT_ONLY` 首管接受建立 `TENANT_BOOTSTRAP` 并激活、统一登录得到 ADMIN/ROOT 企业会话），并同步补齐该关联来源在 PostgreSQL/MySQL 初始化注释、DDL/多租户规范及实体 schema 描述中的枚举。**并发补证与修复**：隔离真实 PostgreSQL 单实例发现同企业邀请并发会因 `uk_user_email` 插入冲突或 `ActivateStep` 首管校验竞态返回业务 `1` 系统异常；现于 `completeAcceptance` 加目标租户 `FOR UPDATE` 行锁并用 current-read 重验成员关联，锁后以当前租户状态决定首管开通或普通 `INVITE`。修复后同人双邀请仅一次成功、另一请求按当时构建返回 `auth.19001` 且不消费邀请（后续错误语义已改为专用冲突码 `auth.19032`，见测试计划 §0.4.4，尚未按新码重跑真实并发）；不同已邀请账号并发时唯一 `TENANT_BOOTSTRAP` 仅一个、另一账号按普通 `INVITE` 加入；同令牌并发仅成功一次。新增两个回归测试，全仓 2,389 tests 与根质量门禁通过（见[测试计划 §0.4.2](./global-identity-login-test-plan.md)）。真实 SMTP/OTP 投递、Control 浏览器 E2E、跨实例并发及 MySQL 行锁语义仍未验收。

**Web 平台账号自助**：企业内个人页已接入首次设密、改名、个人邮箱/手机号验证码更新和移除。联系方式只显示验证状态，不显示原值；添加或更换时先验证新值，移除已验证联系方式需确认，最后一个可用凭证由服务端保护。近期全局验证仍由服务端强制。联系方式业务拒绝保留会话；成功后要求当前会话重新登录，旧请求的成功或 401 不清除替换登录、不用替换会话重试。这不等于 `ACCOUNT_ONLY` 账号页、真实 OTP 或完整自助/邀请端到端验收。

**企业 OIDC 登录（2026-12-22）**：新增 `nebula-auth-oauth2-provider-oidc` 模块与企业作用域 OIDC 登录编排。providerId `oidc` 仅支持 `WEB`，只解析目标企业自己已启用的 `auth_tenant_oauth2_provider` 记录；`scope=PLATFORM` 的 OIDC prepare 在配置解析前显式拒绝，平台作用域与空上下文不展示入口，`get-auth-config` 的 `oidcEnabled` 只在企业上下文、总开关与 `login.oauth2.provider.oidc.enabled` 均开、注册器存在 `oidc` 且企业配置完整启用时为 true。企业 `config_json` 采用严格 JSON（仅 `issuer`、`allowedGroups`、`allowedAlgorithms`、`tokenAuthMethod`），issuer 必须 HTTPS 无 query/fragment 且发现文档 issuer 精确匹配，算法默认 `RS256`/`ES256` 且拒绝 `none`/HMAC，token 认证仅 basic/post。流程使用 PKCE 与一次性 nonce，校验 ID Token 的 issuer/aud/exp/nonce 与 JWKS 签名（支持一次轮换刷新），配置 UserInfo 时要求主体与 ID Token 一致；`allowedGroups` 仅作准入、不映射管理权限，不保存 Provider access token 作为 Nebula 会话。新增匿名路径已登记到 `AuthProperties` 与 `TenantContextFilter`；新增系统参数、`AuthInitDto/AuthInitResp.oidcEnabled`、`OidcRedirectController` 三接口、Web 企业 OIDC 按钮/`/login/oidc-callback`/OAuth 轮询与认证设置表单。自动化与未验收边界见[测试计划 §0.4.3](./global-identity-login-test-plan.md#043-企业-oidc-自动化验证2026-12-22)。

**企业 GitHub/微信 OAuth 入口（2026-12-22）**：企业 GitHub/微信 Web 登录的后端企业作用域链路已有实现：`TenantOAuth2ProviderServiceImpl` 允许企业拥有 `github`/`wechat` 的 `WEB` 配置（微信另有 `MINI`），`TenantOAuth2ProviderConfigResolver.resolveOwned` 解析目标企业自有配置，`LoginServiceImpl.prepareOAuth2Web` 支持显式 `scope=ENTERPRISE`，`OAuth2LoginServiceImpl.loginVerified` 处理企业外部身份绑定/成员创建。本轮补齐认证初始化企业入口发现：`AuthInitDto`/`AuthInitResp`/`FrontendLoginConfigResp` 新增 `enterpriseGithubEnabled`/`enterpriseWechatWebEnabled`，SDK 类型同步镜像；仅在非平台目标企业上下文、OAuth2 总开关开启、对应系统开关与 provider 注册器存在且企业自有 `WEB` 配置完整可用时为 true，不回退平台配置，`PLATFORM` 作用域始终为 false。Web 登录页新增独立的「企业 GitHub」「企业微信扫码」入口，分别以 `scope=ENTERPRISE` 调用 GitHub prepare 与微信 Web prepare 并携带当前目标企业；原有平台按钮保持 `PLATFORM` 行为。聚焦后端 70 tests、Web 92 tests 与全仓 2,441 Maven tests、Web 1,198 tests 通过，质量/i18n/typecheck 通过；真实 OAuth 外部网络、真实应用/IdP、隔离 PostgreSQL/Redis 与浏览器端到端仍未验收，详见[测试计划 §0.4.7](./global-identity-login-test-plan.md)。

**邀请接受错误契约（2026-12-22）**：`TenantInvitationServiceImpl` 不再把邀请无效、过期、缺失或已消费复用为 `auth.19001`（未指定租户）与硬编码文案，统一返回 `auth.19013`/`TENANT_INVITATION_INVALID`（中英词条已存在）。同一全局账号在目标企业已有 `person_user` 成员关联时（含等待租户锁后 current-read 重验发现的关联）返回新增 `auth.19032`/`TENANT_INVITATION_CONFLICT`，旧 `/invitations/accept` 同样使用该冲突码；不消费邀请、不合并或改绑任何成员关系。邀请创建缺少邮箱/手机号、旧 `/accept` 缺少用户名/密码等请求参数校验使用新增 `auth.19033`/`TENANT_INVITATION_PARAM_INVALID`，同样不复用租户必选码。该变更整理后全仓测试与质量门禁复跑结果见[测试计划 §0.4.4](./global-identity-login-test-plan.md)；尚未在新的错误码构建上重跑隔离 PostgreSQL 真实并发请求。

**邀请旧入口停止创建 Person（2026-12-22）**：为关闭全局账号模型的最后一个隐式建号入口，`POST /api/auth/invitations/accept` 不再调用目录建号服务，不再以邀请中的用户名/密码创建全局或企业本地 Person。旧入口仅允许用户名/密码匹配一个已激活且已完成全局凭证的既有 Person，并要求其已验证邮箱或手机号匹配邀请；找不到全局账号时返回新增 `auth.19034`/`TENANT_INVITATION_GLOBAL_ACCOUNT_REQUIRED`，不消费邀请、不写成员关联。新入口 `accept-for-person` 与首管受控邀请闭环不变。聚焦与全仓证据见[测试计划 §0.4.5](./global-identity-login-test-plan.md)。 **隔离重验**：以当前构建仅连接隔离 `nebula_multitenant_it` 与 Redis DB15，在隔离库临时插入合成 PENDING 邀请后，真实 `POST /api/auth/invitations/accept` 使用不存在全局用户名返回 HTTP 200/`code=auth.19034`，邀请仍 PENDING、该用户名 Person 数为 0；随后删除夹具、停止应用并清空 DB15，该次原 `nebula_multitenant` 与 Redis DB0 未触碰（随后目标库经授权清空并全新初始化，见测试计划 §0.5）。该结果仍不等同真实 SMTP/OTP 或浏览器端到端验收。

**授权清空目标库并全新初始化（2026-12-22）**：用户明确选择“授权清空 `nebula_multitenant` 并全新初始化”。在只读核实数据库和目标 schema 后，对目标库执行 `DROP SCHEMA public CASCADE; CREATE SCHEMA...`，按仓库顺序以单事务执行 `01-init-structure.sql`、`02-init-data.sql`、`03-init-structure-quartz.sql`；得到 `public` 65 表/731 列，表名与列哈希均和隔离 `_it` 一致。无 bootstrap 首次启动完成 `PlatformParamInitializer` 50 条平台参数播种、默认租户校验和权限登记对账；种子 `superadmin`/`admin` 均未激活、无密码哈希，默认企业 `admin` 关联保持 `ADMIN`/`PENDING`，真实未激活登录尝试返回 `auth.10004` 且无 access token。随后以不落盘、不输出的一次性随机强密码通过 `NEBULA_AUTH_BOOTSTRAP_SUPERADMIN_PASSWORD` / `NEBULA_AUTH_BOOTSTRAP_ADMIN_PASSWORD` 完成真实 `platform-login`（PLATFORM）与 `unified-login`（默认企业 admin，TENANT/GLOBAL）验证；为不留下可用凭据，停止应用后再次清空目标库并重跑三份 init SQL，再以无 bootstrap 启动重新播种平台参数，最终保持零激活/零密码哈希的初始种子状态。验证期间发现重建库后 Redis DB15 的旧参数缓存会使平台参数播种跳过，清空 DB15 并重启后恢复 `created=50`；因此重建数据库必须同步清理对应缓存。**Redis DB0 未获授权，本轮未读取、未修改、未清空**；若改用默认 `local-tenant` 连接 DB0，需另行授权并处理陈旧缓存。完整证据与边界见[测试计划 §0.5](./global-identity-login-test-plan.md)。

**未完成的产品功能**：ACC-06 企业 OAuth 目录 Person 首次认领已有后端闭环：仅合格的企业 OAuth 会话可申请短时单次票据、验证个人联系方式并首次激活全局凭证；锁后重验关联状态，提交后撤销旧会话。ACC-07 已在当前工作树实现：目标全局账号需用密码验证并通过节流检查；服务端把短时关联票据绑定到企业来源认领证据和目标凭证版本；完成时锁定双方 Person、重验企业 OAuth 会话/Provider/绑定/成员证据，拒绝同租户已有目标关联，并通过条件更新只改当前企业成员的 `person_id`，提交后撤销该成员的旧会话。Web 企业个人页提供确认流程，密码和票据仅驻留组件状态。旧 `/api/auth/login/binding/complete` 仍是旧绑定流程，不能替代此实现。当前自动化证据见[测试计划 ACC-07 记录](./global-identity-login-test-plan.md#acc-07-既有全局账号关联当前工作树回归)；真实数据库并发语义、共享 Redis、多租户端到端和完整发布验收仍未完成。邀请接受已对已有企业成员关联返回专用冲突码 `auth.19032`，无效/过期邀请统一为 `auth.19013`（并发锁后重验同样使用该冲突码，见测试计划 §0.4.4）；旧 `/accept` 在找不到全局账号时返回 `auth.19034`，不再创建 Person（见 §0.4.5；当前构建已在隔离 PostgreSQL/Redis 单实例用真实 HTTP 重验，邀请保持 PENDING 且未写 Person）。企业 OIDC 的显式企业代码匿名发现/选择已有代码与聚焦回归（`getAuthConfig(tenantCode)` 只解析该企业的完整 OIDC 配置并返回 `oidcEnabled`，Web 登录页按该布尔值展示企业 OIDC 入口）；企业 OIDC 尚未有真实 IdP 或隔离 PostgreSQL/Redis 端到端 OIDC 记录；企业 GitHub/微信 OAuth 的企业作用域后端 prepare/callback、认证配置发现及 Web 独立企业入口已实现并有聚焦自动化，但同样没有真实 OAuth 提供商或浏览器 E2E（见测试计划 §0.4.7）。移动端已接入 `ACCOUNT_ONLY` 短时凭证在 React 内存中的 lease、过期/清除、三种凭证登录结果承接，以及邀请令牌输入和专用接受请求；仅在服务端明确 `ACCEPTED` 后清除受限凭证并提示重新登录，未将其保存为企业会话。仍未实现完整个人账号自助承接；新增 Mobile App/屏幕集成只具备自动化代码级证据，未做完整端到端、React Native 渲染或目标设备验收。Web 的 GitHub/微信入口按平台与企业分为独立按钮：平台按钮发送 `PLATFORM`，仅在企业配置完整启用时出现的「企业 GitHub」「企业微信扫码」发送 `ENTERPRISE`；企业 OIDC 入口只在目标企业存在完整启用配置且系统开关开启时出现，且 `scope=PLATFORM` 的 OIDC 请求被显式拒绝。旧 OAuth 解绑及部分兼容登录路由返回升级错误。新租户创建不再接收管理员用户名或密码：创建接口只完成基础模板并进入 `WAITING_BOOTSTRAP`，平台控制面可为首管生成受控邀请（服务端自动补 ADMIN 角色与 ROOT 组织，仅平台入口可用），已有已验证全局账号经受限会话接受后建立唯一 `TENANT_BOOTSTRAP` 成员关联并重跑激活步骤切换为 `ACTIVE`；旧 `/accept` 不为待首管租户现场创建密码 Person。该首管闭环目前只有后端服务/步骤与前端类型构建证据，尚未在真实 PostgreSQL/Redis 或 Control 浏览器端到端验收，其他受控认领契约仍未实现。没有跨 Host 自动迁移业务令牌，也没有业务到控制面的自动 handoff。

**未完成的发布/迁移验收（与功能缺口分列）**：PostgreSQL 已在隔离临时库和经授权清空的本地目标库完成当前 SQL 空库建库、首次启动播种、默认种子安全状态及受控 bootstrap 真实验证；未证明 MySQL 空库重建，没有做存量/生产数据迁移或升级演练；未完成 Caffeine 单实例与 Redis/多实例对照（统一登录票据与新找回服务的证明需 Redis，OAuth 状态按模式有不同实现）；未验证真实 SMTP/SMS、OAuth IdP、移动真机/平台回调、可信 Gateway/Host/代理链路。需依[验收矩阵](./global-identity-login-test-plan.md)保留具体证据，不得由单测、静态 SQL 检查、编译或局部真实冒烟推定通过。部署边界、种子账号环境变量和“不要直接重跑 init SQL”的说明见[使用/部署指南](../projects/nebula/tenant/usage-guide.md#72-全局身份登录部署与验收边界)。

## 1. 范围和完成定义

- Web 只有一套业务登录表单：裸域 `http://localhost:5173/login` 不预设企业，企业代码可选；企业域名由后端锁定企业。复用现有业务登录页和组件，不保留一套“统一登录”表单。单租户部署同样使用全局账号，只固定目标为默认企业。
- 用户名、手机号、邮箱的认证主体都是 `auth_person`：用户名 + 密码、已验证手机/邮箱 + 验证码。手机号/邮箱不默认接受密码；租户工作联系方式不作凭证。企业成员保留自己的昵称、工作联系方式、组织和角色；删掉 `auth_user.username` 和 `auth_user.password`。
- 平台 OAuth 与企业 OAuth 都支持首次使用，不要求先手工绑定。**验证外部身份、注册全局账号、加入企业是三件事。** 平台 OAuth 首次自动注册；企业 OAuth 首次按邀请/自助入驻策略创建成员，不能让企业管理员担保全局身份。
- 默认生成全局唯一用户名、**不设置初始密码**。同批交付用户名自助修改、首次设密、后续改密/找回、OAuth 绑定/解绑、已有全局账号认领、无企业账号页、邀请与首管初始化。不采用共享默认密码，不留“暂时必须手工改数据库”的路径。
- 这里的“平台 OAuth”指由平台管理、用于认证业务全局账号的第三方配置，不是控制平面登录。`control` 只接受在控制面发起的平台管理员账号 + 密码；退役当前 Web → Control 的 handoff 发行和兑换入口，既有链接引导到控制面正常登录，不与业务会话互换。
- 覆盖已有 GitHub Web、微信 Web、微信小程序（按原渠道支持范围），企业自带应用/IdP 独立配置。新增通用企业 IdP 时以 OIDC 为标准接入类型，沿用标准库；本计划把企业 OIDC 纳入同批验收，不扩展到 SAML、任意 OAuth2 端点兼容、目录同步或跨企业免密切换。

## 2. 模型和持久化约束

术语区分：**全局账号**是本人跨企业使用的身份；**企业成员**是本企业的业务归属和权限载体；**外部身份**是某个身份来源验证过的用户标识；**认领**是当前企业成员经验证后关联到本人全局账号，不是转移企业权限给另一个人。下文用“控制平面”专指 `control`，避免与“平台 OAuth”混淆。

| 对象 | 目标设计 | 约束 |
| --- | --- | --- |
| `auth_person` | 全局用户名、个人验证联系方式、全局状态、可空 `password_hash`。生成用户名不含外部标识或联系方式；按统一规则归一、校验和查重。 | 两种数据库执行等价的唯一性规则；重名由唯一约束裁定，生成名冲突有限重试。改名不改变 ID；旧用户名失效；昵称不随改名变化。 |
| `auth_user` | 企业成员 ID、昵称、组织/角色、成员状态、工作联系方式。 | 不写、不读租户用户名和密码。若兼容业务 DTO 的 `username`，从该成员所关联的全局账号只读投影；租户下查询、分页、搜索和导出不能扩展到别家。未激活成员的个人标识按权限脱敏或省略。 |
| `auth_person_user` | 一人一企业一条成员关系，保留邀请、自助入驻、待认领、撤销等来源或状态。 | `person_id + tenant_id`、`tenant_id + user_id` 唯一。租户角色和业务外键仍指向原成员 ID；仅认领不会改变企业、角色或组织。 |
| `auth_external_identity` | 平台外部身份 → `person_id`。 | `namespace_type + namespace_id + external_subject` 唯一且非空；只允许平台信任配置写入/查询此作用域。 |
| `auth_oauth2_account` | 企业外部身份 → 该企业 `user_id`。 | `tenant_id + provider_config_id + namespace_type + namespace_id + external_subject` 非空且唯一；关联必须属于同租户。禁止按裸 `providerUserId` 回退匹配。 |
| Provider 配置、会话及审计 | Provider 配置区分平台/企业所有权及实际配置 ID；会话存 `personId`、必要时 `tenantId/userId`、认证范围、来源及验证时间；事件记录稳定 ID、作用域和结果。 | 配置所有权不能通过数据平面改写；改密、禁用与撤销走相应的会话失效规则；不记录凭证、原始票据及原始第三方资料。 |

外部身份键：GitHub 用可信 GitHub 来源 + 稳定用户 ID，不用登录名；微信用 `AppID + openid`，本次不做跨 AppID 自动合并，不在 `unionid` 和 `openid` 间切换主键；OIDC 用校验后的 `iss + sub`，精确匹配，不对外部标识做大小写折叠。配置 ID 表示授权配置，不替代身份命名空间。原应用仅轮换 Secret 可保留绑定；更换 AppID、Issuer 或影响主体标识的客户端注册时，应视为身份范围变更，不悄悄复用旧绑定。

企业直开账号时使用**未激活全局凭证的目录记录**关联成员，供全局用户名投影和成员归属使用。逻辑上将“全局凭证已激活”单独表示，不等同于账号启用/禁用状态。它不接受全局登录/找回，不预占第三方返回的手机或邮箱；只有完成独立的平台验证后才能激活。成员关系在允许入驻时可用于本企业会话，禁止把这个状态当全局认证已通过。

## 3. 登录与账户生命周期

### 3.1 确定本次目标，再决定如何签发会话

| 入口 | 后端判定 | 平台凭证验证成功后的结果 |
| --- | --- | --- |
| 多租户裸域、企业代码空白 | `UNSPECIFIED`；不使用品牌默认、上次选择或前端猜测。 | 按有效、允许本次登录方式的成员关系：0 → `ACCOUNT_ONLY`；1 → `TENANT_SESSION`；N → `TENANT_SELECTION_REQUIRED`。 |
| 多租户裸域、显式企业代码 | 归一化后精确选择；无效、停用或未完成开通不视为留空。 | 只检查该企业；有资格即建立会话，无资格可提示接受该企业邀请，绝不列出其他企业。 |
| 企业域名 | 后端按可信 Host / 可信代理解析并锁定；冲突的显式企业代码拒绝。 | 同显式目标；UI 显示锁定企业，不提供切换输入框。 |
| 单租户部署 | 固定配置中的默认企业；一致的冗余代码可兼容，冲突值拒绝。 | 必须存在启用的默认企业成员关联；不自动给访客入企，不返回租户选择。 |

`ACCOUNT_ONLY` 是受限个人会话，不是企业会话或管理员会话：仅开放本人资料、凭证管理（敏感动作仍需近期校验）、接受邀请与退出；拒绝租户业务接口。有效的显式目标未获得访问资格时不发业务会话、不返回候选；若本次平台 OAuth 刚创建账号，返回受限个人会话及目标企业入驻提示，保证新账号有承接页面。无效目标在授权前拒绝，不发起第三方授权或建号。

选择结果只在全局认证成功后返回，票据短时、一次性，限本次身份、候选和发起客户端；兑换时重新核对租户状态、入驻状态、成员和登录策略。跨域使用现有受限交接能力，目标域来自服务端确认的企业入口，客户端不拼域；不通过 URL 或浏览器持久存储传递业务访问令牌。业务会话的租户取自会话，不因后续 Host、请求头或浏览器缓存变化而切换。

### 3.2 平台 OAuth：首次自动注册，已知身份不重复创建

1. 根据登录入口保存目标（可为空）、平台作用域与固定配置；服务端换取并验证外部身份。按命名空间查 `auth_external_identity`。
2. 命中有效绑定：以关联的 `auth_person` 完成认证，不改既有用户名、密码、昵称或联系人。不因禁用、撤销、配置停用或查不到登录资格而把已知身份当新用户；需显式解绑的记录保留撤销语义，再绑定必须验证本人。
3. 首次没有绑定：默认在一个事务中创建非管理员 `auth_person`、生成用户名、写平台外部绑定；`password_hash = NULL`。第三方联系方式仅作资料候选，不以相同邮箱/手机号合并，也不据此设置找回通道或验证状态。并发首次登录复用同一个成功结果中的账号，不遗留孤立行；建号事件成功提交后只发一次。
4. 然后走 §3.1。指定企业并不等于自动入企；只有有效邀请或该企业明确开放对应自助入驻时，才创建普通成员、关联和最小权限。已有撤销/禁用成员不能走自助创建绕回去。
5. 已有全局账号但尚未绑定外部身份的人，可从已有账号发起经全局再验证的绑定流程；如果外部身份已另建账号，不能凭 OAuth 回调、相同联系方式或“确认”直接转移。无成员的误注册账号可在分别验证两个账号后，显式关闭误注册账号并把该绑定转给目标账号，原子提交并撤销误注册账号会话。已有成员的两个账号不在普通自助中自动合并：先按已有成员关系明确处理冲突，未经本人核验不得覆盖账号、丢弃成员或合并权限。

### 3.3 企业 OAuth：可自动入驻，但只认证本企业成员

1. 发起前必须确定企业、实际企业拥有的 Provider 配置、渠道和用途；裸域留空不提供企业 OAuth。如果采用平台管理配置，应显式走平台 OAuth 按钮和作用域，不能在企业配置缺失或禁用时悄悄转为平台授权。企业 OIDC 在服务端保存已审核的 Issuer、注册客户端及准入策略；授权范围只用于登录所需字段，不保存 Provider 访问令牌来冒充 Nebula 会话。企业目录组限制如启用应作为明确的准入条件，不映射到管理权限。
2. 命中本企业、本配置的绑定，要求企业、成员、关联和关联的目录账号状态都有效，只签发本企业会话。它不允许列出其他企业、改全局用户名/密码、绑定全局 OAuth、在其他企业兑换会话或登录控制平面。每次刷新继承同一认证范围；一步全局范围提升必须有独立的全局认证依据。
3. 首次未命中：有有效邀请/预关联时，仅在符合该邀请的验收条件后完成绑定；无邀请时，由**本企业该 Provider**的自助入驻策略决定。默认不开放企业自助入驻，企业显式启用后默认自动创建成员、未激活的全局凭证记录和关联，授予普通成员权限；策略关闭则引导接受邀请，不写半成品。角色或管理员权限不得由外部昵称、邮箱域或普通声明自动产生。
4. 当事人在企业会话内发起认领，短时事务绑定本人会话、企业成员和用途。**已有全局账号**：独立认证该全局账号，核对同企业是否已有另一成员；不冲突时原子更新成员归属，保留 `userId`、企业角色及企业 OAuth 绑定。**没有全局账号**：通过平台独立验证个人联系方式（完全受该企业控制的断言不算），激活当前目录记录，再可设置全局凭证。验证时联系方式若已归属其他账号，转已有账号验证，禁止按同值自动接管。冲突需由用户/管理员走已有成员处理规则，不合并角色、不自动重绑、不删除业务数据。
5. 企业自助认领只对未激活且从未完成认领的目录记录有效；目标已激活的成员不得经企业 SSO 再次转移。校验认领票据和写成员归属作为一次事务，成功后失效旧成员会话并重新签发。企业 SSO 之后依旧只登录本企业；全局认证结果如需进入其它企业，走独立的全局登录目标解析。旧目录记录清理由引用状态决定，不把它变成第二个可登录账号。

### 3.4 账号自助及运维闭环

- 改用户名、首次设密、修改绑定和敏感账号操作校验近期的全局认证；无密码账号可用已绑定的平台 OAuth 或已验证个人联系方式重新验证。首次设密不要求旧密码，已有密码账号保留旧密码校验或走独立找回流程。密码登录对未设密账号给通用失败；找回只使用本系统验证的联系方式。添加或换绑个人手机号/邮箱时先验证新值，不因已有会话或第三方返回值而标记已验证；新联系方式占用时不覆盖其所有者。
- 解绑前按当前**可用**登录方法计算剩余凭证（不把企业 OAuth、禁用 Provider、未验证联系方式算进去）。并发改密/解绑/解绑按账号串行或等价约束处理，不能同时移除最后一个可用全局凭证。保留审计和明确的恢复流程。
- 全局禁用或找回重置按策略撤销全局和企业会话/票据；停用某家企业、成员或关联只影响对应企业；企业 Provider/绑定被停用时撤销或拒绝续期依赖其认证的会话，不能影响其它企业。用户名修改无需改变成员 ID；统一刷新用户名投影及相关缓存。
- 管理员停用 Provider 与用户解绑是不同操作。平台停用或替换 Provider 前提供影响预览：仅有该凭证的账号需先绑定其他方式，或走受控恢复；不能只比较绑定数量。企业 Provider 更换后要求重新授权/绑定，已确认的企业成员 ID 保留。
- 租户管理员只管理本企业成员资料、权限、邀请和登录策略；不重置全局密码、不改全局用户名或个人联系方式。新企业首管通过受控邀请绑定明确全局账号；单租户新库有可用首管初始化路径，不为每家企业生成共享 `admin`/密码。控制平面管理员保持独立权限和初始化渠道。

## 4. 服务边界与接口改造

接口命名除已存在路径外是计划语义；首个实施阶段固化 OpenAPI、错误语义、缓存失效和回调方式，避免三端各自发明协议。

| 边界 | 计划 |
| --- | --- |
| 匿名登录初始化 | 复用或调整 `GET /api/auth/get-auth-config`，返回后端入口上下文（裸域可选/企业锁定/单租户固定）、允许的方法和公开品牌，不在未指定租户时拦截登录表单；客户端不能把品牌标签当授权。业务 `frontend/init` 的其它数据仍按权限约束。 |
| 业务认证 | `POST /api/auth/login` 作为主入口，统一凭证类型与结果分支；验证码发送沿用独立入口但绑定标识、目的和显式目标。业务登录/发送/授权准备请求用显式公开 `tenantCode`（JSON 或受控查询参数），不依赖网关透传 `X-Tenant-Code`。旧请求 DTO 如需继续接受，适配到同一新逻辑，不回退查租户凭证。 |
| OAuth 事务 | 开始时固定 `scope/configId/tenantTarget/channel/purpose`、客户端、回跳目标、有效期。后端消费一次性状态、核对实际授权来源与配置，再走相应绑定服务。标准 OAuth/OIDC 使用标准客户端的状态保护、PKCE/nonce 及签发方、受众、时效校验；仅允许已登记的 Provider/回调规则。微信小程序依据已登记 AppID/渠道与目标一致性校验，不套浏览器回调。 |
| 租户选择与会话 | 延续 `POST /api/auth/tenant-selection/continue` 的用途，声明 `TENANT_SESSION`、`TENANT_SELECTION_REQUIRED`、`ACCOUNT_ONLY`、企业邀请/认领下一步等结果；响应不能把无租户会话误编成企业管理员会话。把认证范围及验证信息保存在服务端会话而非客户端声明。 |
| 自助与成员管理 | 在账号服务明确改名、首次设密、修改/找回密码、绑定/解绑、激活/认领；在成员服务提供邀请、开通与企业状态管理。确保个人账号页和企业会话各自能完成允许操作，拒绝直接按客户端输入 personId/userId 授权。 |
| 页面及旧入口 | `/login/unified` 仅重定向至 `/login` 并保留经校验的 return path；`/api/auth/unified-login`、旧全局/本地方式接口按新契约提供短期适配或明确退役错误。登录别名不应用旧认证，也不能向未升级客户端返回它认不出的会话类型并假装登录成功。旧 token、旧票据不迁移。 |

兼容优先级：保留旧页面地址跳转；旧业务 API 仅在请求及响应都可无歧义兼容时保留适配，否则返回明确升级提示。新版 Web、Mobile、SDK 与服务端同批发布；已发布但不支持个人/候选结果的移动端不允许把该结果落为业务会话。控制面旧 handoff 不适配。

## 5. 实施顺序与各阶段产出

所有阶段在同一发布范围内完成；只登录页面或只改 DDL 都不能独立上线。按仓库约定从 `master` 开独立功能分支，不混入已有异常/日志和文档工作；每阶段先落对应的失败用例，再实现。

| 顺序 | 工作包 | 产出、验收入口 |
| --- | --- | --- |
| 0 | 规范与契约 | 修改多租户、安全、数据库和接口相关规范；确定公开错误码/i18n、登录结果类型、旧端能力兼容表及 Provider 范围，确认各端使用同一个登录目标语义。先落登录/会话/A-B 隔离的契约测试。 |
| 1 | 表结构、种子与读模型 | 更新 MySQL/PostgreSQL 全新初始化表、数据和约束；去掉成员本地凭证；改 DAO/Mapper、列表搜索、事件、缓存、登录记录与序列化；建立首管、单租户默认成员和邀请流程。覆盖 DB、MEM 用例。 |
| 2 | 平台认证与会话授权 | 收敛 `LoginServiceImpl` / `UnifiedLoginService`，调整 `TenantContextFilter` 及匿名初始化；密码/验证码、选择、个人会话、刷新/撤销共用政策检查；拆除旧本地登录和旧绑定挑战作为必经路径。覆盖 RES、AUTH、SESSION 用例。 |
| 3 | OAuth 与账号自助 | 规范化外部身份和作用域解析；平台首次注册、企业入驻、并发幂等、邀请/认领、Provider 配置、改名、设密/找回、解绑以及审计同批落地。覆盖 OAUTH、ACC 用例。 |
| 4 | 客户端及兼容 | 复用 Web 登录表单，调整回调/选择/个人账号承接和无权限提示；移动端、共享 SDK API 类型、嵌入 `AuthService` 及独立 `control` 回归；同步 Admin 界面和双语文案。覆盖 WEB、CLIENT、OPS 用例。 |
| 5 | 联调、发布与回退演练 | 双数据库清库装载、网关/单体、多实例、沙箱 Provider/设备验收；更新 Auth/Tenant/移动文档、发版记录、重建指南及测试证据。所有阻断项通过再合并和发布。 |

## 6. 实施落点和风险提醒

- 对照[当前多租户规范](../spec/12-multitenancy.md)和[旧 OAuth 身份调研](./oauth2-identity-tenant-resolution.md)。旧调研的“发起 OAuth 前必须选企业”只继续适用于企业自有配置/已指定目标；平台 OAuth 裸域允许空目标，新契约以本计划落实后的规范为准。
- 当前全量初始化 DDL 已对齐 PostgreSQL 与 MySQL 的平台三元键和企业五元键；身份键字段为非空且拒绝空串，使用精确比较规则，并保留撤销身份键。旧说法只适用于历史脚本/旧库，不能据此推断存量 schema 已迁移。实际数据库版本、排序规则、约束行为及并发冲突回读仍未验收；同时不得按第三方手机号自动关联租户成员。Mockito 和静态 DDL 契约不能替代真实双库并发验证。
- 后端主要入口：[认证控制器](../../nebula-auth/nebula-auth-local/src/main/java/cn/cloudomni/nebula/auth/controller/LoginController.java)、[统一认证服务](../../nebula-auth/nebula-auth-core/src/main/java/cn/cloudomni/nebula/auth/service/UnifiedLoginService.java)、[租户过滤器](../../nebula-auth/nebula-auth-core/src/main/java/cn/cloudomni/nebula/auth/security/TenantContextFilter.java)、[会话签发](../../nebula-auth/nebula-auth-core/src/main/java/cn/cloudomni/nebula/auth/service/impl/DefaultLoginSessionService.java)、[OAuth 登录](../../nebula-auth/nebula-auth-core/src/main/java/cn/cloudomni/nebula/auth/service/impl/OAuth2LoginServiceImpl.java)、[账号自助](../../nebula-auth/nebula-auth-core/src/main/java/cn/cloudomni/nebula/auth/service/impl/PersonAccountServiceImpl.java)。区分本地实现与 auth-remote/服务端代理的契约边界。
- 客户端主要入口：[Web 登录页](../../web/src/pages/login/index.tsx)、[Web 认证 API](../../web/src/api/auth.ts)、[移动端登录服务](../../mobile/src/auth/login-service.ts)、[共享认证类型](../../packages/client-sdk/types/auth.ts)和[端点定义](../../packages/client-sdk/endpoints.ts)。兼容宿主提供的登录服务、自定义路由、额外登录方式和成功回调，不静默调用宿主未实现的方法；不更换 UI 框架。
- [网关配置](../../nebula-gateway/nebula-gateway-service/src/main/resources/application.yml)目前会剥离 `X-Tenant-Code`。保留剥离行为；公开企业选择用显式业务字段，可信域名映射配置另行验证。Vite 本地代理直连成功不能代替真实网关和企业 Host 验收。
- 新库以[双方言初始化规约](../sql/README.md)为准。实现时移除新库旧列/索引和已退休逻辑，不改历史发布版脚本、不写存量回填。切换前暂停入口，安装匹配版本的服务和客户端，用专用库重建并验证种子/首管后再恢复访问。任何生产清库另行授权；不能在新库上回滚旧服务。回退应整体切回保留的旧环境/备份（如存在），不混跑新旧会话和不同 schema，否则保持维护状态。
- 交付证据：测试用例 ID → 自动化测试/人工记录 → 版本和环境。最低要求包括一次真实代理链路、两个实际数据库、两种会话缓存模式、Web + 移动支持渠道；重建不是只跑 H2 或静态 SQL 扫描。没有测试环境/Provider 授权时显式记录为未通过的发布前阻断项，不能标已验收。
