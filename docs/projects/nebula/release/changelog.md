---
title: Changelog
format: md
---

# Changelog

所有项目的重要变更都会记录在本文件中。

格式基于 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [Semantic Versioning](https://semver.org/spec/v2.0.0.html)。

## [Unreleased]

### Fixed

- **侧栏主题一致性**：侧栏在浅色模式下使用浅色菜单与主题容器背景，在深色模式下使用主题目录配置的侧栏颜色和深色菜单，避免侧栏与当前显示模式不一致。
- **旧版个人账号链接**：`/account`、`/account/profile`、`/account/security` 和 `/account/tenants` 统一跳转到个人资料页 `/profile/info`，不再携带已停用的 `tab=platform` 参数。

### Changed

- **找回密码邮件**：自助找回密码改用 `EMAIL_PASSWORD_RECOVERY_CODE`，其他邮箱验证码仍用 `EMAIL_VERIFICATION_CODE`。已有库须在部署新版认证服务前按数据库方言执行对应版本的 `28-password-recovery-email-template.sql`（开发期位于 `docs/sql/unreleased/{mysql,postgresql}/`），无需重跑 0.4.0 脚本。
- `nebula-storage`：文件内容摘要统一迁移为 64 位小写十六进制 SHA-256，覆盖普通上传、分片上传、合并校验、内容锁和后端迁移。该变更不兼容历史 MD5，不提供运行时双算法读取或自动回填；上线前必须完成现有 `fileHash` / `partHash` 的全量重建，并按新摘要重建依赖的去重/定位数据。
- **存储上传统一改为服务端中转**：浏览器上传统一进入服务端临时区，业务保存后由后端绑定并转入正式区；删除 `storage_upload_task.upload_mode`、`object_key`、`expire_time`。已有数据库执行 `docs/sql/unreleased/{mysql,postgresql}/27-storage-remove-direct-upload-columns.sql` 前，须先盘点并清理 quarantine 前缀下的遗留对象；SQL 不会删除对象存储对象。

### Breaking

- **移除对象存储浏览器直传链路**：调用方需改用服务端临时区上传及后端绑定流程；旧直传字段和相关任务过期时间列将由升级脚本删除。

## [0.4.0] - 2026-12-27

### Changed

- **固定缓存 TTL 集中配置**。字典、系统参数、通知、认证查询、签名下载计数与国际化覆写缓存统一使用 `nebula.cache.caches.<cacheName>.ttl-seconds`，原模块级固定 TTL 配置迁移到对应缓存名。模板与独立服务示例保留各缓存现有默认值，国际化覆写缓存使用 `frontendI18nOverrideCache`，默认 600 秒。

- **存储下载策略统一为 proxy / direct / CDN**：下载模式从对象存储 provider 配置中抽离，新增 `storage.download.*`，默认 `proxy`；`direct` 仅调用支持的对象存储原生预签名能力，不支持时明确失败且不回退。CDN v1 支持腾讯云 CDN Type A 与阿里云 CDN Type A，签名有效期由应用侧策略配置，同时受 CDN 云侧 TTL/鉴权配置约束。CDN 无签名 URL 可转发给任何持有者，配置时必须提示风险；CDN 模式禁止自定义 `filename`，传入时明确失败。初始化 SQL 更新新参数并清理旧 `storage.backend.direct-download-*` 参数；已有预览环境无自动迁移，需显式选择新模式。算法依据见[签名研究](../../../plan/storage-cdn-signing-research.md)。

### 📝 文档与注释

- **按开发规范补齐 Java Javadoc 并同步文档差异**：所有 public 类、public 方法补齐中文 Javadoc，补充 `@param`/`@return`、Controller 入口路径与配置字段说明；同步 `notify/overview.md`、`notify/index.md`、`notify/ddl.md`、`auth/ddl.md`、`auth/business-capabilities.md` 至选人方案、投递目标与批次历史口径，新增 `notify/code-alignment.md` 记录差异点与未实现边界。升级时需执行 `docs/sql/unreleased/{mysql,postgresql}/26-notify-delivery-targets.sql`。

### ⚠️ 破坏性变更（Breaking）

- **认证/租户事务邮件统一迁到通知模板**：`AuthEmailNotifier` 不再读取 classpath 邮件模板，改为通过新增 `AuthTemplateEmailSender` SPI 从 `sys_notify_template` 的 EMAIL 变体渲染并复用通知模块的邮件通道发送。删除 `nebula-auth-core` 的 `templates/email/auth/*`、`nebula-notify-core` 的 `templates/email/notify/verification-code-*`、`BuiltinEmailVerificationCodeSender` 以及 `AuthEmailNotifier.sendPasswordReset`（无生产调用方）；短信等扩展验证码通道继续使用 `VerificationCodeSender` SPI。已有库需执行 `docs/sql/unreleased/{mysql,postgresql}/25-notify-auth-transaction-templates.sql` 补齐平台模板。

- **通知发送请求改为 `deliveryTargets`**：删除 `/api/notify/send` 请求中的 `channelTypes`、`receiverUserIds`、`channelTargetIds`；调用方需迁移为引用投递目标或提交内联选人规则/渠道。空目标列表使用模板默认投递目标，无默认目标时拒绝发送。

- **种子管理员凭证改为初始化 SQL 内置，并拆分默认租户管理员与平台管理员**：删除 `SeedAdminBootstrapRunner` 与 `SeedAdminCredentialDao`，不再读取 `NEBULA_AUTH_BOOTSTRAP_SUPERADMIN_PASSWORD` / `NEBULA_AUTH_BOOTSTRAP_ADMIN_PASSWORD`。`docs/sql/init/{mysql,postgresql}/02-init-data.sql` 创建两个全局账号并内置初始密码 `12345678`（BCrypt 哈希、`credentials_activated=1`）：`admin`（`platform_admin=0`，通过 `auth_person_user` 的 `ACTIVE` 关联绑定默认企业 `ADMIN` 成员并写入 `verified_at`，只能登录默认租户数据平面）与 `platformadmin`（`platform_admin=1`，没有任何 `auth_user` / `auth_person_user` 关联，只用于控制平面 `/api/auth/platform-login`；单租户模式下没有租户数据可见性，也不出现在租户用户列表）。旧 `superadmin` 种子账号与“超级管理员”概念不再存在，统一为平台管理员 / `platform_admin`。仅影响新建库；已有库不重跑初始化 SQL，部署后应尽快修改默认密码。

- **移除租户 RBAC 的 `SUPER_ADMIN` 角色短路**：前后端权限判定只保留 `ADMIN` 角色免检，`SUPER_ADMIN` 不再自动放行，相关权限需显式授予；`superRoles` 配置项更名为 `adminRoles`，同步清理文档、注释与测试命名。

- **`auth_person` 凭证列改名**：`password_hash` → `password`、`email_normalized` → `email`、`phone_normalized` → `phone`，列语义不变（`password` 仍存 BCrypt 单向哈希，`email` / `phone` 仍存规范化值）。初始化 SQL、未发版联系信息迁移、实体与文档同步更新；已有库升级执行 `docs/sql/unreleased/{mysql,postgresql}/23-auth-person-column-names.sql`。同时补齐 `auth_person` 文档 DDL 中缺失的 `credentials_activated` / `credentials_version`。

- **移除登录与验证码兼容层**：删除旧 `/api/auth/unified-login`、`/api/auth/person-login`，不再支持租户本地用户名密码/验证码兼容行为。全局密码登录使用 `/api/auth/login`；全局 person OTP 使用顶层 `/api/auth/send-phone-code`、`/api/auth/send-email-code`、`/api/auth/phone-login`、`/api/auth/email-login`，发送登录验证码时用途为 `PERSON_LOGIN`。旧请求可能先被租户或认证过滤器拦截，不保证固定 HTTP 状态。找回密码、注册联系方式验证和账号联系方式变更验证码不变。参见[登录接口说明](../tenant/usage-guide.md)。

- **SaaS 公共能力重构（0.4.0）：平台作用域 `tenant_id='0'` + 租户覆盖，`__system__` 直接删除，不设过渡期。**
  - 新增 `TenantScopes.PLATFORM`、`PlatformConfigStore`、`PlatformConfigChangedEvent`、`PlatformConfigCacheEvictor`（`SCAN`+`UNLINK` 前缀清理）；删除 `TenantProperties.systemTenantId`、`TenantContext.runAsSystem/configureSystemTenantId/isSystemTenantId`、`TenantResolver` 的 `SYSTEM_TENANT_ID` 分支。
  - 字典/参数/任务参数/通知模板/登录 provider 统一"平台行 + 租户覆盖"；字典按 `platform_item_id` 合并、参数三级回退、任务 fanout 每租户一次、通知模板按 `platform_template_id` 合并。
  - `scheduler_job` 定义行收敛到 `tenant_id='0'`，新增 `scheduler_job_param`；Quartz `JobKey/TriggerKey` 从 `tenantId:jobCode` 改为 `0:jobCode`。
  - 存储历史上新增对象存储直传 SPI（`supportsDirectUpload`/`presignPut`/`stat`）、`storage_quota_usage`、租户配额 `auth_tenant.storage_limit_bytes` 与 quarantine 清理作业；直传 SPI 和 quarantine 流程后续已移除，租户配额能力保留。
  - 参数密文 AAD 改为 `tenantId:paramKey`，**必须**执行 `param.encrypt.scope-migrate` 作业一次性重加密；不保留旧 AAD 双读。
  - 删除 `TenantResourceProvisioner`、`DictTenantDataProvisioner`、`ParamTenantDataProvisioner`、`NotifyTenantDataProvisioner` 与 `TenantDataProvisioner` SPI；新开户走 `TenantProvisioningService` 的 12 步步骤表与状态机。
  - 数据迁移：`docs/sql/unreleased/{mysql,postgresql}/14~15` 为一次性破坏式脚本（含 `__system__` 物理删除），`99-verify-saas-platform.sql` 为迁移后校验；执行前必须物理备份。
  - 调度触发器共享 `0:jobCode`，租户停用不暂停触发器，执行期把该租户记 `SKIPPED`；平台行写入返回 `false` 抛 `scheduler.27015`，不再对账引擎。
  - 数据平面任务定义改为只读（`PUT /jobs/{code}` 返回 `405`）；参数、字典、通知模板、登录 provider 都返回来源标记，租户可恢复平台默认。
  - 控制平面租户详情补开通步骤与配置覆盖页签，新增平台配置审计查询。

- **业务错误码 API 改为完整字符串，无旧码兼容**。例如原 `"10004"` 改为 `"auth.10004"`；原 `"01030001"` 按来源区分为 `"crypto.01030001"` 与 `"tenant.01030001"`。响应 `code`、日志 `code`、i18n 查找用同一个值。客户端必须改为精确匹配完整字符串；成功 `"0"`、通用失败 `"1"` 不变。
  - Java 接入方的 `IErrorInfo` 实现改为仅提供 `getCode()`，直接返回完整字面量；`getModule()`、`getMessageKey()` 和 `getMessage()` 不再提供。`BusinessException` 保留 `getErrorCode()`，不再另存 `messageKey` 或 `defaultMessage`，也不再提供只传字符串消息的构造器。
  - 本地业务异常使用 `IErrorInfo` 构造器，按租户覆写 → 基线查词，缺翻译时 `ApiResult.message` 返回完整错误码。仅在跨服务透传已翻译文案时用 `BusinessException.raw(code, translatedMessage[, cause])`；文案原样返回且只随堆栈记录，日志正文不重复打印。
  - 现有 bundle 词条、通用 i18n API 的 `messageKey`、数据库的 `message_key` 及其值不变，无需 DDL 或数据迁移。

### Added

- **通知选人方案与投递目标**：新增 Auth 选人方案及 Notify 投递目标管理；支持用户 SITE/EMAIL、额外邮箱与 webhook 组合，发送目标可整体覆盖模板默认目标。即时发送预检后创建批次并关联发送记录，管理端可查批次和记录历史。计划发送、取消、retry 与 UNKNOWN review 暂不提供。已有库执行 `docs/sql/unreleased/{mysql,postgresql}/26-notify-delivery-targets.sql`。

- **多租户统一登录**：Web 支持以平台用户名密码或已验证的全局邮箱、手机号验证码登录；多企业关联通过短时一次性票据选择企业。平台管理员可使用一次性票据交接到独立控制台。租户注册可验证与工作联系方式分离的全局联系方式，已有库需应用 `16-auth-person-contact-identifiers.sql`。详见[多租户使用方式](../tenant/usage-guide.md)和[配置说明](../tenant/configuration.md)。
- **统一登录页企业代码跳转入口**：裸域多租户登录页新增独立「企业登录」入口，用户输入企业代码后由后端解析目标企业并返回其专属登录页绝对地址，前端校验地址为 http/https 后跳转；地址只由服务端租户主域名/入口模板生成，不接受客户端传入地址。新增匿名接口 `GET /api/auth/tenant-login-entry?tenantCode=`、`TenantLoginEntryService`、`TenantLoginEntryDto` 与错误码 `auth.19035`；路径已加入 `AuthProperties` 与 `TenantContextFilter` 的匿名/可选 Host 白名单。原有统一登录页内联企业代码直接登录能力保留。仅完成自动化测试，未做真实网关/租户 Host 浏览器端到端验收。
- **全局身份登录基线（尚未完成整体验收）**：业务登录使用 `auth_person` 的全局用户名密码、已验证个人手机号/邮箱验证码；通过 `auth_person_user` 检查企业成员资格，工作联系方式不作全局登录凭证。裸域企业代码可选；锁定的企业 Host 和单租户默认目标不允许被覆盖。裸域有多个可登录企业时使用短时一次性选择票据。企业 OAuth 仅使用本企业配置，平台 OAuth 的后端作用域与配置独立。控制面仍只接受平台管理员用户名密码，退役业务 Web 到控制台的 handoff。
  - **已落代码但尚未证明全链路**：Web 有一张业务登录表单和选择结果处理；注册 Web/API 使用全局用户名、显示名和密码，可基于单租户固定目标、企业 Host 锁定或裸域显式企业代码创建全局 person + 企业成员关系；旧企业用户名/密码仅为弃用兼容输入且被忽略。Web 的 GitHub/微信入口分为平台作用域按钮与独立企业作用域按钮（企业入口仅在目标企业完整配置启用且开关开启时出现）；服务端有独立的平台/企业配置解析与作用域检查，且有个人账号资料、用户名/密码和个人联系方式 API。旧密码登录别名已移除；全局 person OTP 使用顶层 `/api/auth/send-phone-code`、`/api/auth/send-email-code`、`/api/auth/phone-login`、`/api/auth/email-login`，不再提供旧租户本地认证语义。个人账号落地页目前只是说明信息，没有完整个人管理工作流；旧全局 OAuth 绑定/解绑 API 是独立退役接口，不等同于新全局绑定闭环。
  - **未实现或未验收的范围**：新的自助账号认领/合并、邀请承接和首次设密完整客户端路径尚未闭环；活动改密找回服务成功返回 `RESET_COMPLETE`，不签发登录会话，但自动化及端到端验收仍需执行，不能据代码路径宣称线上链路已验收。企业 OIDC 已落代码但尚未经真实 IdP/隔离端到端验收（见下方企业 OIDC 条目）；企业 GitHub/微信 OAuth 入口及认证配置发现已落代码与自动化测试，但尚未经真实 OAuth 提供商/浏览器端到端验收（见下方条目）；没有跨 Host 自动转移现有业务会话；不宣称完整移动端多企业选择/个人账号 UX。Caffeine/Redis 两种会话缓存及多实例行为、MySQL 真实空库重建、真实 IdP/设备/网关及可信 Host 链路未完成本次证明；PostgreSQL 本地目标库已完成用户授权下的空库全新初始化、首次启动与受控 bootstrap 单实例验证（仍非存量迁移或生产发布）。
  - **部署/迁移边界**：此改造只面向可重建环境，不提供存量身份、绑定或会话迁移。MySQL 未重建；PostgreSQL 已在用户明确授权下清空本地开发目标库并按 `docs/sql/init/postgresql/` 全新初始化，完成单实例启动、默认种子安全状态和受控 bootstrap 真实验证（详见测试计划 §0.5）。新库管理员密码须在部署时独立注入，现存库不能重跑初始化 SQL；重建数据库后必须同步失效其 Redis 缓存，未获额外授权的缓存库本轮未动。详见[多租户使用与部署](../tenant/usage-guide.md#72-全局身份登录部署与验收边界)和仓库中的改造计划、验收矩阵。
- **企业 OIDC 登录（代码与自动化已落，待真实 IdP 验收）**。新增 `nebula-auth-oauth2-provider-oidc` 协议适配器与企业作用域流程：providerId `oidc` 仅支持 `WEB`，只解析目标企业自己已启用的 `auth_tenant_oauth2_provider` 配置；`scope=PLATFORM` 的 OIDC 请求显式拒绝，平台作用域和空上下文不展示入口。企业配置的严格 `config_json` 只接受 `issuer`、`allowedGroups`、`allowedAlgorithms`、`tokenAuthMethod`；issuer 必须 HTTPS 且无 query/fragment，发现文档 issuer 精确匹配；默认只允许 `RS256`/`ES256`，签名算法限 RS*/ES*，token 认证仅 `client_secret_basic`/`client_secret_post`。授权使用 PKCE 与一次性 nonce，校验 ID Token 的 issuer/audience/expiry/nonce、JWKS 签名（支持一次轮换刷新）及 UserInfo 主体一致性；`allowedGroups` 仅作准入条件，不映射角色权限，不保存 Provider 访问令牌来冒充 Nebula 会话。首次登录沿用企业 OAuth 的邀请/`selfRegistrationAllowed` 策略，不按邮箱域赋权。新增 `login.oauth2.provider.oidc.enabled` 系统参数（默认 `false`，PostgreSQL/MySQL 初始化 SQL 与通用配置接口同步）、`AuthInitDto/AuthInitResp/FrontendLoginConfigResp.oidcEnabled`（仅企业上下文中配置完整且开关开启时为 true）、`POST /api/auth/oidc/redirect/prepare`、`GET /api/auth/oidc/status`、`POST/GET /api/auth/oidc/callback`，并将三个匿名路径登记到 `AuthProperties` 与 `TenantContextFilter`。Web 登录页按 `oidcEnabled` 展示企业 OIDC 按钮，新增 `/login/oidc-callback` 承接页与 OAuth/回调轮询、企业认证设置中的 OIDC 表单字段与严格 JSON 校验。配置说明见[认证配置](../auth/configuration.md)。**未验收边界**：目前只有协议适配器、服务/控制器与 Web 组件模拟测试，没有真实 HTTP mock IdP 或隔离 PostgreSQL/Redis 端到端记录；OAUTH-10、OAUTH-19 等验收项不能据单元测试宣称通过。
- **企业 GitHub/微信 OAuth Web 入口（代码与自动化已落，待真实 OAuth 验收）**。企业 GitHub/微信 Web 登录的后端企业作用域链路此前已有企业自有配置解析与 `prepareOAuth2Web`/`loginVerified` 支持；本次补充认证初始化的入口发现与 Web 入口。`AuthInitDto`、`AuthInitResp`、`FrontendLoginConfigResp` 与 SDK 类型新增 `enterpriseGithubEnabled`、`enterpriseWechatWebEnabled`：仅在非平台目标企业上下文、OAuth2 总开关开启、对应系统开关与 provider 可用且企业自有 `WEB` 配置完整时为 true，不回退平台配置，平台作用域始终为 false。登录页新增独立的「企业 GitHub」「企业微信扫码」入口，分别以 `scope=ENTERPRISE` 调用 GitHub prepare 与微信 Web prepare；原有平台 GitHub/微信按钮仍发送 `PLATFORM`。后端 `LoginServiceImplTest` 70 tests、Web 聚焦 92 tests、全仓 2,441 Maven tests 与 Web 1,198 tests 通过。**未验收边界**：只有 Mockito 服务/组件测试，没有真实 OAuth 外部网络、真实应用/IdP、隔离 PostgreSQL/Redis 或浏览器端到端登录记录；企业 OAuth 相关验收矩阵项不能整体标为通过。
- **统一代码规范检查**。`nebula-quality-maven-plugin` 随 Nebula 同版本发布，内置 ArchUnit Controller 规则与 Checkstyle（Tab、120 字符行宽、通配符导入）检查，只扫描生产源码（`src/main/java`）与生产编译产物，测试源码不在自动扫描范围。Controller 包位置规则默认豁免 `nebula-auth-oauth2-provider-*` 的第三方登录回调（见 `docs/spec/03-naming.md` §1.6）；Web 和移动端接入 ESLint，将 Hooks 调用位置与依赖数组完整性都作为 error 检查（移动端 `no-console` 仅为 warning，不阻塞门禁）。主仓和完整模板仓可使用 `scripts/quality-check.sh` 汇总三端检查结果；报告区分静态违规、warning 与工具错误，无生产源码的模块记为 `EMPTY`；聚合入口校验 Java 插件报告的 schema 版本、嵌套结构和状态/违规一致性，畸形报告记为 `tool-error`。详见[项目规范](../spec/index.md)。
  - Java 违规按新规则清零 430 条（403 条 120 字符超长行 + 27 条通配符导入，分布在 42 个模块 154 个文件）：其中既有存量 405 条（378 条超长行 + 27 条通配符导入，41 个模块 150 个文件）仅做折行与导入展开，字符串逐字节不变、方法签名与逻辑未改；其余 25 条位于本 PR 新增的插件模块 4 个文件，除折行外含规则标识映射（`LINE_LENGTH` / `AVOID_STAR_IMPORT`）与单行 `if` 补花括号。严格门禁因此从 `failed` 转为 `passed`。行宽上限维持 120 字符（与阿里 P3C、SonarQube S103、IntelliJ 默认一致），未放宽规则。
- 构建 / 发布：**新增内网私服快照通道，日常构建不再消耗 Maven Central 发布额度**。主干版本切到 `0.4.0-SNAPSHOT`，由内网 Jenkins 的 `nebula-snapshot` 流水线（仓库根 `Jenkinsfile`）在 master 推送后构建并发布到 Nexus `maven-snapshots`；正式版仍由 `v*` 标签触发 `release.yml` 发到 Central。根 `pom.xml` 与 `nebula-dependency` 同步改造：
  - `maven-deploy-plugin` 的 skip 从字面量 `true` 改为 `${maven.deploy.skip}`——字面量写法无法被 `-Dmaven.deploy.skip=false` 覆盖，私服通道会静默失效；
  - `central-publishing-maven-plugin` 从主 build 移入 `release` profile。它带 `extensions=true`，一旦出现在生效模型里，`DeployLifecycleParticipant` 就会清掉 `default-deploy` 绑定并注入 `publish`，放在主 build 时即使 `skip=false` + 配好 `distributionManagement` 也发不出任何文件（已实测）；
  - 新增 `private-deploy` profile 承载 `distributionManagement`，只配 `snapshotRepository`（正式版本号误跑会快速失败），URL 由 `-Dnexus.snapshot.url` 注入，公开仓库里不出现任何内网地址；
  - 每个 jar 的 `MANIFEST.MF` 增加 `Nebula-Version` / `Nebula-Build-Commit`，快照可以反查构建提交（快照内容随时间变化，没有这个标记无法定位问题版本）；
  - `release.yml` 增加快照版本守卫，`-SNAPSHOT` 直接失败并提示走内网流水线。
  - 接入方式、消费端 settings 与排障见 [`artifact-repositories.md`](./artifact-repositories.md)。
- `nebula-frontend` / `nebula-base-web` / `nebula-auth` / `web` / `docs/sql`：**文案从代码变成数据——国际化运行期改造**。四条链路互不加载对方资源：后端错误消息（classpath bundle + `sys_i18n_message.scope=BACKEND`）、前端界面文案（`web/src/i18n/locales/*` + `scope=FRONTEND`）、平台语言参数（`frontend.*`）、菜单/按钮名称（`i18n_key`）。
  - **新表 `sys_i18n_message`**（`tenant_id + scope + message_key + locale` 唯一键，`scope` 取 `FRONTEND` / `BACKEND`，`module_code` 对 `BACKEND` 是后端模块名、对 `FRONTEND` 是前端 namespace），归属 `nebula-frontend`、沿用 `sys_` 系统级前缀；只存差异、**不 seed 全量**，读不到即走基线，因此不需要 `TenantDataProvisioner`。
  - **`FRONTEND` 覆写没有独立接口**：它随既有匿名端点 `GET /api/frontend/init` 的 `i18n` 节点（`{ version, namespaces }`）一次下发，前端启动时先同步套用 localStorage 缓存，init 返回后比对 `version`，变化才按 namespace 深合并并回写缓存；文案管理页保存/删除后本页签局部合并即生效，其他页签与其他设备靠下一次 init 自然生效（不引入 SSE / WebSocket / EventSource / 定时轮询，也没有 i18n 专属探测请求）。
  - **管理接口**：`GET/PUT/DELETE /api/i18n/messages`（`scope` 必填，`BACKEND` 校验 key 在基线）、`GET /api/i18n/baseline-keys`、`GET /api/i18n/internal/backend-overrides`（服务间签名，供 `-remote` 取 `BACKEND` 覆写）。网关新增 `/api/i18n/**` 路由，`/api/i18n/internal` 已登记进 `InternalRequestSigner` 与网关 `InternalPathBlockFilter`（经网关访问直接 404）。
  - **新菜单**「高级配置 → 国际化文案」（`/system/config/i18n`，component `I18nMessageManagementPage`，按钮码 `FRONTEND_I18N_MESSAGE_EDIT`、接口码 `FRONTEND_I18N_MESSAGE_QUERY`）：双 tab（界面文案 / 错误消息），按 `scope/locale/module/keyword` 筛选、并排显示基线原文，删除即恢复基线；保存/删除后本租户覆写缓存整体失效。
  - **SPI 与装配**：`nebula-base-web` 新增 `I18nOverrideProvider`（`base-web` 只定义、不实现、不依赖业务模块）与 `NebulaMessageSource`；`-core` 与 `-remote` 各一份实现并都委托 `II18nMessageService`，微服务部署下覆写同样生效。实现内部吞异常并记 warn（防「异常处理器再次进入消息源」的递归），provider 用 `ObjectProvider` 延迟取用、不开事务（防循环依赖与回滚后解析）。
  - **basename 自动化**：`NebulaWebAutoConfiguration` 用 `PathMatchingResourcePatternResolver` 扫 `classpath*:i18n/*/messages*.properties` 生成 basenames，新增 bundle 无需改 Java；`nebula.web.message-basenames` 降级为**显式追加**项。
  - **CI 护栏** `scripts/i18n-check.sh`（bash + 内嵌 python3，零构建、秒级）：G1 枚举码 ↔ 词条双向对齐、G2 每个 bundle 中英 key 集合相等且文件成对、G3 中英 `{n}` 占位符集合一致、G4 所有 bundle 均被扫描清单覆盖。当前仓库 285 个常量 / 14 个 bundle / 289 条词条全绿。
  - **补齐词条**：新增 `i18n/audit`（3 条）、`i18n/auth-github`（9 条）、`i18n/auth-wechat`（15 条）三个 bundle，其余按 G1 逐条补齐，中英成对。
  - **配置项**：新增 `nebula.web.i18n.allow-override`（覆写总开关，默认 `true`，关闭后直接走基线）；`nebula.web.default-locale` 保留（`zh-CN`，请求未带 `Accept-Language` 时的默认语言）。
  - **平台语言参数上架**：新增系统参数 `frontend.default-locale` / `frontend.locale-options`，界面入口在「高级配置 → 前端」tab；`localeOptions` 是数组，`advance-config-data.ts#assignConfigValue` 补了对应分支。
  - **SQL 交付**：`docs/sql/init/{mysql,postgresql}/01-init-structure.sql` 加 `sys_i18n_message` 建表与 `auth_menu` / `auth_button` 的 `i18n_key` 列，`02-init-data.sql` 加两条参数、i18n 菜单与两个权限码；存量库走 `docs/sql/unreleased/{mysql,postgresql}/12-i18n-message.sql` 与 `13-auth-menu-button-i18n-key.sql`。
- `nebula-auth` / `docs/sql`：**菜单/按钮支持多语言**。`auth_menu` / `auth_button` 各新增可空列 `i18n_key VARCHAR(150)`，前端渲染 `i18nKey ? t(i18nKey) : name`：有 key 走词表、为空用 `name`，**存量行保持 `NULL`，行为不变、无需数据回填**。后端只存 key 字符串并做 `@Size(max = 150)` 约束，**不校验存在性**（后端拿不到前端词表），候选 key 由前端编辑页的 `I18nKeyPicker` 从本地基线枚举保证。菜单名因此不需要第三条覆写通道：它指向的 key 被租户覆写后自动生效。
- `web`：**前端词表换成 i18next + react-i18next**，11 个 namespace（`common` / `layout` / `auth` / `system` / `tenantSettings` / `scheduler` / `audit` / `onlineUser` / `loginLog` / `siteMessage` / `storageManage`），key 形态 `{namespace}.{group}.{element}`，调用点仍写完整点分路径（按首段路由 ns）；`parseMissingKeyHandler` 返回 key 本身，漏配在界面上即可见。插值统一走 i18next：`{{var}}` + 传参，原先手写的 `.replace('{...}')` 拼接全部改为传参（`grep -rn "\.replace('{" web/src` 已归零），5 处 `{count}` 改名为 `{{total}}` / `{{selectedCount}}`（`count` 是 i18next 的复数保留键，直接加花括号会触发 plural 逻辑）；`common` 命名空间补齐标准动词与状态/空态/分页词条，并把模块内重复的标准动词（`create` / `edit` / `delete` / `save` / `cancel` / `search` / `reset` / `refresh` / `export`）收敛到 `common.actions.*`——覆写 `common.actions.delete` 即全站删除按钮同变；`重置密码` / `批量删除` 这类是不同动作而不是不同措辞，继续保留模块 key。
- `docs`：新增 `docs/projects/nebula/design/i18n-runtime-plan.md`（实施计划）与 `i18n-runtime.md`（设计稿），同步 `docs/spec/07-exception.md`（异常契约、覆写解析、`i18n-check` 护栏）、`04-database.md`（`nebula-frontend` 的 `sys_i18n_message`、`auth_menu`/`auth_button` 的 `i18n_key`）、`12-multitenancy.md`（租户级表清单与「国际化文案」入口）、`10-config.md`（`nebula.web.i18n.*` 与 basename 新语义）、`frontend/configuration.md`（`frontend.*` 的界面入口）、`frontend/design-and-implementation.md`（i18n 约定：ns 对应、key 形态、`common` 三规则、占位符与 `Accept-Language`、菜单 `i18n_key`）。

- `nebula-storage`：**正式文件支持业务主体归属和原子变更**。`sourceId` 改为业务主体 ID（客户、知识库、合同等），不再从当前用户或当前租户推导；租户边界仍由租户上下文处理。新增 `IStorageService#applyFileChanges`，一次事务内转正新增临时文件并释放旧正式文件，可选择写入 `sourceEntity/sourceId/sourceType`，或不写归属而只返回 `fileId`。不写归属时，`source_entity` 与 `source_id` 落占位值 `__unbound__`，按主体查询和释放都不会把它当成业务归属。上传接口继续直接返回 `UploadTaskDetailDto`。补充按 `taskId`、`fileId` 的批量查询。绑定不再校验上传人。不做上传前按哈希跳过传输的秒传。

- `nebula-auth` / `web` / `docs`：**登录页页脚支持租户级配置**。`auth_tenant.branding_json` 新增 `footerCopyright`、`footerIcp`、`footerContactEmail`、`footerContactPhone`、`footerWebsite` 五个字段，随公开品牌接口 `/api/frontend/init` 下发；租户资料里的 `contactEmail` / `contactPhone` / `website` / `address` 等私有字段仍不对外，只有这五项显式配置的页脚内容会公开。「高级配置 → 企业信息」在「品牌资料」之后新增「登录页页脚」分组，可维护版权文案、备案号、页脚联系邮箱/电话与官网，清空即删除对应项；官网必须是 `http(s)` 绝对地址。登录页页脚按配置渲染可点击链接（备案号跳工信部、邮箱 `mailto:`、电话 `tel:`、官网新窗口），未配置版权时回落到 `© 年份 企业名称`；无 DDL 变更。

- `nebula-storage` / `nebula-param` / `web` / `docs/sql`：**存储配置有了在线入口，并且默认行为改为「跟随 application.yml」**。此前存储后端只能改 `application.yml` 重启，或去参数管理页把 `storage.backend.*` 当普通字符串改；更隐蔽的问题是参数中心这组参数的默认值是 `filesystem`，建租户时会被物化成行，于是把 `application.yml` 里的 `content.type`（默认 `db`）静默覆盖掉——页面显示一套、实际写入另一套。
  - **哨兵取值 `application`**：`storage.backend.type` 的代码默认值由 `filesystem` 改为 `application`，语义是「跟随 `application.yml` 的 `nebula.storage.content.*`」，此时其余 `storage.backend.*` 参数一律不参与解析。判定集中在 `ConfigurableStorageContentRepository#resolveTenantSettings`（空值同样视为跟随），并删掉了原先「有没有参数行」的分支——值决定一切。
  - **「高级配置」页成为唯一配置入口：企业设置整体并入，独立菜单（`/system/settings/tenant`）删除**。落地为「企业信息 / 认证 / 存储」三个 tab（外加原有的审计、通知等参数 tab），每个 tab 各带自己的保存动作与接口：
    - **企业信息**：企业资料 + 登录页品牌 + 企业标识合到一块，一次保存覆盖 `PUT /api/auth/tenant/profile` 的全部字段；资源位（Logo / favicon / 背景图）上传后仍只提交 `uploadTaskIds`，组件重新挂载时按表单值恢复「待保存生效」提示。
    - **认证**：企业第三方登录（`/api/auth/tenant/oauth2-providers`，列表内弹窗保存）与原「登录与注册」参数（参数中心，脏值批量保存）同屏——两者回答的是同一个问题，分成两个 tab 要来回找。
    - **存储**：`/api/storage/settings`，见下一条。
    - tab 可见性按权限收口：无 `TENANT_PROFILE_QUERY` 不显示企业信息且不发请求，无 `STORAGE_SETTINGS_QUERY` 不显示存储 tab。
    - 组件拆分：`pages/tenant/settings/*` 整体迁到 `pages/system/config/general/tenant-settings/`（`TenantProfileProvider` 共享表单与加载状态 + 企业信息/认证 tab + OAuth2 组件）。
    - `TENANT_PROFILE_QUERY/UPDATE` 按钮改挂「高级配置」菜单（code 不变，已授权角色不受影响），`TENANT_ENTERPRISE_SETTINGS` 菜单及其 MENU 授权删除（`unreleased/07` 双方言）；头像菜单的「企业设置」入口改跳 `/system/config/general`，可见性判 `MENU:GENERAL_CONFIG`。
    - 注意：**未给角色单独授权过「高级配置」菜单的租户需补授权**，否则原企业设置用户进不了新页面。
  - **「高级配置」页新增「存储」tab**（`web/src/pages/system/config/general/storage`）：存储参数本来就落在参数中心，与这个页面上的其它参数同源，因此合到一处维护，不再单独占一个入口。面板内两块内容——后端存储（类型下拉、按类型显隐的字段、AK/SK 走加密字段三态）与上传策略（单文件上限/分片阈值/分片大小/扩展名/临时任务保留天数）。选「跟随 application.yml」时只读展示 yml 里实际生效的配置（脱敏），不再是黑箱；切换后端前若存在不属于当前后端的文件会显式告警。
  - **新接口** `GET /api/storage/settings`（接口码 `STORAGE_SETTINGS_QUERY`）与 `PUT /api/storage/settings`（按钮码 `STORAGE_SETTINGS_UPDATE`，进审计且请求快照排除凭据）。保存前统一校验：类型必须是 `application` 或已安装后端、对象存储必填项齐备、直链有效期 ≤ 3600、上传策略满足 `分片大小 ≤ 分片阈值 ≤ 单文件上限 ≤ multipart 静态口径`。新增错误码 `STORAGE_SETTINGS_INVALID`（`storage.24031`）。
  - **SPI 扩展**：`StorageContentProvider` 新增 `startupSettings()`（让配置页读到启动配置）与 `requiredSettingFields()`（声明必填项，core 里不再按类型名写 if 分支）；`StorageContentProviders` 新增 `APPLICATION` 哨兵与 `installedTypes(...)`。
  - **行为变更**：新建租户的存储后端默认从 `filesystem` 变为「跟随 `application.yml`」（app-runner 默认 `db`）；**存量租户的参数行不动**——正在用 `filesystem` 存文件的租户若被自动改成 `application`，读取会立刻指向新后端、旧文件读不到，需要跟随的租户请在页面上显式切换。`docs/sql/unreleased/06-storage-settings-permission.sql`（双方言）只登记两个权限码与 ADMIN 授权，不改存量参数。
  - **入口收敛**：`storage.upload.*` 五项从 `PUT /api/general-config` 的 DTO 中移除，改由上述存储面板统一提交（`/api/storage/settings`）。参数仍在同一个页面的「存储」tab 里，但不再有第二个入口——通用配置的批量保存不做「分片大小 ≤ 分片阈值 ≤ 单文件上限 ≤ multipart 静态口径」校验，从那里能配出一个必然被收敛或必然 413 的值。
  - **存储 tab 打开失败的问题修复**：面板在 tab 里，接口失败时原先只剩顶部两个按钮、正文空白，看不出发生了什么。现在失败会就地展示原因 + 「重试」，并提示检查是否已执行 `docs/sql/unreleased` 的权限脚本；后端同时加固两处会连累整页的异常——上传策略参数被写脏时按默认策略展示（原先 `INVALID_PARAM_VALUE` 会让 `GET /api/storage/settings` 直接 500），以及 `countNotInBackend` 的 `OR` 条件包成一组，避免多租户插件拼出 `tenant_id = ? AND provider <> ? OR bucket <> ?` 跨租户统计。
  - **凭据读不出来不再让整页打不开**：`storage.backend.access-key` / `secret-key` 是加密参数，密文声明的密钥在当前环境不可用时（库从别的环境拷来、或换过 `nebula.crypto` 密钥）解密会抛 `KEY_UNAVAILABLE`，原先会把 `GET /api/storage/settings` 打成 500——接口存在、权限也对，但配置页就是打不开。现在单个参数读取失败按「未配置」降级并记 WARN，页面照常打开，凭据显示未配置，重新保存一次即可。
  - 顺带修复：`ConfigurableStorageContentRepository` 的按租户缓存用 `TenantIdResolver.resolve()` 结果作 key，解析为 `null` 时会抛 NPE，现回退到既有的空串键。
- `nebula-notify` / `web` / `docs/sql`：**通知记录支持批量删除**。此前通知记录页只能看不能清，投递日志会无限堆积。新增 `DELETE /api/notify/records/batch`（请求体 `{"ids": [...]}`，返回**实际删除条数**，不是提交条数——勾选后记录可能已被其他管理员删掉）、服务方法 `INotifyService#removeNotifyRecords`（local + remote 双实现）、前端 `notifyService.deleteNotifyRecords`，列表加勾选列与「批量删除」按钮（`Popconfirm` 二次确认，按 1~N 条如实回执）。删除范围是「记录 + 该记录下的逐设备推送明细」（`sys_notify_push_record_detail` 只按 `record_id` 关联、无外键，必须级联清理否则留孤儿行）；**已投递的站内信不随记录删除**——那是接收人收件箱里的消息，不属排障日志。新增按钮权限码 `NOTIFY_RECORD_DELETE`（菜单「通知记录」），`init/02-init-data.sql` 与 `unreleased/03-notify-record-delete-button.sql` 均已补登记并给 `ADMIN` 授权；无 DDL 变更。
- `nebula-storage` / `docs`：腾讯云 COS 新增 `endpoint` 配置（env `NEBULA_STORAGE_TENCENT_COS_ENDPOINT`，租户级复用 `storage.backend.endpoint`）；留空仍按 region 推导官方域名，非空时正式区读写与预签名直链统一走该自定义域名，`region` 仍必填；上传与分片只写本地临时区不受影响；无 DDL、无前端改动。
- `nebula-storage` / `web` / `docs`：**临时上传任务管理生命周期已确认**。绑定成功后保留上传任务、分片记录和 temp 内容，并把任务 `updateTime` 更新为新的保留期基线；不再发布 `StorageUploadTaskBoundEvent`，也不再由绑定处理器立即清理。`storage.upload.task.cleanup` 后续扫描过期的 `COMPLETED` 任务，删除 temp 主内容、分片内容及任务/分片元数据；管理页面支持查看任务元数据并手动删除临时任务，但删除永远不触碰 `storage_file` 或正式文件内容。转正阶段已有的正式内容复用不等于上传前跳过传输；后者已明确不做。

### Fixed

- `nebula-notify` / `web` / `docs`：**平台内置通知模板与通知类别在租户管理端可见可覆盖**。初始化 SQL 里的 5 个内置类别与 `PASSWORD_RESET` 模板只存在平台行（`tenant_id='0'`），而管理端模板/类别列表、详情和偏好读取此前只查租户行，导致界面看不到内置数据。现统一走 `NotifyTemplateMergeResolver` 合并视图：DTO 增加 `source`（`PLATFORM` / `TENANT` / `OVERRIDDEN`）、`platformTemplateId` / `platformCategoryId`、`overrideId`、`editable`、`deletable`、`resetable`；平台行不可删除（新增 `notify.22050` / `notify.22051`），首次编辑自动生成租户覆盖行，删除覆盖行恢复平台默认；租户自建项仍可增删改。前端模板/类别页增加来源标记与「恢复默认」操作，并锁定平台强制类别开关。站内信类别名称、用户偏好读取同步改用合并类别。补充合并解析、服务与前端回归测试；无 DDL 变更。

- `nebula-auth` / `nebula-notify` / `docs/sql`：**邮箱验证码、成员邀请、加入企业欢迎统一使用通知模板**。`sys_notify_template` 新增平台模板 `TENANT_INVITATION`（成员邀请，字段 `tenantName`、`expiresInDays`、`entryUrl`、`hasEntryUrl`、`invitationToken`、`hasInvitationToken`、`invitationLink`、`hasInvitationLink`）、`TENANT_JOINED`（加入企业欢迎，字段 `tenantName`、`entryUrl`、`hasEntryUrl`）与 `EMAIL_VERIFICATION_CODE`（平台账号邮箱验证码，字段 `code`、`expireMinutes`），均带 EMAIL 变体；全新安装更新 `02-init-data.sql`，已有库执行 `25-notify-auth-transaction-templates.sql`。新增 `AuthTemplateEmailSender` SPI 与 `BuiltinAuthTemplateEmailSender` 实现，数据平面使用租户覆盖后的有效模板与 `notify.email.*`，控制平面使用平台模板与 `nebula.tenant.email.*`；模板或 EMAIL 变体缺失/未启用返回新增错误码 `auth.10037`（中英词条）。邀请/欢迎邮件配置与 HTML 渲染行为不变，`PersonContactService` 邮箱验证码改走同一模板发送器。
- `nebula-storage` / `docs/sql`：**修复存储配额口径并统一 `storage_quota_usage` 为 BaseEntity 结构**。临时上传（直传任务创建/完成/失败/过期清理）不再校验也不占用租户配额；附件绑定为正式文件（新增一条 `storage_file` 记录）时按记录 `file_size` 校验并累加 `used_bytes`，正式文件释放/删除成功时扣减，内容复用产生的多条正式记录逐条计量；校验失败与正式文件落库同事务回滚，临时任务与临时内容保留可重试。`storage_quota_usage` 改为 `id` 主键、`tenant_id` 唯一索引，补充 `create_time` / `update_time` / `is_limited`；`is_limited=false` 跳过上限校验但仍记录 `used_bytes`。初始化 SQL 的默认租户预置 `is_limited=false` 的用量行；`unreleased/{mysql,postgresql}/14a-storage-quota-usage-base-entity.sql` 可把已执行旧版 14 的库升级到新结构（幂等），`unreleased/{mysql,postgresql}/24-storage-quota-formal-files.sql` 按正式文件记录重算历史 `used_bytes`、清零 `reserved_bytes` 并删除废弃的 `storage_upload_task.reserve_bytes`（幂等）。配额接口新增 `limited` 字段，Web 配额条在关闭限制时显示不限制。
- `docs/sql`：**初始化 SQL 补齐租户开通与渠道模块结构**。`init/{mysql,postgresql}/01-init-structure.sql` 漏了已进实体的 `auth_tenant.provision_attempt`、`auth_tenant.provision_input_json`、`auth_tenant_template.snapshot_json` 以及 8 张 `sys_channel_*` 表（此前只在 `unreleased/16-channel-foundation.sql` 与 H2 测试 schema 里），用 init 新建库后 `TenantDao.selectById` 这类全列查询会直接报 `column "provision_input_json" does not exist`、渠道功能查不到表。同步补 `docs/sql/unreleased/{mysql,postgresql}/22-tenant-provisioning-columns.sql` 给存量库；已在 PostgreSQL 上验证「全新 init 结构 = 旧库按 16~22 补齐后的结构」，并在 `TenantSchemaContractTest` 加契约用例守住这几列/表。
- `nebula-auth`：**旧邀请入口不再隐式创建 Person**。`POST /api/auth/invitations/accept` 在用户名找不到既有全局 `auth_person` 时不再调用目录建号，而是返回新增 `auth.19034`/`TENANT_INVITATION_GLOBAL_ACCOUNT_REQUIRED`（中英词条），不消费邀请、不写成员关联；已存在且密码匹配、联系方式已验证的全局账号仍兼容接受并建立 `INVITE` 成员。新入口 `accept-for-person` 不变。同步补充企业 OIDC 显式企业代码匿名发现/选择的后端与 Web 登录页聚焦回归（不改生产逻辑）。无 DDL 变更；测试计划 §0.4.5/§0.4.6 记录范围与未重跑的真实基础设施边界。
- `nebula-auth`：**邀请接受不再把失效邀请误报成“未指定租户”**。`TenantInvitationServiceImpl` 对邀请缺失、非 `PENDING`、过期、联系人/账号条件不满足等统一返回已有 `auth.19013`/`TENANT_INVITATION_INVALID`（中英词条），不再复用 `auth.19001` 并绕过国际化硬编码中文。新增 `auth.19032`/`TENANT_INVITATION_CONFLICT`：同一全局账号在目标企业已有 `person_user` 成员关联时（接受前预检、旧 `/invitations/accept` 预检，以及等待租户 `FOR UPDATE` 锁后 current-read 重验发现的并发关联）明确返回该冲突码，不消费邀请、不合并角色或改绑成员；旧入口与新 `accept-for-person` 语义一致。邀请创建缺少邮箱/手机号、旧入口缺少用户名/密码等请求参数校验返回新增 `auth.19033`/`TENANT_INVITATION_PARAM_INVALID`，同样不再复用 `auth.19001`。同步修正 `auth.10036`、`auth.19030`、`auth.19031` 既有枚举注释与中文词条不一致，`scripts/i18n-check.sh` 现全通过。无 DDL 变更；未为新错误码重跑隔离 PostgreSQL 真实并发，自动化与边界见测试计划 §0.4.4。
- `nebula-param` / `nebula-storage`：**修掉两处让默认构建全红的缺陷**（此前发布流水线用 `-DskipTests` 绕开，快照通道恢复"测试不过不发布"后暴露）。
  - `param`：`GeneralConfigController` 注入的是 Jackson 2 的 `com.fasterxml.jackson.databind.ObjectMapper`，而 Spring Boot 4 只装配 Jackson 3（`tools.jackson`），应用上下文启动即失败（`NoSuchBeanDefinitionException`），`SystemParamIntegrationTest` 3 个用例全红。新增 `ParamJacksonAutoConfiguration` 按需补一个 Jackson 2 实例，做法与 `nebula-frontend` 的 `FrontendJacksonConfiguration` 一致；对外 REST 序列化仍由 Jackson 3 承担。
  - `storage`：`applyFileChanges(additions, fileIds)`（按 fileId 释放、不声明归属）把绑定落库用的 `__unbound__` 占位当成了"声明归属"传给释放逻辑，任何已绑定文件都会被判 `SOURCE_MISMATCH`（`shouldReleaseSharedContentOnlyAfterLastReference` / `shouldTreatRepeatedReleaseAsNotFound` 等用例红）。释放逻辑现在只在调用方真的声明了归属时才校验 source；同批把分片上传用例的分片内容补足到声明的 10MB（原先声明 10MB 只传 10 字节，命中 `storage.24039` 大小校验）。
- `nebula-base-web` / `web` / `nebula-frontend` / `nebula-gateway-service`：**i18n 链路上暴露的 6 个缺陷一并修掉**。
  - **浏览器端请求从不带 `Accept-Language`**：`create-request-client.ts` 只设 `Authorization` / `X-Tenant-Code` / `X-Client-Type`，后端 i18n 对 web 端恒返回中文，整条链路在浏览器上等于没生效。改为请求拦截器每次从 `locale-store` 取值写 `Accept-Language`（含 token 刷新后的重试请求），并补请求层单测。
  - **`localeOptions` 被静默丢弃**：「高级配置」的 `assignConfigValue` 只有 boolean / number / string 分支且无 `default`，数组类型的可选语言列表保存后不生效也不报错。补数组分支（编辑框支持逗号分隔或 JSON 数组）并加单测。
  - **网关缺 `/api/i18n/**` 路由**：微服务部署下覆写接口与新管理页 404；已补路由，并把 `/api/i18n/internal` 同时登记进签名器与网关拦截前缀。
  - **`crypto` bundle 从未被加载**：`messageBasenames` 硬编码 10 条、漏了 `classpath:i18n/crypto/messages`，7 条词条一直靠枚举兜底文案「看起来正常」。改为扫描 `classpath*:i18n/*/messages*.properties` 后一次性根治，并由 `scripts/i18n-check.sh` 的 G4 兜住同类漏注册。
  - **「高级配置 → 前端」tab 永不渲染**：`TAB_CONFIGS` 里该 tab 的 `fields` 为空，`hasTabParams()` 判 false 后被 `getVisibleTabs()` 过滤，`frontend.*` 参数在界面上根本不存在。补上 `defaultLocale` / `localeOptions` 两个字段后 tab 自动出现，企业设置的语言下拉也改为读同一份 `localeOptions`。
  - **≥44 个错误码没有词条**（`audit`、GitHub/微信 OAuth2 三个模块完全缺 bundle，其余零散缺失）：补齐后当前 285 个常量全部有中英词条，英文环境不再返回中文。
- `nebula-storage`：**收紧临时任务、内容复用和下载边界**。
  - 上传失败用独立事务把任务标成 `FAILED`，外层回滚不会抹掉这个状态。临时任务清理除了过期的 `COMPLETED`，也清理长时间停在 `INIT`、`UPLOADING`、`FAILED` 的任务。
  - 转正前按 `fileHash + fileSize` 锁定一条可复用正式文件（`FOR UPDATE LIMIT 1`）。`storage_file` 增加唯一索引 `(tenant_id, upload_task_id)`，同一上传任务不会并发落成两条正式文件。存量库见 `docs/sql/unreleased/{mysql,postgresql}/11-storage-file-upload-task-unique.sql`，执行前需确认没有重复行。
  - 签名下载次数不再因缓存未命中从 0 重新计数，达到上限后继续拒绝，不再把已耗尽的计数清掉。计数仍是进程内的，多实例之间不共享。
  - 文件系统存储键必须落在配置的根目录内；带其它租户前缀、`..`、反斜杠或空字符的键会被拒绝。代理下载和内部品牌资源下载共用同一套文件名响应头。
  - 浏览器直接预览只放行可安全内联的类型，其余类型改为下载。

### Changed

- 构建 / 发布：**模板仓改为「main 跟最新代码、tag 记发版」**——master 每次提交都同步（此前只在打 `v*` tag 时同步），主分支 `backend/pom.xml` 的 `<nebula.version>` 取主仓根 pom 的 `<revision>`（当前 `0.4.0-SNAPSHOT`），下游 merge `upstream/main` 就能用上最新前端代码与最新后端 jar；打 tag 时仍取 tag 版本（正式版、Central 可解析），fork 用户按 tag 升级/启动不受影响。
  - 快照版本跳过 Maven Central 校验（快照只在内网私服）；正式版保留原校验：tag 等 60 分钟，master 推送只快速确认 3 次，发版提交那一刻还没上 Central 就跳过本次同步、由 tag 流水线完成。
  - 同一个 tag 会同时触发 master 与 tag 两次运行，两者都要写模板仓 `main`，已加 `concurrency: sync-nebula-template` 串行，避免并发推送撞非快进。
  - 前提：当前模板仓只供内部使用，fork 后构建需要内网私服的 `settings.xml`（`0.4.0-SNAPSHOT` 不在 Central）。模板对外公开时，把 main 的版本改回「最近正式版」即可。
- `nebula-auth` / `nebula-frontend` / `nebula-storage` / `web` / `control` / `packages/client-sdk` / `docs/spec`：**下线独立的「登录页 Logo」资源位，登录页直接复用企业 Logo**。企业 Logo 已是 1:1，登录页再维护一份 3:1 横版只是多一次上传和一处不一致；认证页现在渲染 `auth_tenant.logo`（40px 高）+ 登录页标题。企业资料的图片资源位从 4 个减为 `logo` / `favicon` / `login-background` 3 个，`branding_json` 不再写入 `loginLogo`，公开品牌接口的 `assetUrls` 同步去掉 `login-logo`。存量 `branding_json` 里的 `loginLogo` 由 `TenantBrandingConfig` 的 `@JsonIgnoreProperties(ignoreUnknown = true)` 忽略，不会让整份品牌配置解析失败；已上传的登录页 Logo 文件不会被自动删除，需要清理时可在存储管理页手动处理。
- `web`：**登录页改为 Ant Design Pro 风格，并让「自动登录」真正生效**。去掉卡片与页面渐变块，所有认证页（登录、注册、找回密码、绑定、邀请、OAuth 回调）共用一块 420px 宽、`backdrop-filter` 半透明面板，企业背景图可直接透出；头部 Logo 与系统标题同行、副标题居中在下方。登录页页签只保留「账号密码登录 / 手机号登录」，平台账号、邮箱、GitHub、微信与扩展登录收进「其他登录方式」圆形图标行（带 Tooltip）；点击平台账号/邮箱在原位展示表单并给出「返回」，GitHub 仍直接跳转；输入框补用户名/锁图标，账号密码表单下新增「自动登录 + 忘记密码」行，登录按钮整宽。自动登录勾选时令牌写 `localStorage`、取消时写 `sessionStorage`（`nebula-web.token-persistence` 标记当前选择），刷新令牌沿用选择不会被悄悄升级；默认勾选，行为与改造前一致。
- `nebula-auth` / `nebula-frontend` / `nebula-storage` / `web` / `docs/spec`：**公开品牌资源与租户解析边界收紧**。`/api/frontend/init` 与 `/api/frontend/brand-assets/{slot}` 仅在精确公开路径上允许匿名品牌兜底，裸基域或未知子域只使用 ACTIVE 的配置默认租户；显式无效租户选择不回退，普通 API 严格要求有效租户上下文。品牌资源只通过 `logo`、`favicon`、`login-background` 三个固定槽位 URL 提供，缺失或非法资源返回真实 HTTP `404`；通用 `/api/storage/download` 继续要求登录态、`STORAGE_FILE_QUERY` 权限和当前租户归属校验，不因品牌接口而公开任意文件。
- `nebula-base-cache` / `nebula-frontend` / `web` / `docs`：**缓存管理页不再「只显示一条缓存」——清单补齐、缓存模式可见、受保护命名空间改为只藏值不藏名**。此前页面只列出「当前有数据」的非敏感缓存：`GET /api/frontend/caches` 把系统参数、会话令牌、验证码等命名空间整条剔除，前端又把 `entries` 为空的分组整组隐藏，于是实际跑着 `systemParamByKey`（20+ 参数）、`authSessionCache`（7 条会话）的实例上只显示 1 条 `authUserPermTsCache`，且看不出缓存落在 Redis 还是 Caffeine。本次调整：
  - **清单范围**：`DynamicCacheService.listCacheNames()` 由「已注册的动态缓存」扩为「动态注册 + 底层 `CacheManager` 承载」的全集，且不再按有无条目过滤；`FrontendServiceImpl.listCaches()` 对所有命名空间都产出分组。空白状态由「没有缓存」变成「注册了但当前为空」，而后者正是排障时最需要区分的情况。只在底层 `CacheManager` 承载的命名缓存（无 `CacheDefinition`）TTL 取全局默认值；Redis 命名缓存无法枚举条目时 `entryCount` 返回 `null`，页面展示「条目数未知」而不是 0。
  - **缓存模式**：`GET /api/frontend/caches` 的每个分组新增 `cacheMode`（`redis` / `caffeine`，按缓存实例类型判定、租户包装类回退到 `nebula.cache.type`）与 `protectedCache`，页面顶部展示缓存模式标签，可直接确认缓存有没有真的进 Redis。
  - **受保护命名空间改为「只藏值、不藏名」**：`systemParamByKey`、`authSessionCache`、`authUserTokensCache`、验证码、找回密码、`onlineUserPageCache`、`oauth2*` 仍**不回传 Key 与值**（会话缓存的 Key 本身就是令牌），但名称、模式、TTL 与条目数照常返回并打「受保护」标签；条目数走新增的 `countEntries()`，只 SCAN 列举 Key、不读取值（`DynamicTtlCache.listKeys()` 的 Redis 实现只做 SCAN，避免为了一次计数把所有值都反序列化一遍）。
  - **新增整组清空接口** `DELETE /api/frontend/caches?cacheName={cacheName}`（`FrontendServiceImpl#clearCache`，权限码沿用按钮码 `FRONTEND_CACHE_DELETE`，进审计 `CLEAR_CACHE`）。受保护命名空间没有 Key 清单，整组清空是它们唯一的清理入口；`deleteCache` 也不再拒绝受保护命名空间（单条删除仍需 Key，而接口不返回 Key）。两个删除接口都只接受已存在的命名空间：传未知名字返回 `frontend.41006`，不会触发动态缓存服务对未知命名空间的「按需兜底注册」，把拼错的名字变成一次看起来成功的空操作。
  - **顺带修正**：`systemParamByKey` 缓存的是 DAO 层的 `SystemParamEntity`（加密列仍是密文，解密发生在 Service 层），原先代码注释与 `design/crypto.md` 描述为「解密后明文」不准确，已按 `docs/spec/09-security.md` 的口径改正。
  - 契约与页面接入约定同步到 `docs/projects/nebula/frontend/cache-page-integration.md`（新字段、新接口、三种删除语义、空命名空间的处理约定）。
- `docs`：存储模块文档按现状重写。`storage/configuration.md` 从「静态 yml 清单」改为「两层配置 + `application` 哨兵语义 + 配置页 + 切换风险」；`content-enhancements.md` 删掉已不存在的 S3 兼容实现（`content.type=s3`、`StorageStoreFactory`、path-style-access 等），改为按厂商独立的对象存储模块（minio / aliyun-oss / tencent-cos）；`overview` / `design-and-implementation` / `usage-guide` / `quick-start` / `nebula-storage/README.md` / `param/business-capabilities.md` 同步清理 `s3` 与已废弃的 `storage.signed-download.default-expire-seconds` 表述。
- 构建 / 测试：**接入 `maven-failsafe-plugin`，`*IT` 集成测试首次真正进入构建**。仓库此前只配置了 surefire，而 surefire 默认只匹配 `*Test` / `Test*` / `*Tests` / `*TestCase`，因此 5 个 `*IT` 类（`SystemParamPostgresRedisIT`、`DictPostgresRedisIT`、`NotifyPostgresRedisIT`、`StorageAliyunOssIT`、`TencentCosStorageLiveIT`）在任何命令下都不会执行——Redis 动态缓存 `clear()` 的集合删除缺陷能做到「有集成测试却全程无人发现」，根因就在这里。现在 failsafe 绑定 `integration-test` + `verify`：`mvn verify` 会执行 `*IT`，并在 `verify` 阶段让失败真正中断构建（`integration-test` 阶段先跑完，surefire / failsafe 两份报告都能落盘）。需要外部基础设施的用例自带跳过条件：云端凭据类沿用 `@EnabledIfEnvironmentVariable` 校验凭据，数据库 / 缓存类统一用 `NEBULA_IT_POSTGRES_REDIS` 显式声明基础设施就绪。因此**无基础设施的机器与发布流水线仍为绿色**，集成测试显示为 skipped 而不是静默消失；临时跳过全部集成测试用 `-DskipITs=true`。命名分工、门禁写法与常用命令写入 `docs/spec/11-development.md` 第七章「测试执行」，其中明确「能用 mock 表达的关键行为不得只由 `*IT` 覆盖」，避免同类缺陷再次落在默认构建的盲区里。
- `nebula-storage` / `nebula-auth` / `web` / `mobile` / `packages/client-sdk`：**文件绑定重构——绑定只在后端业务保存流程内完成（破坏性变更）**。此前文件绑定是「上传成功后前端立刻二次调用」的独立步骤，正确性依赖前端时序：会在业务保存成功之前就产生正式文件，且缺幂等、缺归属校验。本次改为：
  - **删除公共端点 `POST /api/storage/upload-tasks/{taskId}/bind`**，同时删除 `StorageFeignClient` 中 `POST /files/by-source` 的声明（服务端从未实现该端点，remote 模式调用是 latent 404，按「删声明不补实现」处理）。`/api/storage/**` 其余接口不变。
  - 业务保存接口改用 `uploadTaskIds`：`PUT /api/auth/profile` 收 `{"uploadTaskIds":{"avatar":["<taskId>"]}}`（唯一合法 key 为 `avatar`，且必须恰好 1 个）；`PUT /api/auth/tenant/profile` 收 `logo` / `favicon` / `login-background` 三个资源位（各恰好 1 个）。绑定与用户/租户资料保存在同一事务内，绑定失败整单回滚；多值或未知资源位分别返回 `auth.10033`（个人）/ `auth.19024`（租户）。不传 `uploadTaskIds` 时行为与改造前完全一致。
  - 归属由调用的业务服务传入：`applyFileChanges(sourceEntity, sourceId, additions, removedFileIds)` 写入该主体，待删文件也必须属于该主体；两个归属参数都为空时只返回 `fileId`，记录上写占位值 `__unbound__`。服务间走 `POST /api/storage-internal/files/changes`（HMAC 签名、不登记网关路由、不使用用户权限码）。一次最多 10 个新增，返回顺序与入参一致，整批同一事务；幂等键为 `taskId`（重复转正返回原 `fileId`，改归属 `storage.24003`，超上限 `storage.24030`），失败不再把任务置 `FAILED`、可重试。不校验上传人。
  - 按归属查询改为 `listStorageFiles`，返回该主体下的正式文件列表（`create_time DESC, id DESC`）。同一资源位可以有多条，需要当前一条时取列表首项；不再提供只返回单条、多条就抛异常的查询。
  - 前端 / 移动端 / 共享包移除 bind 能力：`web/src/api/storage.ts`、`web/src/types/storage.ts`、`mobile/src/storage/upload-service.ts`、`packages/client-sdk` 中的 `bindUploadTask` 与 `BindUploadTaskReq` 全部删除；`ne-upload` 组件改为「上传后返回 `taskId` + 本地预览，业务保存时提交 `uploadTaskIds`」。
  - **升级注意事项**：仓库内调用方已全部改造；仓库外自研前端、脚本或第三方集成若仍在调 `POST /api/storage/upload-tasks/{taskId}/bind`，**会直接 404**，必须改为在业务保存接口提交 `uploadTaskIds`（已确认仓库外无调用方，因此不做 deprecated 过渡）。remote 模式下「绑定成功但业务保存失败」会遗留无人引用的正式文件（local 模式同事务无此问题），属已知残余风险，靠上传临时区保留期与运维核对处理。
- `web` / `nebula-auth`：**企业 OAuth2 配置从「看起来能配」变成「配了就生效」**。此前企业设置里的第三方登录表单只有 Provider/渠道必填，Client ID、Secret、回调地址等真正必需的字段既无必填标识也无用途说明；`TenantOAuth2ProviderConfigResolver` 在单租户下直接返回 `null`，界面保存的凭据从未被读取；`frontendCallbackUri` 保存成功但 Controller 启动时固定吃 YAML，登录后的 302 仍跳 YAML 里的前端承接页。本次改造：
  - 表单按「基本信息 / 授权与回调 / 高级端点」分组，按 Provider + 渠道只显示有效字段，字段带真实必填标识、用途说明、示例占位与明确错误提示；GitHub 渠道只剩 Web，从微信小程序切到 GitHub 自动回 Web，前后端都拒绝 `github + MINI` 等非法组合（`auth.19005`，消息列出可用渠道）；
  - 启用时才严格要求凭据完整（Client ID/AppID、Secret、Web 回调地址、微信 Web 的 Scope、小程序的 jscode2session / access_token / 手机号三个端点），禁用状态允许保存不完整草稿；编辑已有配置时 Secret 输入框留空表示保留原值，填入新值则覆盖，接口仍只返回 `hasClientSecret`；
  - 单租户改为「默认租户记录优先，无记录回退 YAML」：有记录就用企业配置（含 `enabled=false` 的停用覆盖），没有记录才沿用 YAML，升级行为不突变；多租户维持「有上下文无记录即不可用」，不跨租户兜底；
  - 登录 GET 回调的前端承接页改为运行期按 `github + WEB` / `wechat + WEB` 解析，企业值优先、空值回退 YAML，账号绑定的 `frontendRedirect` 仍优先；**前端承接页只接受站内相对路径**（以 `/` 开头且不是 `//`），`http/https` 绝对地址、`//host/xxx`、`javascript:` 一律拒绝——保存期返回 `auth.19005`，运行期返回 GitHub `auth.19107` / 微信 `auth.19213` 可读配置错误，不执行跳转；
  - 微信小程序字段 label 直接说明真实用途（`userinfoUrl` = jscode2session、`tokenUrl` = access_token、`configJson` = 手机号接口 URL），删掉「额外地址放 configJson」的错误描述；`configJson` 字段名保留以兼容历史数据，仍不是任意 JSON 配置；
  - **行为变更**：单租户下已有的 `enabled=false` 记录从「忽略记录、继续用 YAML」变为「停用」，这是把界面开关真正落到运行时；数据库无 DDL 变更，存量 `github + MINI` 等非法记录读取侧保持不可用语义，不自动删除或迁移。

- `nebula-scheduler` / `docs/sql`：**任务失败信息完整落库，列宽不再成为故障源**。`scheduler_job_run.result_message` 由 `VARCHAR(512)` 扩为 `TEXT`（MySQL `LONGTEXT`），失败时记录异常链的类名与 message（不含堆栈，完整堆栈仍只进日志），MyBatis/JDBC 的长 SQL 信息不会再让整条 `UPDATE` 失败、把运行记录卡在 `RUNNING`。
- `nebula-auth` / `nebula-storage` / `nebula-frontend` / `nebula-notify` / `docs/sql`：**8 个「伪按钮权限」改判为接口权限**。`STORAGE_UPLOAD`、`STORAGE_FILE_DELETE`、`FRONTEND_CONFIG_SAVE`、`FRONTEND_APP_RELEASE_CREATE/EDIT/DELETE`、`NOTIFY_PUSH_DEVICE_QUERY`、`NOTIFY_PUSH_TEST` 改为 `@NebulaApiPermission`，常量迁入 `*ApiCodes` 并登记 `auth_api`。这些码没有管理端控件，此前挂在 `auth_button` 上导致管理端看不到、授不出去、启动对账持续报未登记。新增 `NotifyApiCodes`；`init/02-init-data.sql` 补 8 行种子（含 ADMIN 授权，存量库直接按运维 SQL 更新）。
- `nebula-base-mybatis`：`TenantTableRegistry` 启动校验按模式调整日志级别——单租户未分类表仅 INFO（受支持形态，无租户越权面），多租户未分类表改为 ERROR（真实隔离缺口）；`strict=true` 仍直接启动失败。
- `nebula-base-web`：`ExceptionHandlerAdvice` 单独处理 `AsyncRequestNotUsableException`（客户端断开 SSE/异步请求），不再落到兜底处理器写 `ApiResult`，消除 `text/event-stream` 上的 `HttpMessageNotWritableException` 与 ERROR 堆栈。
- `nebula-notify`：SSE 心跳与实时推送对「发送失败后兜底 `complete()` 与容器异步收尾竞态」抛出的 `IllegalStateException` 只记 DEBUG，不再刷 WARN。
- `nebula-auth`：`SecurityConfig` 去掉 `WebSecurity.ignoring()`，`/actuator/**`、`/error`、`/health` 改用独立的无状态 `permitAll` 过滤链，语义不变且不再触发 Spring Security 的过时告警。
- `backend`（模板）：默认配置 `nebula.crypto` 开发密钥，克隆模板即可使用落库加密。**该密钥随仓库公开，只能用于本地开发；生产必须用 `NEBULA_CRYPTO_KEY_1` 覆盖**，轮换时保留旧 key 条目用于解密历史密文。
- `backend`（模板）：启动类在代码层排除 `UserDetailsServiceAutoConfiguration`，不再生成带随机密码的内存用户（框架有自己的账号体系，Spring Security 只承担接口鉴权）。
- `docs`：**修正 `providers.wechat.enabled` 的错误描述，并补齐微信登录三层配置关系说明**。此前 `docs/projects/nebula/auth/configuration.md` §3.4 称该静态开关「只管『装配不装配』」，实际 `wechatOAuth2ProviderClient` 在 `WechatOAuth2AutoConfiguration` 中无条件注册，该字段只被启动期 `WechatOAuth2Properties.validate()` 读取（`false` 时连自检都跳过），对运行时可用性没有任何影响——按旧文档排查会得出「必须打开 YAML 开关才能启用微信登录」的错误结论。本次改为准确表述，并新增「三层配置的关系与判定顺序」一节：系统参数（数据库 `sys_param`）的两道门永远最先判定，企业记录整渠道覆盖凭据且命中记录后不回退 YAML，YAML 仅承担「无记录时的凭据兜底 + 端点字段级兜底」；同时点明「有记录但未启用」会让渠道彻底不可用、不要遗留未启用或不完整的记录，并说明企业配置接口新增的 `credentialComplete` / `missingFields` 两个字段只表达「记录自身是否完整」，不代表运行时可用性。

### Fixed

- `nebula-base-cache`：**Redis 动态缓存 `clear()` 恢复可用——批量删除不再把整个集合当成一个 Redis key**。`RedisDynamicTtlCache#clear()` 原先把已声明类型的 `List<String>` 直接传给 `RedisTemplate.delete(...)`，而 `RedisTemplate` 同时提供 `delete(Object)` 与 `delete(Collection)` 两个重载：`List<String>` 转不成 `Collection<Object>`，编译器只能选中单 key 重载，整个 `ArrayList` 被当成一个 key 交给 `StringRedisSerializer`，运行期抛 `ClassCastException: class java.util.ArrayList cannot be cast to class java.lang.String`。异常发生在删除之前，所以**旧缓存一条都没被清掉**，业务侧表现为「数据已落库、请求报错、页面继续读到旧值」；生产环境的唯一触发路径是通知分类的增删改（`NotifyServiceImpl#evictNotifyCategoryCache` → 分类缓存 `clear()`），异常后分类缓存继续存活到 TTL（默认 300 秒）。修复方式：抽出 `deleteKeys(Collection<?>)`，用 `new ArrayList<Object>(keys)` 显式构造集合后调用批量删除重载；`evict()` 一并走同一方法，不再依赖 `List.of` 的目标类型推断（它原本恰好把元素类型推断成 `Object` 而侥幸正确，表达式一改就会退化成单 key 删除）。同时补 3 个不依赖真实 Redis 的删除行为单测（`RedisDynamicTtlCacheDeleteTest`），可在默认构建中复现该异常。无 DDL、无配置键、无接口变更。
- `nebula-storage`：**`download-location` 的 PROXY `url` 改为同源相对路径**（`/api/storage/download?fileId=...`），修复网关 / 反向代理 / remote 模式下返回内网地址或 `http` 绝对地址导致预览与下载失败。此前 `StorageController` 用 `ServletUriComponentsBuilder.fromCurrentContextPath()` 按当前请求上下文拼地址，而真实部署里 TLS 终结与端口映射发生在网关侧、remote 模式下的「当前请求」更是服务间调用的内网地址，客户端拿到的 host / 协议它根本访问不到（图片变占位图、文件下载报网络错误）；单测因 MockMvc 上下文恒为 `http://localhost` 而把这个缺陷固化成了契约。现在服务端不再声称自己知道客户端看到的 origin，客户端按自身 origin / `baseURL` 解析即可，web / mobile / `packages/client-sdk` 消费方零改动（前端原本就按相对路径假设）。**`DIRECT` 直链与签名分享地址仍为绝对地址，行为与断言一个字符都没改**——预签名直链本就跨域，分享链接需在第三方浏览器直接打开，相对路径对二者无意义。查询串顺序与 UTF-8 百分号编码不变，`Cache-Control` 仍为 `private, max-age=<location-max-age-seconds>`。无 DDL、无配置键、无权限码变更；仓库外若按绝对地址使用该字段需自行补 origin（分享场景应走 `generate-signed-url`）。
- `nebula-storage`：**存储服务恢复可启动——内部端点签名校验链路不再依赖 Jackson 2 的 `ObjectMapper` Bean**。`StorageInternalWebConfig` 与 `InternalSignatureInterceptor` 仍注入 `com.fasterxml.jackson.databind.ObjectMapper`，而 Spring Boot 4 默认只提供 Jackson 3（`tools.jackson`）的 `JsonMapper` Bean（`spring-boot-starter-jackson` 不再注册 Jackson 2 的 `ObjectMapper`），容器里根本没有该类型 Bean，`NebulaStorageServiceApplication` 启动即 `NoSuchBeanDefinitionException: No qualifying bean of type 'com.fasterxml.jackson.databind.ObjectMapper'`，`StorageIntegrationTest` / `StorageImageVariantIntegrationTest` 等 13 个集成用例因此全部失败。本次把两处注入改为 `tools.jackson.databind.json.JsonMapper`，与平台默认 Jackson 3 保持一致；签名不通过时的响应体（HTTP 200 + `{"code":"storage.24028",...}`）与签名协议、拦截器行为均未改变。无 DDL、无接口变更。
- `nebula-base-web` / `nebula-notify` / `web` / `docs/spec`：**创建/更新公告接口恢复可用——`LocalDateTime` 请求字段不再因为空格格式时间而 400**。前端 `DatePicker` 按 `yyyy-MM-dd HH:mm:ss` 提交，而 Spring Boot 4 的 Jackson 3（`tools.jackson`）内置 `LocalDateTime` 反序列化只认 ISO-8601，且 `spring.jackson.date-format` 对 `java.time` 无效，`POST /api/notify/announcements` 直接 `HttpMessageNotReadableException`（`could not be parsed at index 10`）。本次在 `nebula-base-web` 新增 `NebulaJacksonAutoConfiguration` + `NebulaLocalDateTimeDeserializer` 全局放宽入参解析（空格分隔、ISO-8601、纯日期三种写法都接受，出参仍保持 ISO-8601），一处修复覆盖全仓所有裸 `LocalDateTime` 请求字段（公告、登录日志 `loginTimeFrom/To`、定时任务 `startTimeFrom/To`、App 发布 `publishedAt` 等，此前只有站内信分页两处标了 `@JsonFormat`）。同一接口另修两处必挂缺陷：①公告请求/响应字段名与后端契约不一致（前端 `pinnedFlag`/`popupFlag`，后端 `pinned`/`popup`），请求侧被 `FAIL_ON_UNKNOWN_PROPERTIES=false` 静默丢弃、响应侧恒为 `undefined`，导致置顶/弹窗永远存成 `false`、列表列恒显示「否」、编辑回填恒为关、筛选条件失效，现已把前端类型、表格列、请求与回显映射统一改成 `pinned`/`popup`；②`CreateAnnouncementReq` / `UpdateAnnouncementReq` 把 `@Min/@Max` 标在 `Boolean` 上，日期修好后会立刻撞 `UnexpectedTypeException: HV000030`（校验阶段直接 500），已移除。另新增 `HttpMessageNotReadableException` 专用处理器：请求体解析失败返回「请求参数格式错误」（i18n `common.param.invalid`）并只记 WARN，不再落兜底处理器打 ERROR 全栈报「系统异常」。规范同步：`docs/spec/06-api-design.md` 新增 §4.2「时间字段契约」与两条禁止项，契约测试 `AnnouncementDateTimeBindingTest`（MockMvc 提交空格格式）锁定回归。无数据库与接口路径变更。
- `web`：**公告管理的「刷新」按钮去掉**。工具栏里的按钮与表格右上角 `options.reload` 的刷新图标是同一能力（都走 `actionRef.reload()`），并排摆着只会让人猜「两个刷新有什么区别」。保留右上角那个，工具栏只留「新建公告」。
- `web`：**新建/编辑公告抽屉的发布时间、过期时间改用 antd `DatePicker`**。此前这两个字段是原生 `<input type="datetime-local">`：面板样式与全站 antd 组件不一致（截图里就是一个浏览器原生日历弹层），且原生控件在各浏览器下的显示格式、清除方式都不同步。现在统一为 `DatePicker showTime`，`format` 固定 `YYYY-MM-DD HH:mm:ss`（与后端契约一致），表单值在 `AnnouncementFormValues` 内为 Dayjs，`toAnnouncementRequest` 提交前格式化、`toAnnouncementFormValues` 回显时解析，日期面板的月份/星期文案沿用 `NebulaProvider` 已同步的 dayjs locale。
- `nebula-notify` / `web`：**通知模板详情补齐渠道变体的 `enabled` 字段，已启用的钉钉等渠道不再回显为「禁用」**。链路在 local 层断掉：`NotifyTemplateVariantEntity`（`is_enabled`）→ `NotifyTemplateVariantDto.enabled` 都带值，但 `NotifyTemplateVariantResp` 漏声明该字段，`NotifyLocalConverter.toResp` 的 MapStruct 映射把它静默丢弃，`GET /api/notify/templates/{id}` 的 `variants[]` 里没有 `enabled`；前端 `mergeVariantsWithDefaults` 原样透传接口数据，开关读到 `undefined` 即渲染为关闭，更严重的是再次保存时 `normalizeVariants` 的 `variant.enabled ?? false` 会把存量「已启用」直接写回 `false`，等于静默关闭渠道。本次仅在响应模型补 `enabled` 并加契约测试锁定详情接口必须透出该字段，接口其余字段与数据库不变。
- `nebula-auth`：**渠道取值统一按大写归一化，修复多租户 + PostgreSQL 下小程序 AppID 反查租户匹配失败、登录返回 `auth.15002`**。此前写链已把渠道归一化为大写存入 `auth_tenant_oauth2_provider`，而 `WechatOAuth2Controller` 仍以小写字面量 `mini` 直传 DAO 做 `eq(channel, ...)` 查询，`OAuth2MiniTenantResolverImpl` 入口也没有归一化；MySQL 的大小写不敏感排序规则掩盖了差异，PostgreSQL 上按 AppID 反查租户匹配不到记录，小程序登录直接失败。本次在 `OAuth2MiniTenantResolverImpl` 入口按 `trim().toUpperCase(Locale.ROOT)` 归一化（与写链规则一致），`WechatOAuth2Controller` 的渠道常量改为引用 `OAuth2LoginParamKeys.CHANNEL_MINI` / `CHANNEL_WEB`，消除同一渠道的大小写两套常量。无接口与数据结构变更。
- `nebula-auth`：**`getAuthConfig` 增加渠道判定诊断日志，线上可自证微信渠道为何不可用**。此前 `wechatMiniEnabled=false` 只能翻代码推断是哪一道门拦下，系统参数两个开关、provider 装配、渠道配置可用性四个门都没有任何日志。本次在 `LoginServiceImpl#getAuthConfig` 输出一条聚合 `debug` 日志，包含 `oauth2Enabled`、`wechatEnabled`、`hasWechatProvider`、`wechatWebAvailable`、`wechatMiniAvailable` 五个布尔值，键名固定便于 grep；按日志规范不输出任何凭据、密文或客户端信息。
- `nebula-auth` / `web`：**企业 OAuth2 配置列表新增 `credentialComplete` / `missingFields`，「凭据不完整或未启用导致渠道不可用」在页面上可见**。此前列表只看得到「启用」与「Secret 已配置」，无法判断记录凭据是否齐全，而单租户下「有记录即不回退 YAML」会让一条残缺或停用的记录静默锁死渠道，用户只能靠猜。本次 `GET /api/auth/tenant/oauth2-providers` 响应项增加 `credentialComplete`（记录自身是否完整）与 `missingFields`（缺失项中文标签，停用记录为 `["未启用"]`），判定规则与保存期必填校验复用同一组标签常量，两处文案不会各自漂移；前端第三方登录列表据此展示「完整 / 不可用」状态并在提示中列出缺失项。仅新增字段，`POST` 与 `init` 契约不变。
- `nebula-notify`：`PushDeviceControllerContractTest` 的权限码收集先 `Map.entry` 再过滤 null，遇到面向当前用户的无权限码端点会直接 NPE；改为先过滤再收集。
- `nebula-notify` / `web`：**通知发送记录恢复可读：详情不再必然 500、名称在微服务架构下能回填、群机器人接收人落库即脱敏**。三个问题此前同时暴露在同一个页面上：
  - **详情接口对每条记录都 500**：`target_id` 与 `receiver_user_id` 在写记录时互斥（用户型渠道无 `targetId`、群机器人渠道无 `receiverUserId`），而 `GET /api/notify/records/{id}` 用 `List.of(...)` 包住可能为 `null` 的值，必然抛 `NullPointerException`，被全局异常兜底成 500，前端只能显示「发送记录详情加载失败」。改为先过滤空值再复用既有的批量名称解析（详情与列表两条路径由此统一），用户型记录、群机器人记录、两者皆空的历史脏数据都能正常返回，名称缺失时为 `null` 而不是异常。
  - **微服务部署下接收人名称恒为空**：原链路逐用户调用 `/api/auth/users/{id}`，而唯一的 Feign 拦截器从不透传 `Authorization`，该端点又被安全链要求登录 → 401 → 异常被吞成一条不带堆栈的 WARN。现改为对整页去重后的 ID **一次**调用 auth 服务的内部批量用户查询端点（`/api/auth/internal/users/batch`，服务间签名认证），预期分支（用户已删除/不存在）安静跳过，其它异常按 ERROR 带堆栈记录但不阻断列表与详情。
  - **群机器人接收人泄露 webhook 地址**：此前把 `target.getEndpointUrl()` 原样写入 `sys_notify_record.receiver`，前端在 `targetName` 为空时又回退显示 `receiver`，页面因此出现带 `access_token` 的完整机器人地址。现改为**写入时就脱敏**（保留 `scheme://host/path`，`access_token` / `key` / `hook_id` / `sign` 等查询参数值替换为 `***`），前端不再回退 `receiver`（缺名时显示渠道名或 `-`）。
  - 升级注意事项：不做历史数据迁移，改造前落库的记录 `receiver` 可能仍是完整地址——页面已不回退显示，但直接查库/导出仍可见，需要清理请另开脚本；接口响应字段与结构不变（无新增字段）。
- `nebula-notify` / `docs/sql`：**钉钉群机器人渠道从「必然发送失败」修复为可用：列宽 + 加签 + 错误诊断**。
  - **列宽**：`sys_notify_record.channel_type` 由 `VARCHAR(20)` 加宽到 `VARCHAR(32)`（与 `sys_notify_template_variant` / `sys_notify_channel_target` 对齐）。钉钉渠道类型 `DINGTALK_GROUP_WEBHOOK` 有 22 个字符，而发送流程是「先落记录、再发请求」，20 位宽让钉钉发送在落库阶段就失败（MySQL 严格模式 `1406 Data too long` / PostgreSQL `22001 value too long`），请求根本发不出去；企业微信（19）与飞书（20）恰好通过。
  - **加签**：`sys_notify_channel_target` 新增密文列 `sign_secret_cipher`；渠道目标接口新增**只写** `signSecret` / `clearSignSecret` 与**只读** `hasSignSecret`，任何响应都不回显密钥明文或密文。密钥由 `nebula-base-crypto` 以「表 + 列 + 行 id + 租户」为作用域加密（`enc:` 前缀，密文搬到别的行解不开）；发送时按钉钉规则 `HmacSHA256(key=secret, data=timestamp + "\n" + secret)` → Base64 → URL 编码，把 `timestamp` / `sign` 附加到 webhook 地址；**未配置密钥的机器人按未加签发送**（钉钉安全设置的关键词/IP 形态）。编辑表单留空即保留原值，清除用 `clearSignSecret=true`（前端本轮未提供清除入口，契约已支持），两者同时为真返回 `notify.22049` 且不落库。
  - **错误诊断**：按渠道区分失败码——企业微信 `notify.22023`（文案本来就正确）、钉钉 `notify.22047`、飞书 `notify.22048`，另新增 `notify.22049` 覆盖加签密钥加解密失败与参数冲突。`fail_reason` 写入 `渠道: http=…, errcode=…, errmsg=…`（飞书 `code` / `msg` 统一映射），平台消息先脱敏再截断；日志与 `fail_reason` 都不含完整地址、`access_token` 或密钥。
  - **升级注意事项（存量库必须先执行脚本）**：先执行 `docs/sql/unreleased/{mysql,postgresql}/04-notify-record-channel-type-width.sql`（列宽）与 `05-notify-channel-target-sign-secret.sql`（密文列），否则钉钉发送仍会在落库阶段失败、保存加签密钥会因缺列报错。加签还需 `nebula.crypto.keys`（独立部署的 `nebula-notify-service` 必配），未配置时保存密钥 fail-closed 返回 `notify.22049`，不会退化成存明文。回滚代码可保留新增列（不生效、不丢密钥）；把 `channel_type` 改回 20 位宽前须确认存量值均 ≤ 20 字符，否则缩窄会失败或截断数据。

## [0.3.0] - 2026-11-11

### Changed

- `web`：**路由标签页改为按完整 URL（pathname + search）标识，支持同一详情页多标签并保留请求参数**。此前标签只记录 pathname，切走再切回时会 `navigate(pathname)`，`?customerId=...` 等 query 被整体丢弃，详情页拿不到参数。现在标签的 path 同时作为唯一 key 和导航目标：完整路径相同则激活已有标签，否则新建；切换、刷新、关闭回退、新窗口打开都使用该标签自己的完整路径。新增 `useRouteTabTitle`，页面可在数据加载后覆盖标签名（例如显示客户名称），手工重命名仍然优先；个人中心与站内信改为只用组件 state 管理内页 tab / 选中消息，避免内部状态写入 URL 后不断新建标签。详见 [前端设计文档](../frontend/design-and-implementation.md#54-路由标签页)。

- **单租户也启用租户读取隔离，修复系统租户模板数据污染登录、菜单和字典查询**。此前 `nebula.tenant.enabled=false` 只设置默认租户上下文、不注册 `TenantLineInnerInterceptor`，而初始化脚本把 `__system__` 的组织、角色、管理员、菜单、按钮、API、权限、字典和通知模板也写在租户表里，导致单租户登录按用户名 `getOne` 同时查到默认租户与系统租户两行并抛 `TooManyResultsException`，菜单、权限、字典等查询也会成对重复。本次调整：
  - 单租户与多租户都注册租户插件；`NebulaTenantLineHandler.getTenantId()` 改走 `TenantIdResolver`，单租户缺上下文回落 `default-tenant-id`，多租户缺上下文仍然失败；
  - `TenantTableRegistry` 启动校验按模式分流：多租户 `strict=true` 仍启动失败，单租户只汇总一条 WARN 并按全局表放行，未分类表不再逐条刷屏；
  - 单租户下未分类业务表（例如尚未接入多租户的 Mart 表）继续按全局表放行，无需登记 `ignore-tables`；开启 `enabled=true` 前仍要求完成分类；
  - 行为变更：`enabled=false` 不再等于「不装租户拦截器」。规范与租户文档中的单租户描述已同步。

- **租户字段收敛为单一契约：`tenant_id NOT NULL`、无数据库默认值、服务端统一解析**。此前 41 张租户表的 `tenant_id` 依赖数据库 `DEFAULT`，单租户下由数据库兜底，导致 DDL、实体填充、手写 SQL、存储 key、事件/Outbox 各自出现空串、`__system__` 或不同默认值。本次统一为：
  - DDL：租户表 `tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> '')`，删除所有 `DEFAULT`；唯一键/索引以 `tenant_id` 开头；
  - 解析：新增 `TenantScoped` 标记与 `TenantIdResolver`，顺序为实体显式值 → `TenantContext` → 单租户 `nebula.tenant.default-tenant-id` → 多租户缺失即失败；`BaseFieldHandler` 只对 `TenantScoped` 实体写入；
  - 请求：单租户下 `TenantContextFilter` 为每个请求设置默认租户上下文；多租户保持令牌/域名解析；
  - 存储/事件/Outbox/调度/审计：移除空串与 `__system__` 业务兜底，存储 key 统一 `t/{tenantId}/` 前缀，应用事件、Outbox、消费记录、调度记录全部显式带租户；
  - SQL：`docs/sql/init/{mysql,postgresql}/02-init-data.sql` 与 `0.2.1`–`0.2.5`、`unreleased` 的所有租户表 `INSERT` 显式写入 `tenant_id`，MySQL 使用 `@default_tenant_id`，PostgreSQL 使用 `current_setting('nebula.default_tenant_id')`，模板数据保持 `'__system__'`；PostgreSQL `ON CONFLICT` 目标同步加入 `tenant_id`；
  - **破坏性变更**：旧数据库不能直接升级，需删除后按 `docs/sql/init/` 重建；自定义 SQL、下游实体和手写 INSERT 必须显式提供 `tenant_id`，否则被非空约束拒绝；
  - 新增 `DefaultTenantValidator`：启动时校验默认租户存在且为 `ACTIVE`；新增 `TenantIdResolver` / `BaseFieldHandler` / SQL 契约测试。

### Added

- `nebula-base` / `nebula-auth` / `nebula-notify` / `web` / `docs/sql`：**邮件与通知模板统一模板化，并支持 HTML 邮件**。此前事务邮件正文写死在 Java 里，通知模板只支持 `${key}` 字符串替换，控制平面邮件无法调整文案。本次统一改用 Thymeleaf core 渲染：纯文本 `TemplateMode.TEXT`、HTML `TemplateMode.HTML`，只引 core 不引 starter，避免把 Web 依赖带进 gateway。
  - 新增 `nebula-base-common` 模板基础设施：`TemplateProperties`（`nebula.template.*`）、`TextTemplateRenderer` / `ThymeleafTextTemplateRenderer`、`TemplateContentType`、`EmailMessage`、错误码 `common/template 01040001–01040003`。模板按 `locations` 顺序查找 `location + name + .txt/.html`，业务方把自己的目录放在 `classpath:/templates/` 前面即可覆盖内置模板；`cacheable` 按文件 `lastModified` 自动失效，`validate-on-startup` 在启动阶段校验模板。
  - 事务邮件模板移入 resources：验证码、管理员重置密码、成员邀请、加入企业欢迎，共 4 组 subject/body，每组带 `.txt` 与 `.html`。控制平面邮件**统一发送 HTML 正文**（纯文本作为不支持 HTML 客户端的兜底），HTML 模板缺失视为配置错误，不静默降级成纯文本；邀请链接、临时密码等变量只进入模板上下文，不写日志。
  - 通知中心模板仍存 `sys_notify_template_variant`，但改用同一渲染器：删掉 `${key}` 字符串替换，新增可选 `html_content_template` 列（仅 EMAIL 渠道），配置后发送 `multipart/alternative`，同时带纯文本和 HTML；非 EMAIL 渠道配置 HTML 返回 `22046`。
  - **破坏性变更**：数据库通知模板不再兼容 `${key}`，必须迁移为 `[(${key})]` / `[(${notify.xxx})]`；字段编码收敛为 `^[A-Za-z_][A-Za-z0-9_]*$` 且不得使用保留变量 `notify`；`AuthEmailSender` / `ControlPlaneEmailSender` 的 `send` 改为接收 `EmailMessage`。未迁移的模板会把 `${key}` 当普通文本原样发出。
  - 升级脚本 `docs/sql/unreleased/{mysql,postgresql}/05-notify-template-thymeleaf-html.sql`：加列 + 字段编码检查 + `${key}` → `[(${key})]` 转换 + 残留复核；`init/` 两套脚本同步新列，`PASSWORD_RESET` 种子模板改为新语法并补 EMAIL HTML 示例。Web 模板管理页新增 EMAIL HTML 内容模板输入与详情展示，变量提取覆盖 HTML 模板，字段编码校验同步收紧。
  - 数据平面模板配置弹窗增加常驻「模板使用说明」，覆盖自定义参数、内置变量、条件语法、渠道差异和字段编码规则；「查看内置变量」改为弹窗，按「时间相关 / 发送上下文」分组列出 15 个自动注入变量的说明与纯文本/HTML 写法，各渠道内容模板补充真实占位示例。

- `nebula-auth` / `web` / `control` / `mobile` / `docs/sql`：**租户管理员可自助维护企业资料与登录页品牌**。数据平面新增「系统管理 → 企业设置」(`/system/settings/tenant`)，包含基础信息、品牌与登录页、登录与安全、企业标识四个页签；租户可维护名称、简称、Logo、对外联系邮箱/电话、官网、地址、行业、简介、默认语言/时区，以及登录页 Logo、标题、欢迎语、主题色、favicon、背景图。企业代码、域名、状态由平台持有，租户只读。新增 `GET/PUT /api/auth/tenant/profile`，写接口由 `TENANT_PROFILE_QUERY` / `TENANT_PROFILE_UPDATE` 权限码控制并默认授予 `ADMIN`，平台会话调用直接拒绝；保存后清理租户解析缓存。`auth_tenant` 新增 `short_name`、`contact_phone`、`website`、`address`、`industry`、`description`、`locale`、`timezone`、`branding_json`，`/api/frontend/init` 的 `tenant` 节点下发资料与品牌，Web 登录页/布局和移动端「我的」页据此渲染；控制平面保留编辑同样字段的能力，但不写租户审计、不通知租户。移动端只读展示企业信息，不提供编辑入口。

- `control` / `docs/sql` / `web`：**多租户控制平面独立为 `control/` 工程，控制面与数据面解耦**。新增独立 Vite + React + Ant Design SPA，部署在独立域名或端口，只面向平台管理员：登录走独立入口 `/api/auth/platform-login`，直接认证 `auth_person` 中的平台管理员，**只支持账号 + 密码**，不携带租户头、不绑定任何租户；令牌复用同一套不透明令牌缓存，但会话类型为 `PLATFORM`，邮箱/手机号仅作为全局用户信息字段展示，不提供验证码或 OAuth 登录。登录后强制校验 `/api/auth/current-user` 的 `sessionType=PLATFORM` 且 `platformAdmin=true`，非平台管理员立即退出并拒绝进入。控制平面使用独立的 `nebula-control.*` 令牌键，不与数据平面 `nebula-web.*` 混用；页面包含控制台概览、企业管理（创建/编辑/启停/删除/域名/成员邀请）和全局用户查询。后端 `PlatformAdminGuard` 改为只校验平台会话与 `platform_admin` 标记，不再要求默认租户；数据平面不提供平台管理入口。
  - 初始化数据分离两个管理员账号：`platformadmin`（`platform_admin=1`，无 `auth_user` / `auth_person_user` 关联，只用于控制平面）与 `admin`（`platform_admin=0`，通过 `auth_person_user` 绑定默认租户 `ADMIN` 成员，只用于数据平面）；删除默认租户内 `SUPERADMIN` 角色与「租户配置」菜单；后端能力标记 `auth_person.platform_admin`、`PlatformAdminGuard` 与 `PLATFORM_ADMIN_REQUIRED` 错误码保持不变。
  - `docs/spec/12-multitenancy.md` 同步为「控制平面 + 数据平面」双平面模型，补充控制平面登录限制、独立令牌、API 表面与验收矩阵；`README.md`、模板仓 `AGENTS.md`、`rename-project.sh` 与同步工作流 `TEMPLATE_DIRS` 均加入 `control/`。

- `nebula-base` / `nebula-param` / `web`：**敏感字段落库加密（`nebula-base-crypto`）**——数据库里的机密值（SMTP 授权码、初始化密码等）此前只能靠环境变量解决，落库、备份、Binlog、只读副本、缓存里全是明文。本次加一层按行声明的落库加密：`sys_param.is_encrypted = 1` 的行自动加解密，业务代码零改动（`getParamValueByKey` 拿到明文，写接口收明文）。算法只做 AES-256-GCM、**零第三方依赖**（只用 JDK `javax.crypto`），密钥走 `nebula.crypto.keys` 配置（推荐环境变量注入，也可直接写值——框架不校验来源）。
  - 落库格式 `enc:v1:aes-gcm:<keyId>:<base64url(iv‖ciphertext‖tag)>`，AAD 绑定 `nebula ␟ v1 ␟ 算法 ␟ keyId ␟ 表.列 ␟ 自然键`——把密文挪到另一行或另一列会解密失败，而不是静默解出错误的值。GCM 用 12 字节 IV + 16 字节 tag，`Cipher` 实例按 ThreadLocal 复用：实测 0.43µs/op 对 3.24µs/op，且只有复用实例才拿得到 JDK「同密钥内 IV 不可重复」的防护（每次 new 的 `Cipher` 内部没有历史 IV 可比）。
  - **加密范围用数据声明、不做配置开关**：`is_encrypted` 是写意图、`enc:` 前缀是存储事实，读取端永远以事实为准；标记为 1 但值仍是明文（迁移窗口内）时返回明文并记 ERROR，下次写入自动加密。**不引入非对称加密、不引入国密**；密钥直接作 AES 密钥、不做 HKDF 派生（AAD 已把「表.列 + 自然键」绑进密文，派生密钥想解决的功能与它重叠）。信封解析按首/末冒号切分（`split(":", 3)` 在 keyId 含冒号时会错位），AAD 用 ASCII US（U+001F）分隔（用 `|` 会被 `keyId="x|sys_param.param_value"` 构造出字段注入碰撞）。
  - **刻意不用 MyBatis `TypeHandler` / 拦截器做透明加解密**：全局 String 注册会加密一切；`Wrapper` 条件绑定不经字段 typeHandler；`UpdateWrapper.set()` 绕过实体直接写库、会静默写明文。改由参数模块在 Service 层收口（读经 `getParamValueByKey`、写经 `saveOrUpdateSystemParamByKey`），既有约 10 处消费点零改动。
  - 新增配置 `nebula.crypto.*`（`algorithm` / `active-key-id` / `keys[].{id,secret}`）。`keys` 为空允许启动（打 WARN）但写非空加密值必报 `01030001`——**绝不静默落明文**；密钥配置非法（id 为空或重复、secret 长度不符、`active-key-id` 指向不存在的密钥）则**启动失败**（`01030006`），避免「以为加密了其实没有」。新增错误码段 `01030001`–`01030007`（写路径无密钥 / 信封损坏 / 完整性校验失败 / 算法未装配 / 密钥不可用 / 配置非法 / 重复加密），中英文 i18n 齐备。
  - 接口契约：详情接口在 `is_encrypted=1` 时**不回传值**（只回 `configured` 布尔），列表接口维持不返回值的事实；创建接口可带 `encrypted`（仅创建生效），**更新接口不接受该字段**（标记属数据变更）；提交值等于库中现值即视为未修改，避免前端回填值导致二次加密（不可逆）。`SystemParamDetailDto` / `SystemParamDto` / `CreateSystemParamCommand` 及 local 层请求响应同步加字段，新增参数错误码 `21009`（加密存储只支持 STRING 类型）。
  - 前端新增 `web/src/components/encrypted-value-field/`：只呈现「是否已配置」，密文永不进入输入框（占位恒为 `****`，不泄露密文长度）；编辑态是三态意图（`keep` 省略字段 / `set` 提交新明文 / `clear` 提交空串），清除走二次确认；参数中心的「查看」按钮对加密行不再渲染（那是既有的明文回显通道），加密行改用「加密存储」标记。创建参数时新增「加密存储」复选框，勾选后 `data_type` 联动锁为 STRING。
  - 运维：`docs/sql/unreleased/{mysql,postgresql}/03-sys-param-encrypted-flag.sql` 加列并标记存量机密行（`notify.email.password`、`login.username.reset-default-password`），`init/` 两套初始化脚本同步；回填作业 `param.encrypt.backfill`（幂等，跑完人工停用）与重加密作业 `param.encrypt.rekey`；密钥轮换、回填、回滚与已知边界写在 `nebula-base/nebula-base-crypto/README.md`。规范落地见 `docs/spec/09-security.md` §3.4（保护边界、加密列禁进 `WHERE`/`ORDER BY`/`GROUP BY`/唯一索引、密钥不得进配置/DB/日志/审计、缺密钥行为、`is_encrypted` ↔ `enc:` 一致性）。

- `nebula-storage` / `web`：**服务端代理下载补 HTTP 缓存语义，并修复 Web 端缩略图一直在拉原图的问题**。此前 `GET /api/storage/download` 只设 `Content-Type` 与 `Content-Disposition`，没有任何缓存语义，客户端刷新页面必然重新拉一遍全量字节——即使前端已经存在「预览地址复用」的 hook。
  - **预览与下载按语义分流**（见 `docs/spec/10-config.md` §5.5）：未传 `filename` 即预览，响应改为 `Content-Disposition: inline` + `Cache-Control: private, max-age=300, must-revalidate`；传了 `filename` 即下载，保持 `attachment` 并改为 `no-store`——带附件名的下载语义是「拿最新的一份」，可缓存会让替换后的同名文件取不到。**预览一律 `private` 不用 `public`**：文件受 `STORAGE_FILE_QUERY` 权限保护，进共享缓存等于把受控内容暴露给中间代理。
  - 预览响应带强 `ETag`（`fileId` + `variant`）与 `Last-Modified`，命中 `If-None-Match` / `If-Modified-Since` 时返回 304。ETag **必须把 variant 拼进去**，否则缩略图与原图共用标识会互相串内容。304 的判定放在打开内容流**之前**，且内容流以 `Supplier` 惰性传入——否则条件命中时白白打开（并泄漏）一个文件流。这是 ETag 成立的**前提约束**：正式文件一经绑定即视为不可变，替换内容必须换新 `fileId`，复用旧 `fileId` 覆盖会让客户端拿着旧 ETag 取到过期内容。
  - 签名分享下载 `/api/storage/download-signed` 恒 `no-store`：它带次数与时效限制，任何缓存都会让下载计数失真或让过期凭据继续可用。`download-location` 给 `private, max-age=60` 的短缓存，必须显著短于直链有效期（默认 300 秒），否则客户端会反复拿到已过期的直链。
  - **修掉一个此前空转的 bug**：`mapStorageFileToUploadFile` 构造缩略图 URL 时用 `buildStorageDownloadUrl(file.id, file.fileName)`，**没带 `variant=thumb`**，而 `useStoragePreviewUrl` 的注释却写着「variant 保留，缩略图仍取派生版本」——上游压根没传下来。结果是每个缩略图位都在下载原图，后端 `variant=thumb` 的派生机制整条链路在 Web 端从未生效。现在按 `variants` 里确有 `thumb` 才带 variant：派生不存在时若仍传，服务端每次都会回退原图并打一条 WARN 日志。
  - 直链模式下 HTTP 缓存不生效（每次签发的 URL 都不同，缓存键必然变化），这是结构性问题，重复下载的治理交由对象存储侧 CDN 与客户端缓存策略，本次不覆盖。

- `nebula-notify` / `web`：**站内信面板化——铃铛由「Dropdown + 5 条预览」改为 Popover 通知面板，订阅管理从个人信息页迁入面板**。看消息与配订阅收敛到同一入口，对标腾讯云控制台的站内信形态。
  - 面板内三视图（列表 / 消息详情 / 订阅管理）在同一容器内切换、不跳路由。列表常驻挂载、靠 CSS 隐藏，往返详情不丢筛选与分页状态；每次打开自增 `openToken`，面板回到列表视图并重新拉取。原本挂在个人信息页的消息设置卡迁入面板（`NotifyPreferenceCard` 由 `pages/profile/info/` 移到 `components/`），`ProfileInfoPage` 不再渲染它。
  - **为此给站内信补上「类别」这一维**：`sys_site_message` 此前只有 `record_id`，取类别得经 `sys_notify_record.category_code` 关联，而该表属管理端权限可见，用户端列表不该依赖它。做法是落库时把类别冗余一份到站内信（`resolvedNotify.categoryCode()` 本就非空，空值已兜到 `DEFAULT`），`ALTER TABLE` 加 `category_code VARCHAR(32) NOT NULL DEFAULT 'DEFAULT'`，存量用 `UPDATE ... JOIN`（PostgreSQL 用 `UPDATE ... FROM`）回填，并建 `(receiver_user_id, category_code)` 索引，让「按类别筛选」退化成一次等值匹配。升级脚本见 `docs/sql/unreleased/{mysql,postgresql}/01-site-message-category.sql`，`init/` 两套初始化脚本同步。
  - 新端点 `GET /api/notify/site-messages/categories`（当前用户实际有消息的类别 + 总数 / 未读数，按未读数降序）、`PUT /api/notify/site-messages/read-all`（可选 `categoryCode`，返回受影响条数）。两个端点的归属一律取 `CurrentUserContext`，**连 `receiverUserId` 字段都不收**；不复用既有 `/categories/list` 是因为它带 `NOTIFY_CATEGORY_QUERY` 管理端权限。一键已读入口带 Popconfirm 二次确认，前端按服务端返回条数修正未读数（`useNotifyStore` 新增 `decrementUnreadBy`），不再走「先拉全部未读 id 再批量」的放大路径。
  - 聚合 SQL 刻意拆成两条 `@Select`：`read_status` 在 MySQL 是 `TINYINT(1)`、PostgreSQL 是 `BOOLEAN`，`SUM(CASE WHEN read_status = 0)` 在 PG 上会类型不匹配；`readStatus` 作为绑定参数交给驱动转换，并以带类型的 DTO 映射避开 `listMaps` 在 H2 / PG 上返回列名大小写不一致的坑。
  - 列表抽到 `web/src/components/site-message-list/`，面板（`layouts/`）与全文页（`pages/notify/inbox`）复用同一份实现。全文页的 ProTable 换成自研列表后补了 `selectable` / `renderBatchActions`——多选与批量已读未读本是 ProTable 的能力，不做就是功能回退，列表只管勾选状态、具体动作由全文页注入；随之删掉失效的 `site-message-table.tsx`、`inbox.styles.ts` 与死代码 `use-notification-inbox.ts`。`/notify/inbox` 的公告 Tab、删除、标记未读、多选全部保留。
  - `packages/client-sdk`：补端点常量 `NOTIFY_ENDPOINTS.siteMessagesCategories` / `siteMessagesReadAll`，类型补 `SiteMessageCategoryResp`、`MarkAllSiteMessagesReadReq` 与 `SiteMessageResp.categoryCode` / `categoryName`。
  - i18n 命名空间定名 `siteMessage`（zh-CN / en-US）而非原设计的 `notify`：`NebulaNotifyMessages` 已被管理端 `system.config.notify` 占用，同名 interface 会被 TypeScript 声明合并成一个形状，导致两处文案互相补齐报错。
- **模板仓根新增 `AGENTS.md`**，源码在主仓 `.github/template/AGENTS.md`，由同步工作流拷入模板仓根。此前模板仓根只有手工维护的 `README.md` / `.gitignore`，fork 用户的 AI 协作入口是缺的：`web/AGENTS.md` 只讲前端分层、`backend/README.md` 只讲后端启动，没有一份东西回答「这个仓库是什么、以后怎么跟上上游」。文档按两章写：一、这个仓库是什么、提供什么（`backend` / `web` / `mobile` / `packages` / `docs` / `.agents` / `scripts` 逐目录说明）；二、如何与上游同步——把 `nebula-template` 始终留在 remote 当上游，起步是 clone 后 `git remote rename origin upstream` 再挂自己的 `origin`（保留模板提交历史，这是后面能直接 merge 的前提），升级是 `git fetch upstream && git merge upstream/main`，冲突只落在自己改过的文件上；并写明用 merge 不用 rebase、后端 `<nebula.version>` 随上游一起来、要锁版本就 merge tag。
  - 源码放主仓而不是直接写在模板仓：模板仓顶层整体是生成物（每次同步清空重建），放主仓才能被版本管理、评审，并与同步规则一起演进。主仓 `AGENTS.md` 的同步说明里也点名了这层来源，避免下次又有人直接去模板仓里写。

### Fixed

- `nebula-scheduler` / `nebula-auth` / `web`：**租户停用后其 Cron 任务仍会继续触发执行**。此前 `updateStatus()` 只改 `auth_tenant.status`，而 Quartz 线程不经过 HTTP 鉴权链，`TenantResolver` / 令牌过滤器对 ACTIVE 的校验拦不到定时任务：租户被置为 `SUSPENDED` / `EXPIRED` / `DELETED` 后，`tenantId:jobCode` 触发器的 Cron 照常到期，分发器也照常拉取 handler 执行。现分两层收口：
  - **状态变更联动**：新增 `TenantStatusListener`，`updateStatus()` / `delete()` 在事务提交后通知调度模块，暂停该租户全部 Trigger；恢复 `ACTIVE` 时只恢复仍 `enabled` 且配置了 Cron 的任务。系统租户与 `nebula.tenant.enabled=false` 的单租户模式不参与联动。停用时同时清除 `tenantByDomainCache` 的 `code:` / `host:` 键，避免匿名请求继续按缓存解析到已停用租户。
  - **执行前兜底**：`SchedulerDispatchService.execute()` 与手动触发 `triggerNow()` 再次校验租户状态（`TenantActiveChecker`，多租户应用由 auth 实现为 `TenantResolver.requireActive`）。不可用时手动触发返回 `27014 TENANT_INACTIVE`，自动触发把本次运行记为新增的 `SKIPPED` 状态而非静默不执行；停用期间同步任务定义也会立即重新暂停 Trigger。状态查询异常按可用处理，避免一次查询故障冻结所有租户的调度。
  - 调度引擎 SPI 新增 `suspend` / `resume`（Quartz 对应 `pauseTrigger` / `resumeTrigger`，XXL 对应 `stopJob` / `startJob`），前端运行状态枚举、标签颜色与中英文文案同步补 `SKIPPED`。

- `docs/sql/init/postgresql/01-init-structure.sql`：`frontend_app_release` 是全局表，但两个索引错误地带上了不存在的 `tenant_id` 列，导致 PostgreSQL 全量初始化在建索引处直接失败。现与 MySQL 和表分类保持一致，索引改为 `(platform, channel, version_code)` 与 `(platform, channel, release_status, version_code)`。

- `.github/workflows/sync-template.yml` / `scripts/sync-template.sh`：**模板仓 `scripts/` 只同步 `rename-project.sh`**。整个 `scripts/` 目录此前随 `TEMPLATE_DIRS` 原样同步，于是主仓自用的三个脚本也进了模板仓，而它们对下游全是坏的：`set-version.sh` 与 `sync-template.sh` 都读主仓根 `pom.xml` 的 `<revision>`（模板仓没有根 pom，也没有 `.github/`，前者会直接 `die`），`javadoc-audit.sh` 汇总的是主仓各模块的公共类型 Javadoc 覆盖（模板仓只有 `backend/` 一个模块）。用户看到这些脚本只会以为能用。做法是在同步步骤里校验模板仓 `scripts/` 恰好含 `rename-project.sh`：将来往 `scripts/` 加脚本时同步会当场失败（与「静默缺目录」相反的失效方向——这次要防的是悄悄多带一个下去），加之前先确认它面向 fork 用户。
- `scripts/sync-template.sh`：同步目录清单缺 `mobile/` 与 `packages/`（脚本自称与 CI 等价，实际产出的模板是残缺的），补齐后两份清单已断言一致。同时把拷贝从「先 `cp -r` 再删依赖目录」改为 `rsync` 带排除清单：本地是开发工作区，`mobile/node_modules`（1.1G）与 `mobile/harmony/oh_modules`（454M）真实存在，老写法会白拷近 2G 再删掉（CI 无此问题，它的工作区是干净 checkout），并加了一条「依赖目录残留即失败」的自检。脚本因此依赖 rsync。
- `.github/workflows/sync-template.yml`：排除鸿蒙构建产物写的是 `mobile/ohos/...`，而工程目录实际叫 `mobile/harmony/`，这行等于没生效（真正兜住这些产物的是同步过去的 `mobile/.gitignore`）；头部「主仓不含三端工程目录」的注释也已过时（主仓就有 `ios/` `android/` `harmony/`）。

### Changed

- `docs/sql` / `backend` / `.github/workflows`：**明确模板工程的数据库升级边界**。模板仓只同步 `docs/sql/init/` 与已发布的 `<版本号>/` 目录，`docs/sql/unreleased/` 不再进入模板仓（它是主仓开发期脚本，升级时不应执行）。`backend/README.md` 与文档站「升级」章节补齐数据库增量脚本步骤：`init/` 只用于全新库，存量环境必须按 `docs/sql/<目标版本>/{mysql,postgresql}/` 从当前版本的下一个版本目录按序执行到目标版本。升级 SQL 以仓库中的版本目录为准，文档站只提供索引与说明。
- `nebula-auth` / `web` / `control` / `mobile` / `packages/client-sdk` / `docs/sql` / `docs/spec`：**平台账号（`auth_person`）移除邮箱、手机号与找回方式，只保留用户名 + 密码登录**。后端删除 `email`、`email_verified`、`phone`、`phone_verified`、`recovery_mode` 字段及对应 DTO/实体映射，删除平台绑定的邮箱/手机号验证码接口（`/api/auth/login/binding/code/send`、`/api/auth/account/person/code/send`、`/api/auth/account/person/email/bind`、`/api/auth/account/person/phone/bind`）与 `19019 PERSON_CONTACT_TAKEN` 错误码，`BIND_EXISTING` 只校验已有平台账号的用户名 + 密码；绑定挑战不再下发租户邮箱/手机号预填值，平台会话也不再填充联系字段。数据平面「平台个人信息」移除邮箱/手机号展示与绑定弹窗，「账号安全」只保留修改密码；控制平面全局用户列表/详情移除联系方式；移动端平台账号页与绑定页同步收缩。初始化 SQL（MySQL/PostgreSQL）删除相关列、唯一键与种子值。**保留** `auth_tenant_invitation.email`：控制平面邀请成员时仍可填可选邮箱用于发送邀请邮件；租户账号 `auth_user` 的邮箱/手机号及其登录方式不受影响。`docs/spec/12-multitenancy.md` 同步为平台账号只有用户名 + 密码，并删除 19019 与 5.5 联系方式预填/验证章节。
- `web`：**个人详情页的平台账号页改为纵向分块布局**。多租户模式下首个页签由「租户个人信息」更名为「企业个人信息」；「平台个人信息」去掉「平台资料 / 账号安全 / 我的企业」二级页签，改为顶部单卡直接展示完整平台资料（用户名、显示名称、账号 ID、状态）并提供内联编辑，下方依次渲染「账号安全」与「我的企业」两个区块。账号安全区块只保留修改密码；「退出所有企业」移到「我的企业」卡片标题栏最右侧，减少一屏内的卡片堆叠与空白。
- `nebula-auth` / `nebula-base` / `docs/sql`：**菜单、按钮、接口权限改为租户隔离**。`auth_menu`、`auth_button`、`auth_api` 此前按全局表处理，导致租户 A 删除或调整菜单会直接影响租户 B，且菜单缓存 `authMenuEnabledListCache` 也未加租户前缀。现三表补 `tenant_id`，唯一键改为 `(tenant_id, code)`，实体继承 `TenantBaseEntity`，`TenantTableRegistry` 改归 T 类，菜单缓存退出全局缓存清单；ADMIN 权限种子只按当前租户资源生成，初始化脚本里按 code 清理菜单的语句也补上 `tenant_id` 条件。系统租户保存菜单/按钮/API 模板副本，新建租户由 `TenantResourceProvisioner` 复制并授予 ADMIN，复制后各租户可独立排序、隐藏和删除。
- `docs/sql` / `nebula-auth`：**系统租户升级为完整的新租户模板**。系统租户 `__system__` 除菜单/按钮/API 外，新增 `ROOT` 组织、`ADMIN` 角色、`admin / 123456` 管理员账号、user-role/user-org 关联，以及 ADMIN 对全部模板资源的权限。`TenantResourceProvisioner` 改为整体克隆组织、角色、账号、关联、资源和权限并按新 ID 重映射，根组织名称替换为新租户名称；创建租户时默认得到 `admin / 123456`，请求显式传入的 `adminUsername` 等字段覆盖模板值，不再默认生成初始管理员邀请令牌。前端创建租户表单同步改为提示默认账号，并删掉无用的邀请令牌回显。`TenantResolver` 同时拒绝把系统租户解析为登录租户，避免模板管理员账号成为可登录入口。
- `docs/sql`：平台管理员 person 用户名由 `admin` 改为 `platform_admin`；默认租户内新增 `auth_user` `platform_admin / 123456`，授予 `ADMIN` + `PLATFORM_ADMIN` 并绑定该 person。内置 `admin` 账号保留但不再绑定平台账号、不授予 `PLATFORM_ADMIN`，首次登录仍需完成绑定。同时明确系统租户 `id=__system__`、`code=system` 只是平台继承/模板命名空间，不是可登录租户。
- `docs/sql` / `nebula-auth` / `web`：**收紧平台管理入口与租户域名配置**。ADMIN 角色的菜单授权排除「租户配置」三项菜单，只有 `PLATFORM_ADMIN` 角色可见，避免内置 `admin` 绑定后仍看到平台菜单；平台管理员在默认租户的租户详情中统一维护域名，抽屉增加归属说明、按 `<code>.<base-domain>` 预填，并把域名状态显示为中文。启动期 `StorageUploadCeilingGuard` 与权限登记对账显式切到默认租户执行，消除多租户开启时的上下文缺失告警；裸基域上的 `/api/*` 匿名请求在无法定位租户时返回 `19001 未指定租户`，不再落到「系统异常」。个人中心/平台管理的旧路径（`/account*`、`/platform*`）保留到新路由的跳转，账号状态改为中文。

- `scripts/set-version.sh`：**新增 `--release` 发版模式，把「必须与版本号同一步完成」的动作固化进发版提交**。此前脚本按文档把 `backend/pom.xml` 的 `<nebula.version>` 当作「发版后回填」的事，于是发版提交（也就是 tag）里 backend 引用停在上一个版本，而同步工作流按 tag 把模板仓写成新版本——两者从发版那一刻起就漂移（`v0.2.5` 的 tag 内 backend 仍是 `0.2.4`，主干由补提交 `00cc36b3` 才对上）。现 `--release` 一次做完全部机械动作，全部并入同一个发版提交：升 `revision` 与 docker 默认版本、把 `backend/pom.xml` 的 `<nebula.version>` 指到本版本、`docs/sql/unreleased/` 非空时整体更名为 `docs/sql/<版本号>/`（并重建空的方言子目录）、更新 `docs/sql/README.md` 的「当前版本为」一行、把 CHANGELOG 的 `[Unreleased]` 定为 `[<版本号>] - <今天>` 并留出新的空 `[Unreleased]`。各版本目录的脚本说明仍需人工补写，脚本会在结束提示里点名。
  - **刻意与开发期升版区分**：不带 `--release` 的升版行为不变，仍**不动** `backend/pom.xml`——开发版本尚未上架 Maven Central 时，模板引用必须停在最近一个已发布版本，否则模板工程无法构建。
  - `--release` 拒绝 `-SNAPSHOT`（发布版本不会是快照）；重复执行幂等（版本已就位时只补作未完成的收口，已存在的版本目录与已写好的 `[X.Y.Z]` 段落都跳过）。
  - 顺手修掉一处新写入的 `unbound variable`：提示语里的 `$today` 紧跟全角逗号，bash 会去找名为 `today，` 的变量——与历史上 `$NEW_VERSION` 紧跟中文括号那次是同一类问题，现统一改用 `${...}`。

### Security

- 全仓：**敏感数据暴露面治理（与落库加密同批次，五项）**——加密列如果还能从别的通道读到，等于没加密。
  - `GET /api/frontend/caches` 此前**没有任何权限码**，且把缓存条目值序列化回传：其中 `systemParamByKey` 是系统参数实体、`authSessionCache` 是含原始访问令牌的会话。现登记 API 权限码 `FRONTEND_CACHE_QUERY`（`auth_api` 种子行 + `docs/sql/unreleased/{mysql,postgresql}/04-exposure-hardening.sql`，并为 ADMIN 补授权），并加**缓存名拒绝清单**：系统参数、会话/令牌、验证码、找回密码、在线用户、第三方登录态等命名空间不再出现在列表结果里，`deleteCache` 同样拒绝这些命名空间（避免绕过列表直接操作认证态缓存）。**两层缺一不可**：权限注解受 `nebula.auth.permission.enforce-enabled`（默认 `false`）门控，默认部署下真正兜底的是拒绝清单。
  - 密码重置事件 `UserPasswordResetEvent` 的载荷此前带**重置后的默认密码明文**，而该事件会落 `event_outbox.payload_json`（该列不做任何脱敏）——等于把密码长期写进数据库。现载荷去掉 `defaultPassword`，通知模板同步不再渲染该占位符：删掉 `sys_notify_template_field` 的该字段行（它「必填且无默认值」，留着会让新的发送逻辑抛「模板字段必填」），并把正文里的「重置后密码：`${defaultPassword}`。」整句换成「向管理员索取 / 忘记密码」文案。
  - 审计默认脱敏字段补入 `email`、`receiver`、`loginAccount`（原清单只有 `phone` 等）。
  - 生产环境（`--spring.profiles.active=prod` / `SPRING_PROFILES_ACTIVE=prod`）启动期强制关闭验证码日志开关 `nebula.auth.code.log-enabled`：开着它等于把验证码交给日志采集链路，守卫让启动直接失败，而不是等第一次发码才发现。非 prod 环境（本地、CI）不受影响。
  - `NotifyEmailConfigSupportTest` 中疑似**真实 SMTP 授权码与邮箱**已替换为占位符。**替换不等于轮换**：该凭据曾随提交进入仓库历史，对应邮箱的 SMTP 授权码必须由运维重新生成并作废旧值（本次未改动线上凭据，也无法验证其是否已更换）。

## [0.2.5] - 2026-10-09

### Added

- `nebula-notify` / `web`：**新建通知模板时即可配置渠道变体**。此前渠道变体只能在「编辑」里逐个修改（且创建后服务端按固定渠道集合自动补占位行），创建与配置割裂。现 `POST /api/notify/templates` 的请求体新增可选 `variants`（渠道 / 启用开关 / 主题模板 / 内容模板），未传时仍按 `NotifyChannelTypes.ALL`（现为 6 个渠道，含 `PUSH`）自动生成禁用占位变体，保持向后兼容。
  - **内容模板改为「启用才必填」**：`content_template` 不再强制非空，仅当该变体 `enabled = true` 时校验非空（新增错误码 `22045 TEMPLATE_VARIANT_CONTENT_REQUIRED`，zh_CN / en_US 同步）。这同时修掉一个老问题——旧编辑流程因 `@NotBlank` 拒绝空占位内容，导致「只想启用一个渠道」也得把其余渠道全填满才能保存。
  - 前端模板表单的渠道变体区由 `Form.List` 重构为对全部渠道固定渲染的 `Tabs`，每个页签 `forceRender`。**这是一处真实缺陷的修复**：antd 页签懒挂载，未激活页签里的 `Form.Item` 不注册，`validateFields()` 只返回已注册字段——旧实现新建模板时 6 个渠道里只有当前激活的那个被提交，其余静默丢失。
- `docs/sql`：`NOTIFY_CHANNEL_TYPE` 字典补 `PUSH`（移动推送）项，`init/{mysql,postgresql}/02-init-data.sql` 与新增的 `unreleased/{mysql,postgresql}/03-notify-channel-dict.sql` 一并登记（升级脚本按 id upsert，幂等可重放）。此前该渠道在代码里已存在（`NotifyChannelTypes.PUSH`、模板变体自动生成），字典缺项导致渠道下拉与变体页签渲染不出名称。
- `nebula-notify` / `web`：**站内信实时推送（SSE）**——在线用户的新站内信从「最长 60 秒轮询延迟」变为秒级可见。采用「落库为唯一事实源 + 实时通道只推信号」的双层设计：站内信仍照旧落 `sys_site_message`（离线/历史消息行为完全不变），落库提交后经 `nebula-event` 发一条事件，向在线连接推一个**只含 `messageId` 的信号**；客户端收到信号后回拉既有的未读数与列表接口。**刻意不推标题/正文**：断线丢信号无影响（下次拉取自然补齐），偏好过滤与内容权限语义不必在推流侧重复实现一遍。
  - 后端：新增事件 `SiteMessageCreatedEvent`（`notify-siteMessageCreated`，`nebula-notify-api`）；`NotifyServiceImpl.sendNotifyDelivery()` 的 SITE 分支落库后发布该事件，**发布失败只记 WARN 不回滚业务事务**（与既有 PUSH 渠道「推送异常绝不冒泡」一致）；事务提交后才分发由 `LocalNebulaEventPublisher` 的 `publish-after-commit` 保证。
  - 新端点 `GET /api/notify/site-messages/subscribe`（`text/event-stream`，返回 `SseEmitter`）。**选 SSE 不选 WebSocket**：本项目鉴权是不透明 token + `Authorization: Bearer` 头，SSE 用 `fetch` + `ReadableStream` 能原样携带该头并复用既有刷新逻辑，而浏览器 WebSocket 无法自定义握手头（只能 query 传 token，会漏进网关/访问日志），且要额外引入 `spring-websocket`、网关 ws 路由、Vite `ws: true`、Nginx `Upgrade` 配置；站内信是单向推送，双向能力用不上。`SseEmitter` 返回值走专用 ReturnValueHandler，**不经过 `ApiResultAdvice`**，无需加 `@ApiResultIgnoreAdvice`。
  - 连接管理：`SiteMessageSseConnectionRegistry` 维护 `userId → 连接队列`，经 `onCompletion/onTimeout/onError` 自动摘除（容器 async 完成必然触发 `onCompletion`），单用户连接数超上限逐出最旧（`nebula.notify.realtime.max-connections-per-user`，默认 8）；`SiteMessageHeartbeatKeeper` 每 30 秒写一行 SSE 注释帧保活并探活死连接。发送失败只摘除该连接，不影响同事件的其它接收人。
  - 前端：`services/realtime-client.ts` 增量 SSE 帧解析器 + fetch 流客户端（断线/非 2xx/流结束按指数退避重连，1s 起、上限 60s，重连成功重置退避；401 先走 `refreshAccessToken` 再重试一次；**环境无 `fetch` 时只报一次错并降级为轮询，不进重试循环**）。`request.ts` 抽出 `refreshAccessToken` 供普通请求与长连接共用，避免长连接另起一套并发刷新。
  - 前端接入与降级：`RealtimeProvider` 以登录用户 id 为生命周期建连/断连（挂在 `main.tsx`，随登出、切用户、会话过期统一断开），收到信号写 `useNotifyStore` 的 `signalVersion` 并回拉未读数。铃铛原本 60 秒的 `setInterval` **降频为 5 分钟兜底轮询**，并在 `visibilitychange` 恢复可见时补拉一次（后台标签页漏信号由此补齐）；弹窗公告改为信号驱动（仅在当前无公告展示时补拉，不打断正在阅读的公告）。
  - 依赖：`nebula-notify-api` 增 `nebula-event-api`（事件基类），`nebula-notify-core` 增 `spring-webmvc`（`SseEmitter`），`nebula-notify-service` 增 `nebula-event-local`（此前该服务没有事件基础设施，注入发布器会启动失败）。
  - 已知边界：移动端不接入本通道（RN/Hermes 无可靠 SSE，既定路线仍是厂商推送 + 轮询）；SSE 连接表是进程内的，多实例部署需启用 `nebula-event` 的 REMOTE 模式（outbox + RocketMQ）广播事件，或由网关鉴权/反代配置补齐（当前仓库无 nginx 配置，生产反代需 `proxy_buffering off`）。
- `nebula-auth`：**接口权限（API 资源类型）**——给"没有对应界面控件、只做服务端准入"的权限码一条正规通路。此前这类码只能借 `auth_button` 登记（例如 `AuditButtonCodes.AUDIT_RECORD_VIEW`、`StorageButtonCodes.STORAGE_FILE_QUERY`），语义错了：它们在管理端"按钮管理"页里、被当成前端控件权限、且部分码**压根没有种子行**——后果是静默的：管理端看不到、授不出去，而该端点对非 `ADMIN` / `SUPER_ADMIN` 一律拒绝。
  - 新资源类型：`PermissionConstants.RESOURCE_TYPE_API`，权限编码 `API:<code>:Allow`（如 `API:STORAGE_FILE_QUERY:Allow`），解析链路（`PermissionResolverServiceImpl` / `RoleServiceImpl` / `PermissionResourceResolver`）新增 API 分支。
  - 新注解 `@NebulaApiPermission`（`nebula-auth-api`，与 `@NebulaPermission` 同语义、不同资源类型）。**刻意做成独立注解而不是给 `@NebulaPermission` 加 `type` 属性**：后者要动 111 处既有标注，收益只是少一个注解；独立注解把"这个码要不要有界面归属"变成一眼可见的选择。两者共用 `PermissionAnnotations.declaredCode(method)`，覆盖测试与对账读到的是同一份结果。
  - 新登记表 `auth_api`（`code` 唯一、`module` 取自字典 `param_module`、`sort` / `remark` / `status`）。**没有 `menu_id`**——这正是它与 `auth_button` 的本质差别：接口权限不挂界面。**所属模块复用已有字典 `param_module`，不另建字典**。
  - 管理端：`POST /api/auth/apis`、`PUT|DELETE|GET /api/auth/apis/{id}`、`POST /api/auth/apis/page`、`GET /api/auth/apis/list`（授权树按模块分组取值），写操作记审计并带 `AUTH_API_CREATE` / `AUTH_API_EDIT` / `AUTH_API_DELETE`；新增权限码常量 `*ApiCodes`（`AuditApiCodes` / `ParamApiCodes` / `FrontendApiCodes` / `StorageApiCodes`），并把 4 个纯接口权限码从 `*ButtonCodes` 迁到 `*ApiCodes` 且改标 `@NebulaApiPermission`：`AUDIT_RECORD_VIEW`、`PARAM_GENERAL_CONFIG_QUERY`、`FRONTEND_APP_RELEASE_QUERY`、`STORAGE_FILE_QUERY`（含 storage 的 7 个只读端点：详情 / 分页 / 按来源列举 / 下载 / 下载地址 / 签名下载 / 上传任务详情）。迁移前已确认前端无一处用这些码做控件显隐，因此不影响界面。`notify` 的 `NOTIFY_CATEGORY_QUERY` **保持 BUTTON 不变**（它已有种子行与授权，迁移只有一致性收益却要动真实授权数据）。
  - **登记是数据、不是代码**：`auth_api` 的行由初始化脚本或管理端决定，框架不做注解扫描自动补行——后续业务模块自己给接口上权限码再配权限，才不会被框架的写库时机绑住。
  - 登记对账（只读）：`ApiRegistryReconciliationService` 从 MVC 的 `RequestMappingHandlerMapping` 取真实映射，报两类精确结论——**未登记**（代码声明了码、登记表里没有行，附端点与处理者）与**未使用**（`auth_api` 有行、代码没引用）。管理端「接口管理 → 权限登记对账」页可见。`nebula.auth.permission.strict-registry=true` 时启动期发现未登记即失败（`18006`），默认只打 WARN。**不自动补行**（见 §6.3 新增禁止项）。已知范围限制：remote 模式下只能看到本服务的 controller，对账不完整。
  - 变更编码或删除登记行会踢出持旧权限快照的会话（`kickOutUsersByResource`，`api-code-updated` / `api-removed`），与按钮资源一致。
  - 新增错误码 `16004 API_CODE_EXISTS`、`16005 API_NOT_FOUND`、`18005 API_PERMISSION_DENIED`、`18006 PERMISSION_REGISTRY_INCOMPLETE`，zh_CN / en_US 文案同步。
  - `docs/sql`：`init/{mysql,postgresql}/01-init-structure.sql` 增 `auth_api` 表（`auth_permission.resource_type` 注释同步为 `MENU/BUTTON/API`），`02-init-data.sql` 补「接口管理」菜单（`ApiManagementPage`，运营管理下）、「接口权限」菜单（`ApiPermissionPage`，权限管理下）、3 个按钮与 4 行 `auth_api` 种子，并为 `ADMIN` 角色生成 API 类型权限；新增 `unreleased/{mysql,postgresql}/01-api-permission.sql` 升级脚本，**先按 code 把 `auth_button` 上已授出的旧授权迁到 `auth_permission.resource_type=API` 再删旧行**，顺序不可颠倒，幂等可重放（按 `docs/sql/README.md` 约定，未发版脚本放 `unreleased/`，发版时整体更名为版本号目录）。
- `web`：**接口管理页与接口权限授权页**。`/system/operation/api`（`ApiManagementPage`：增删改查 + 「权限登记对账」标签页，模块字段用 `DictSelect dictCode="param_module"`）+ `/system/permission/api-permission`（`ApiPermissionPage`：授权树按模块分组，三态勾选与按钮权限页一致）。`PermissionResourceType` 增 `'API'`，`permissionService` 增 `listApis()`；抽出共享组件 `PermissionEffectCheckbox` 与 `utils/permission-effect.ts`，按钮权限页改为复用（行为与无障碍标签不变，原测试原样通过）。

- `docs/sql`：**补登记各模块内置按钮权限码**。`auth_button` 的种子行一直是手工维护的，只覆盖 `auth` 模块自身的 29 个按钮加通知模块的 7 个；`param` / `scheduler` / `frontend` 以及通知模块后续新增的按钮码只在代码里加了 `@NebulaPermission`，从未登记——后果与接口权限那段一样是静默的：管理端「按钮权限」页看不到、授不出去，端点对非 `ADMIN` / `SUPER_ADMIN` 一律拒绝，而启动期对账会持续把它们报成「未登记」。`init/{mysql,postgresql}/02-init-data.sql` 与新增的 `unreleased/{mysql,postgresql}/02-button-permission-backfill.sql` 一并补登记 12 个码：`NOTIFY_TEMPLATE_MANAGE` / `NOTIFY_SEND` / `NOTIFY_ANNOUNCEMENT_MANAGE` / `NOTIFY_RECORD_VIEW` / `NOTIFY_CHANNEL_TARGET_QUERY` / `PARAM_CREATE` / `PARAM_UPDATE` / `PARAM_DELETE` / `PARAM_GENERAL_CONFIG_EDIT` / `SCHEDULER_JOB_MANAGE` / `SCHEDULER_JOB_TRIGGER` / `FRONTEND_CACHE_DELETE`，并为 `ADMIN` 补齐授权行（升级脚本按 `code` upsert，幂等可重放）。**只补有真实归属菜单的码**：按钮权限页按菜单树逐个菜单拉取按钮，`menu_id` 指向不存在的菜单会让按钮在授权页不可见，等于没登记。剩下 8 个码（`STORAGE_UPLOAD`、`STORAGE_FILE_DELETE`、`FRONTEND_CONFIG_SAVE`、`FRONTEND_APP_RELEASE_CREATE/EDIT/DELETE`、`NOTIFY_PUSH_DEVICE_QUERY`、`NOTIFY_PUSH_TEST`）在框架内没有管理端页面、或由共享组件跨页调用，没有可挂的菜单，**不在本次范围**——按 `docs/spec/09-security.md` §2.3.3 它们应改判为接口权限（`@NebulaApiPermission` + `auth_api`），沿用上个版本迁移 `STORAGE_FILE_QUERY` 的做法。
- `web`：**通知模块的前端权限码与后端声明对齐**。`<Access permission="...">` 里的码是手写字符串，与 Java 常量没有任何编译期关联，于是通知模块的前端一路漂移在后端从未声明过的码上：模板页与发送面板用 `NOTIFY_SEND_EXECUTE`（后端是 `NOTIFY_SEND`），模板页的增删改用 `NOTIFY_TEMPLATE_CREATE/EDIT/DELETE`（后端已收敛为 `NOTIFY_TEMPLATE_MANAGE`），公告页的新建/编辑用 `NOTIFY_ANNOUNCEMENT_CREATE/EDIT`（后端已收敛为 `NOTIFY_ANNOUNCEMENT_MANAGE`）。这些码在 `auth_button` / `auth_api` 里都不存在，不会被任何角色授出——相关按钮对非 `ADMIN` / `SUPER_ADMIN` 恒不显示，包括本次刚补登记的那些码。现按后端声明改写 7 处字面量并同步 3 个测试的权限夹具；`NOTIFY_TEMPLATE_MANAGE` / `NOTIFY_ANNOUNCEMENT_MANAGE` / `NOTIFY_SEND` 的登记与授权已在上一段补齐，改完即可授权、可见。另同步全量核对了前端所有 `permission="..."` 字面量与后端 `*ButtonCodes` / `*ApiCodes` 的差集，现已为空。

### Fixed

- `nebula-notify` / `web`：**通知模块管理端三处显示与交互缺陷**（均由前端页面暴露，实际根因在渠道可用性与字段回填）。
  - **渠道目标的下拉里出现了邮件 / 站内信**：渠道目标是「非用户型投递端点」，用户型渠道（`SITE` / `EMAIL` / `PUSH`）按收件人投递，本就不该作为投递目标。服务端 `validateChannelTargetChannelType` 现直接拒绝用户型渠道（`NotifyChannelTypes.isUserChannel`，报既有错误码 `22039 CHANNEL_TARGET_CHANNEL_UNSUPPORTED`）；前端 `DictSelect` 新增 `optionFilter` 能力，渠道目标表单只展示三类群机器人渠道，从源头不给选。
  - **编辑模板时出现「变体 6」这种按序号猜出来的页签名**：旧实现用下标推断渠道，渠道集合一变（本次新增 `PUSH`）就错位。现页签标签直接由变体自身的 `channelType` 经 `DictLabel` 渲染，与顺序解耦——「变体 6」实际就是移动推送（`PUSH`）。
  - **通知记录「接收人」列显示 ID 而非姓名**：记录表只存 `receiverUserId`。现分页与详情响应在读取时回填 `receiverUserName`（按 id 查用户，取昵称优先）与 `targetName`（非用户型渠道查渠道目标名称），**查询失败仅留空并记 WARN，绝不影响记录读取**。（未做写时冗余，存量记录因此也能立刻显示姓名。）
- `docs/sql`：**PostgreSQL 全量初始化脚本因菜单 id 冲突而整段失效**。`init/postgresql/02-init-data.sql` 的 `auth_menu` 插入里 `0196dbe0a6f17000a000000000000025` 出现了两次——一次是历史遗留的「站内消息」菜单（`/system/notify/site-message`，`SiteMessagePage` 早已不在前端菜单组件注册表里，`init/mysql` 侧没有这一行），一次是上个版本新增的「接口管理」。PostgreSQL 的 `ON CONFLICT (id)` 遇到同一条语句内的重复键会直接报 `cannot affect row a second time`，整条 `INSERT` 失败：带 `ON_ERROR_STOP` 时后续种子全部不执行，按 `docs/sql/README.md` 的 `psql -f` 用法则静默跳过，**新环境的菜单、按钮、授权种子一个都不落**。现移除这一行陈旧菜单（与 `init/mysql` 的菜单集合对齐），并在 `init/` 的清理段与 `unreleased/postgresql/01-api-permission.sql` 里按 `code` 精确删除存量行及其 `MENU` 授权——否则升级脚本的 `ON CONFLICT (id) DO UPDATE` 会把旧行改写成「接口管理」，而它原有的授权行会顺势变成「接口管理」的授权，让角色凭空多出一个菜单权限。

### Changed

- `nebula-storage`：**临时上传任务过期清理由 Spring `@Scheduled` 迁移为调度模块任务**（`storage.upload.task.cleanup`，`StorageUploadTaskCleanupJobHandler`，默认 cron `0 0 */6 * * ?` 保持不变）。此前该清理任务是进程内 `@Scheduled`，在定时任务管理页看不到、无法手动触发；现经 `@NebulaScheduledJob` 注册到 `nebula-scheduler`，可在页面查看执行记录、启停调频，并支持「立即执行」临时文件清理——手动触发时可传参数 `{"taskId":"..."}` 只清理指定任务。绑定成功后的实时清理仍走 `storage-upload-task-bound` 事件，行为不变。升级注意：依赖 `NebulaStorageAutoConfiguration` 的 `@EnableScheduling` 仍为其他内置 `@Scheduled` 任务保留，无需额外配置；`nebula-scheduler-api` 成为 `nebula-storage-core` 的新增依赖。
- `web`：**NebulaProvider 按 app locale 同步 dayjs 全局语言包**。antd `ConfigProvider` 的 locale 只管组件内置文案，DatePicker/Calendar 日历面板的月份、星期文案来自 dayjs 自身 locale，而项目从未注册 `dayjs/locale/zh-cn`，导致中文界面下日期面板月份/星期恒为英文。现于 `AntdProviderBridge` 中随 locale 切换执行 `dayjs.locale('zh-cn' | 'en')`；`dayjs` 由传递依赖提升为显式依赖。
- `docs/spec/09-security.md`：§2.1 资源类型表增 `API` 与"资源登记表"对照（含 BUTTON / API 选型规则），§2.2 `resolveResourceCode` 示例补 API 分支，§2.3.3 由"两条独立要求"扩为三条（新增"权限码必须有登记行"，并说明注解与登记行不会自动同步）、补"登记对账"小节，§6.3 增 3 条禁止项（只在代码加注解不登记 / 把接口权限码写成 `*ButtonCodes` / 在对账服务里自动补写登记行），§7.2 与 §7.3 速查表补 API 编码与 `@NebulaApiPermission`。
- `docs/spec/04-database.md`：auth 模块表清单增 `auth_api`，索引示例补 `uk_api_code` / `idx_api_module`。
- `.github/workflows/release.yml`：**发布流程固定 Maven 3.9.12，不再用 runner 自带的 Maven**。`ubuntu-latest` 镜像已升到 Maven 3.10.0，其 Resolver 2 会往 central-publishing 的 staging 目录写入 `maven-metadata-local.xml` / `_remote.repositories` / `.locks` 等残留文件（apache/maven#13388），而 `central-publishing-maven-plugin`（含最新 0.11.0）只清理 `maven-metadata-central-staging.xml`——残留文件被打进 bundle 后被 Central Portal 校验拒绝（`Bundle has content that does NOT have a .pom file`，逐模块列出，实际各模块 `.pom` 均已正确 staged）。工作流改为从 Maven Central 下载固定 3.9.12 并置于 PATH 首位，发布前打印 `mvn -v` 便于回溯；**后续若要改动该版本，需确认新版本不再写这些残留文件**。

## [0.2.4] - 2026-10-07

> 说明：`0.2.3` 打标签时漏把 `docs/sql/unreleased/` 更名成 `0.2.3/`，本版把两版的落库变更合并进
> `docs/sql/0.2.4/`；所以下述条目里包含 `0.2.3` 已发布的功能（通知类别与订阅偏好、应用版本发布、
> 移动推送、对象存储与图片处理）。从任何低于 `0.2.4` 的版本升级，执行 `0.2.4/` 下的脚本一遍即可。

### Added

- `nebula-notify`：**通知类别与订阅偏好**（服务端 A/B/C 段）。
  - 类别体系：通知类别落库为 `sys_notify_category`（`code` 唯一且创建后不可改，另有 `name` / `description` / `mandatory` / `defaultEnabled` / `allowedChannels` / `sort` / `builtin` / `enabled`），种子 5 行内置类别 `SECURITY` / `TODO` / `BUSINESS` / `ANNOUNCEMENT` / `DEFAULT`。管理员可在「系统管理 → 通知管理 → 通知类别」自助增删改：内置类别不可删除、编码不可修改，被模板引用的类别禁删（只能先改模板或改为「停用」），停用后不出现在消息设置页也不能被新模板选中、存量模板仍按原类别判定。`sys_notify_template` 与 `sys_notify_record` 新增可空列 `category_code`；`SendNotifyCommand.categoryCode` 已 `@Deprecated` 并被**忽略**（传了打 WARN），类别只认模板上的值。存量模板与调用点无需改动，空值一律归入 `DEFAULT`，行为与改造前一致。
  - 偏好存储与判定：新增 `sys_notify_user_preference`（类别 × 渠道 × 开关）与 `INotifyPreferenceService`（单点 + 批量判定）。判定优先级固定为「`SITE` → 直接放行」「渠道不在类别 `allowedChannels` 内 → 拒绝 `CHANNEL_NOT_ALLOWED`」「`mandatory` 类别 → 放行」「有用户记录 → 用记录值」「无记录 → 用类别 `defaultEnabled`」。类别元数据从库中读取（走缓存），未知 code 记 WARN 后放行；`SITE` 渠道永不参与判定，始终投递并落库。
  - 发送分发接入：被抑制的渠道跳过投递，但**仍落一条 `sys_notify_record`**，带 `category_code`、`send_status=SUPPRESSED` 与 `fail_reason`（取值见 `NotifyPreferenceReasons`），使「通知没到」可区分是偏好挡住还是发送失败。扇出多用户时按渠道做一次批量预取，N 个用户不产生 N 次查询。群机器人等无 `receiverUserId` 的投递不参与判定。
  - 接口：`GET/PUT /api/notify/preferences/current` 与 `POST /api/notify/preferences/current/reset`，返回启用中的类别清单（含服务端算出的 `editable`，客户端据此置灰）与各渠道开关；查询与更新返回同一结构。强制类别与 `SITE` 渠道不被用户提交覆盖（静默忽略），非法类别/渠道/重复项分别报 `22032`–`22034`。
  - 类别管理接口：`POST /api/notify/categories`、`PUT|DELETE|GET /api/notify/categories/{id}`、`POST /api/notify/categories/page`、`GET /api/notify/categories/list`（模板表单下拉用，只回启用中的类别，按 `sort` 排序），写操作记审计；配套权限码 `NOTIFY_CATEGORY_CREATE` / `NOTIFY_CATEGORY_EDIT` / `NOTIFY_CATEGORY_DELETE` / `NOTIFY_CATEGORY_QUERY`。
  - 新增错误码 `22032 PREFERENCE_CATEGORY_UNKNOWN`、`22033 PREFERENCE_CHANNEL_UNSUPPORTED`、`22034 PREFERENCE_ITEM_DUPLICATE`、`22037 CATEGORY_CODE_UNKNOWN`（模板侧校验与日志，不返回给客户端）、`22040 CATEGORY_NOT_FOUND`、`22041 CATEGORY_CODE_EXISTS`、`22042 CATEGORY_BUILTIN_PROTECTED`、`22043 CATEGORY_IN_USE`、`22044 CATEGORY_CHANNEL_UNSUPPORTED`；`NotifyRecordStatus` 新增 `SUPPRESSED`，zh_CN / en_US 文案同步。
  - `docs/sql`：`0.2.4/{mysql,postgresql}/01-notify-category-preference.sql` 升级脚本就地改写为「建 `sys_notify_category` + 写 5 行内置类别种子 + `DROP TABLE IF EXISTS sys_notify_user_setting` + 补「通知类别」菜单/按钮与 ADMIN 授权」，幂等可重放；`init/` 全量脚本同步。类别种子沿用 `019cf114a00070008000000000000046`–`4a` 段，菜单 `NOTIFY_CATEGORY`、按钮 `...0104`–`0107`。
- `nebula-auth`：**客户端接口面准入（client scope）**——按请求来源判定客户端作用域，为受限客户端提供「默认拒绝白名单之外」的接口面。
  - `IClientScopeResolver` SPI（`nebula-auth-api`）+ `DefaultClientScopeResolver`（恒返回 `INTERNAL`）+ `ClientScopeInterceptor`（`/api/**`）。判定链按 `@Order` 取首个非 null 结果，未知作用域按 `default-scope` 处理并记 WARN；Resolver 抛异常按**拒绝**（fail-closed）并记 ERROR。
  - 配置 `nebula.auth.client-scope.*`（`enabled` / `dry-run` / `default-scope` / `scopes.<SCOPE>.allow`），`allow` 为路径白名单，匹配规则与 MVC 一致（复用 `PathPattern`）：精确匹配、`/**` 递归、`/*` 单层，未命中即拒绝。通配符写错、`default-scope` 指向未声明作用域等在**启动期**失败。
  - **对现有部署默认不改变行为**：`default-scope` 默认 `INTERNAL`（不限制），只有业务侧显式提供 Resolver 把某类账号判为受限作用域后才开始拦截。灰度用 `dry-run=true`（命中拒绝规则只记 WARN 仍放行）。
  - 新增错误码 `18003 CLIENT_SCOPE_DENIED`、`18004 CLIENT_SCOPE_CONFIG_INVALID`，zh_CN / en_US 文案同步。
- `nebula-auth`：新增 `InterceptorOrders` 常量并给作用域、按钮权限两个拦截器显式设定 order（作用域 0、按钮权限 100），把「先判作用域、再判权限」变成确定契约——顺序错会让被拦请求报出错误的错误码（`18002` 而非 `18003`）。
- `nebula-storage` / `nebula-param` / `nebula-scheduler` / `nebula-audit` / `nebula-notify`：**补齐写/管理接口的按钮权限注解**。此前这些模块的控制器 `@NebulaPermission` 数量为 0，而按钮权限是唯一的运营级校验来源（无注解的方法不做任何校验），叠加安全链只要求「已登录」，等于任何已登录账号都能改系统参数、列出并删除全系统文件、启停定时任务、读全量审计日志。现按模块补充权限码常量（`StorageButtonCodes` / `ParamButtonCodes` / `SchedulerButtonCodes` / `AuditButtonCodes` / `NotifyButtonCodes`）并逐接口标注；面向当前用户的接口（`/announcements/current/**`、`/site-messages/**`、`/frontend/preferences/**`、`/profile*`）**刻意不加**，它们靠登录态与 `userId` 过滤，加了反而会让普通用户看不到自己的消息。各模块新增 `*ButtonPermissionCoverageTest` 防回归。
- `nebula-frontend`：**应用版本与升级检查**（移动端能力 #4）。新增 `frontend_app_release` 发布记录表（平台/渠道 × 整数构建号，`release_status` 取 `DRAFT`/`PUBLISHED`/`WITHDRAWN`）与 `IAppReleaseService`：客户端检查接口 `POST /api/frontend/app-release/check`（**匿名可调**，升级提示必须早于登录才能生效）按平台+渠道取"最新已发布"记录，返回 `latestVersionCode` / `latestVersionName` / `minSupportedVersionCode` / `upgradeAvailable` / `forceUpgrade` / `downloadUrl` / `releaseNotes`。判定用**整数** `versionCode` 比较（`"1.10.0"` 与 `"1.9.0"` 的字符串比较结果是错的）；`upgradeAvailable = latest > 当前`，`forceUpgrade = 当前 < minSupported`。**无发布记录不报错**，按"无更新"返回，避免全新平台客户端启动受阻。管理端 `POST /app-releases/page`、`GET|POST|PUT|DELETE /app-releases[/{id}]` 提供增删改查，撤回即把状态置为 `WITHDRAWN`（保留记录，不物理删除，物理删除只用于误录入）；新增 `FrontendButtonCodes` 权限码并在 `FrontendController` 的 `saveFrontendConfig` / `deleteCache` 上补齐（关闭接口面准入那批记录的已知缺口）。
  - `init` 契约扩展：`GET /api/frontend/init` 新增可选查询参数 `platform` / `channel`，传了才在 `frontendConfig` 里带上 `minSupportedVersionCode` / `latestVersionCode`，让客户端冷启动一次请求即可在渲染任何业务界面之前完成强制升级判定。不传则两字段为 null，Web 控制台行为不变。
  - 渠道缺省回退映射写死在 `AppPlatforms`：`IOS→APP_STORE`、`ANDROID→INTERNAL`、`OHOS→APP_GALLERY`、`H5→WEB`，避免客户端不传渠道时静默查不到记录。
  - 新增错误码 `41010`–`41016`（不存在 / 平台不支持 / 版本号非法 / 版本号重复 / 强制升级缺下载地址 / 最低支持版本高于最新 / 发布状态非法），zh_CN / en_US 同步。
  - `docs/sql`：新增 `0.2.4/{mysql,postgresql}/02-app-release.sql` 升级脚本，`init/` 全量脚本同步。
- `nebula-notify`：**移动推送与设备注册**（移动端能力 #2；服务端 A 段 + iOS APNs 发送器）。此前 PUSH 只落了契约骨架（类型与接口，无运行时行为），本次补齐实现。
  - 设备表 `sys_notify_push_device`：一台设备一行，`device_id` 全局唯一（一台设备同时只归属一个用户）。设备状态 `ACTIVE` / `INVALID`（厂商反馈 token 失效） / `UNREGISTERED`（用户登出注销）。**归属只来自登录态**——注册/注销/心跳请求体里没有 `userId` 字段，任何登录用户都无法触碰他人设备。换人登录同一台设备时**重归属**而不是新增行，否则已登出用户会继续收到该设备的推送（串号泄露）。
  - 设备生命周期接口：`POST /api/notify/push-devices`（Upsert，token 轮换、权限状态、客户端版本一并刷新）、`DELETE /api/notify/push-devices/{deviceId}`、`POST /api/notify/push-devices/heartbeat`、`GET /api/notify/push-devices/current`。这四个面向当前用户，**刻意不加权限码**（加了会让普通用户看不到自己的设备）；管理端的 `POST /api/notify/push-devices/page` 与 `POST /api/notify/push/test` 带权限码，测试推送另记审计。注销时 `push_token` **真清空**（走 `LambdaUpdateWrapper` 整列更新：实体式 `updateById` 会跳过 null 字段，个人数据清不掉）。
  - 发送分发：`PUSH` 作为**用户维度渠道**接入 `INotifyService.sendNotify`，因此偏好判定自动生效（`PUSH` 已列入 SECURITY/TODO/BUSINESS/DEFAULT 的 `allowedChannels`；`ANNOUNCEMENT` 仅 `SITE`，公告不经推送投递）。模板的 PUSH 变体内容为推送 JSON（`{title, body, deeplink, collapseKey, extra}`）；变体不是合法 JSON 或缺 `body` 时**失败并记 `PUSH_TEMPLATE_INVALID`**，不把整段 JSON 推给用户。发送记录里存渲染后的可读标题与正文，不存 JSON。
  - 扇出 `PushDispatcher`：取该用户的活跃设备 → 逐台投递 → 汇总 → 落明细。**单台失败不中断其余设备**，且推送异常绝不冒泡到业务调用方（业务侧常是"派单 + 通知"同一事务，推送失败回滚派单是本末倒置）。按 `userId` 过滤、指定 `deviceId` 时校验归属（不符按"不存在"处理）；超过 `nebula.notify.push.max-devices-per-user` 按最后活跃时间截断并打 WARN。用户在系统设置里关掉通知权限的设备只跳过推送（`NOTIFICATION_DISABLED`），站内信照常。
  - 逐设备投递明细 `sys_notify_push_record_detail`（设备、厂商、成败、厂商消息号、失败原因）。**单表不存 push_token**。被抑制也照常落 `sys_notify_record` 并注明原因，使"通知没到"可区分是没设备、权限被关、通道没配还是厂商拒绝。
  - iOS 发送器：`ApnsJwtSigner`（ES256 provider token：header `{alg,kid}` + payload `{iss,iat}`，DER 签名转 JOSE 定长 `r‖s`，base64url 去填充，token 复用 50 分钟）+ `ApnsPushChannelSender`（HTTP/2 单请求，`apns-topic` / `apns-push-type: alert` / `apns-priority: 10` / `apns-collapse-id`，正文 1500 字符截断）+ `PushHttpTransport` 出口（JDK `HttpClient`，5s 连接 / 10s 请求超时）。**凭据齐备才注册 Bean**，缺任一即不注册，命中时记 `PROVIDER_NOT_CONFIGURED`，而不是等线上第一条派单才发现漏配。
  - **token 回收只针对厂商明确反馈无效的情况**（`BadDeviceToken` / `Unregistered`）。刻意不含 `ExpiredProviderToken`（那是自己的 JWT 过期，属服务端问题）与 `DeviceTokenNotForTopic`（topic 配错，是全量配置问题）——把配置事故当作 token 失效处理，一次就会把整张设备表刷成 `INVALID`。
  - 新增错误码 `22038 PUSH_TEMPLATE_INVALID`、`22039 CHANNEL_TARGET_CHANNEL_UNSUPPORTED`（PUSH 不能配成 `sys_notify_channel_target`，否则是一条永远不生效的死配置），zh_CN / en_US 文案同步；新增权限码 `NOTIFY_PUSH_DEVICE_QUERY` / `NOTIFY_PUSH_TEST`。
  - `GET /api/frontend/init` 新增 `push` 节点（`enabled` + `vendors`）：客户端不必硬编码该初始化哪个推送 SDK。节点里列出的厂商都是**服务端确实能投递的**（有已注册发送器），列表为空即"不要初始化任何推送 SDK"；`enabled` 由列表是否为空推导，不另设开关，避免两侧配置不一致。结果用列表而非单值是因为 Android 同一份安装包在不同品牌手机上要用不同厂商通道，只能由客户端按设备品牌再选一次。
  - `docs/sql`：新增 `0.2.4/{mysql,postgresql}/03-notify-push-device.sql` 升级脚本（两张新表，含 `device_id` 唯一索引与 `(user_id, device_status)` 联合索引），`init/` 全量脚本同步。
- `nebula-storage`：**存储增强：对象存储与图片处理**（移动端能力 #5）。此前对象存储只有 MinIO 实现，且完全没有图片处理能力。
  - 新增 **S3 兼容** `StorageBinaryStore`（`nebula.storage.content.type=s3`），一份实现覆盖阿里云 OSS / 腾讯云 COS / 七牛 / MinIO 等；endpoint、region、bucket、AK/SK **只走配置（环境变量）**，不入库入仓，`S3ObjectAddress` 仅做寻址诊断且不含凭证；`createBucketIfMissing` 默认 `false`，未显式开启时行为不变。
  - 图片派生版本 `storage_file_variant`（`thumb` 等）：上传后按配置生成（`image.enabled` **默认 `false`**，关闭时行为与改造前完全一致），内容按 `(fileHash, variant)` 寻址去重，多个业务引用同一张图只存一份缩略图。派生是"可选存在"——未开启或处理失败时没有派生行，读取端回退原图。
  - 读取：`GET /api/storage/download` 增加可选 `variant` 参数（缺省为原图，既有调用不变），文件详情响应增加 `variants`（可用派生版本与尺寸）。
  - **防解压炸弹**：解码前先读图片头部尺寸，超过像素或字节上限直接拒绝（`IMAGE_DIMENSION_EXCEEDED`），格式白名单 jpeg/png/bmp/gif，非图片或畸形输入返回"无派生"而不是硬试。
  - 存储后端迁移入口（`StorageMigrationService`，`db` → `filesystem` / `s3`）：逐项 SHA-256 校验 + 守卫拒绝写入（`MIGRATION_IN_PROGRESS`），避免迁移与写入互相覆盖。**注意：该工具尚未交付触发入口（管理接口/命令行均未提供）**，属规划中能力；守卫为进程内状态，前提是迁移期间应用单实例运行（或停机窗口内执行）。
  - `POST /api/storage/files/list-by-source` 由内部能力开放为正式接口（按业务实体查附件，供移动端列表页取图）；文件删除补齐 `STORAGE_FILE_DELETE` 权限码。
  - `docs/sql`：新增 `0.2.4/{mysql,postgresql}/04-storage-file-variant.sql` 升级脚本（纯新增表，幂等），`init/` 全量脚本同步。
- `nebula-auth`：**恢复「自动建号默认角色 / 默认组织」并新增用户创建事件**。此前 bdd85606 移除了 OAuth2 默认角色/组织参数、把「建号不绑角色」交给业务侧，但业务侧拿到建号时机太晚——登录在创建用户后紧接着签发会话，而领域事件在事务提交后才派发，届时不绑角色则本次会话拿不到角色，绑定（若触发权限刷新）反而会让刚发的 token 失效。因此恢复同步绑定 + 补建号事件供事后反应。
  - 系统参数（参数中心，非静态 `application.yml`）：`login.oauth2.default-role-id` / `login.oauth2.default-org-id`（常量 `AuthLoginParamKeys.DEFAULT_ROLE_ID` / `DEFAULT_ORG_ID`，读取入口 `AuthLoginConfigSupport.getDefaultRoleId()` / `getDefaultOrgId()`）。键名沿用该参数被移除前的历史前缀，但**作用域是所有自助注册自动建号**：OAuth2 首登、用户名注册、手机号与邮箱验证码首次登录；后台「用户管理」建号不受影响（那里由管理员显式选择角色）。**空值即不绑定**；配置的角色 / 组织不存在时**快速失败**（`ROLE_NOT_FOUND` / `ORG_NOT_FOUND`）并回滚建号，不静默建出一个无角色账号。组织以「主组织」写入。
  - 绑定逻辑收敛到 `UserDefaultRoleOrgBinder`，由四条自助注册建号路径在建号事务内调用（`DefaultUserAutoProvisionService.createOAuth2User`、`LoginServiceImpl.register` / `createPhoneUser` / `createEmailUser`），不是事件监听器——原因见上。业务若覆盖 `UserAutoProvisionService` SPI，即自行接管 OAuth2 路径的默认角色 / 组织。
  - 新增领域事件 `UserCreatedEvent`（`nebula-auth-api`，eventType `auth-userCreated`），payload 含 `userId` / `username` / `nickname` / `email` / `phone` / `source`（`REGISTER` / `OAUTH2` / `ADMIN`）。在**全部五个建号点**发布：用户名注册、手机号首次登录建号、邮箱首次登录建号、OAuth2 自动开通（仅在账号行落库成功、即确为新建用户时发；并发冲突回退为「已绑定登录」不发）、后台建号。事件在提交后派发，供业务做事后反应（建客户档案、绑业务角色等）。
  - `docs/sql`：`init/{mysql,postgresql}/02-init-data.sql` 补两行 `sys_param`（`param_value` 为空）；新增 `0.2.4/{mysql,postgresql}/05-default-role-org-param.sql`，幂等且**不覆盖已有值**（`INSERT IGNORE` / `ON CONFLICT DO NOTHING`），避免重放把运维配好的默认角色重置回空。

- `nebula-storage`：**一厂商一模块的对象存储后端**，取代此前的通用 S3 兼容实现。
  - 新增契约模块 `nebula-storage-provider-spi`：`StorageBinaryStore` / `StorageContentProvider` / `StorageContentProviders`（按 `type` 选择）以及对象存储公共骨架 `AbstractObjectStorageBinaryStore`（bucket 惰性创建、直链开关、有效期截断、RFC 5987 下载名编码）。
  - 新增三个厂商模块，各用各家**原生 SDK**：`nebula-storage-provider-minio`（`io.minio:minio`，从 core 迁出）、`nebula-storage-provider-aliyun-oss`（`com.aliyun.oss:aliyun-sdk-oss`）、`nebula-storage-provider-tencent-cos`（`com.qcloud:cos_api`）。
  - `nebula.storage.content.type` 由枚举改为自由字符串，取值即 provider 的 `type()`：`filesystem` / `db` / `minio` / `aliyun-oss` / `tencent-cos`。新增厂商只需加模块，核心层不改一行。
  - 只有被 `type` 选中的后端建立外部连接，配置校验也只在选中时执行——未选中模块的配置即使为空也不影响启动。
  - `type` 填了未安装的后端在**启动期**直接失败，错误信息列出「当前已安装的类型」与对应模块名，而不是运行期报 "no qualifying bean"。
  - 每个厂商模块自带 `nebula.storage.content.<vendor>.*` 配置与自动配置，靠 `META-INF/spring/...AutoConfiguration.imports` 生效；`nebula-app-starter` 与 `nebula-storage-service` 默认引入全部三个厂商模块。
- `nebula-storage`：**上传时落上内容类型**。对象键带扩展名（`<hash>.<ext>`），上传即按扩展名推导 Content-Type 写入对象，不再依赖下载时用响应头覆盖纠正——阿里云 OSS 拒绝该覆盖（实测 400 `InvalidRequest`），这是此前 OSS 直链报错的根因之一。
- `nebula-storage`：**强制下载文件名按 RFC 5987 编码**（`filename*=UTF-8''...`，并附 ASCII 回退名），中文文件名不再乱码。
- `nebula-storage`：新增端到端验收测试 `StorageAliyunOssIT`（真实 OSS，环境变量门控、不进入 `mvn test`），覆盖上传 → 绑定 → 预览直链 → 带中文名的下载直链 → 服务端代理读取，结束时清理测试对象。

### Changed

- `nebula-auth`：作用域准入的失败取态与通知偏好判定相反（此处 fail-closed，偏好判定 fail-open），两者不可互相套用；见 `docs/spec/09-security.md` §2.3.3。
- `nebula-notify`：**删除偏好总开关** `nebula.notify.preference.enabled`（连同 `nebula.notify.preference.*` 整段配置与免打扰时区默认值）：偏好判定不再可关闭，永远生效。影响面见「升级注意」。
- `nebula-notify`：偏好表不可用时**放行**（fail-open，与客户端接口面准入的 fail-closed 方向相反，两者不可互相套用）；放行即照常投递并落 `SUCCESS`/`FAILED`，不写 `SUPPRESSED`，仅打 ERROR 日志。类别表不可用时同样放行，并记 WARN。
- `nebula-notify`：推送总开关 `nebula.notify.push.enabled` **默认 `false`**，同时充当回退杠杆——线上出问题时关掉开关即停止一切推送投递与设备注册，站内信与邮件完全不受影响。厂商凭据只从环境变量读取（`NEBULA_NOTIFY_PUSH_APNS_*`），一处也不落库落仓。
- `nebula-frontend`：`GET /api/frontend/init` 新增 `push` 节点，只在请求带 `platform` 且推送模块在进程内、且该端确有可用厂商通道时才出现；不满足时该节点整体缺席（客户端回退到轮询 + 站内信），与版本策略字段的处理一致。
- `nebula-web`：新增「系统管理 → 通知管理 → 通知类别」管理页（菜单 `NOTIFY_CATEGORY`、组件 `CategoryManagementPage`）；通知模板页的类别下拉与列表展示改为读取 `GET /api/notify/categories/list`，不再硬编码五个类别，未出现在列表中的 code 原样显示（例如已停用的类别）。
- `nebula-web` / `mobile` / `packages/client-sdk`：消息设置（个人信息页）下线免打扰时段 UI、校验与 `quietHours` 契约，更新偏好只提交渠道开关。

- `nebula.storage.content.type` 改为字符串（Spring 宽松绑定）；`nebula.storage.content` 下不再有内置的 `s3` / `minio` 段，改为由各 provider 模块提供自己的 `<vendor>` 段。
- `nebula-app-runner` 的 `application.yml` 补上对象存储各后端的环境变量占位符。此前规范里写了 `NEBULA_STORAGE_S3_*` 却没有任何 `${...}` 引用，配了也不生效。
- 文档与清单同步：`docs/spec/10-config.md` §5.4、`nebula-storage/README.md`、`nebula-app/README.md`、根 `README.md`、模块指南 `storage.md`、`.env.example`、`docker-compose.yml`；`nebula-dependency` BOM 中四个已不存在的 `nebula-storage-service-*` 条目替换为新增的 provider 制品。

### Removed

- `nebula-notify`：**整体删除免打扰（quiet hours）**——`dndExempt` 类别属性、`sys_notify_user_setting` 表、`QuietHoursCommand` / `QuietHoursDto` / `QuietHoursReq` / `QuietHoursResp`、`NotifyPreferenceReasons.QUIET_HOURS`、偏好响应与请求里的 `quietHours` 字段，以及 `NotifyUserNotifySettingEntity` / `Dao` / `Mapper` 一并移除；`0.2.4/01` 脚本带 `DROP TABLE IF EXISTS sys_notify_user_setting`。
- `nebula-notify`：**删除偏好总开关** `nebula.notify.preference.enabled` 与 `NotifyProperties.Preference` 嵌套配置（含 `default-quiet-timezone`）。
- `nebula-notify`：删除错误码 `22035 PREFERENCE_QUIET_HOUR_INVALID`、`22036 PREFERENCE_TIMEZONE_INVALID`（zh_CN / en_US 文案同步移除）。
- `packages/client-sdk`：删除 `QuietHoursResp` 及 `NotifyPreferenceResp.quietHours` / `UpdateNotifyPreferenceReq.quietHours`。

- `nebula-storage`：删除通用 **S3 兼容**后端（`type=s3`）及其全部实现：`StorageContentType`、`StorageStoreFactory`、`S3StorageBinaryStore`、`S3ObjectClient`、`AwsS3ObjectClient`、`S3ObjectAddress`。core 不再依赖 `software.amazon.awssdk:s3` 与 `io.minio:minio`。
- 配套删除 `nebula.storage.content.s3.*` 全部配置项（含 `region` 与 `path-style-access`）；`StorageS3IT` 由 OSS 版验收测试取代。

### Fixed

- `nebula-auth`：补齐缺失的 `auth.18002` 国际化文案。`BUTTON_PERMISSION_DENIED` 此前没有对应的 properties 条目，en_US 环境下会回落到中文默认文案。
- `nebula-auth-oauth2-provider-wechat`：**修复微信接口响应被误判为格式无效，导致小程序登录恒定失败**。微信的 `sns/jscode2session`、`cgi-bin/token`、`sns/oauth2/access_token` 等接口响应体是 JSON，但 `Content-Type` 一律返回 `text/plain`（带 `Accept: application/json` 也不变），而 Spring 默认的 Jackson 转换器只声明支持 `application/json`，`retrieve().body(XxxResponse.class)` 直接抛 `UnknownContentTypeException`。异常被 `HttpMessageConversionException` 分支捕获后一律归为 `INVALID_RESPONSE`（`19212`），真实原因（凭证无效、AppID 无效等）被完全掩盖——小程序 `wx.login` 换 session 的成功路径根本走不到，对外只看到笼统的「OAuth2提供商调用失败」。新增包内工具 `WechatRestClients`：复用容器 `ObjectMapper` 注册一个额外支持 `text/plain` 的 Jackson 转换器并置于转换器链首位，`WechatOAuth2ProviderClient` 与 `WechatAccessTokenProvider` 统一经它构建 `RestClient`（后者构造函数因此新增 `ObjectMapper` 参数，自动装配同步）。补 4 个 `text/plain` 响应回归测试（会话解析 / errcode 映射 / access_token 获取 / errcode 映射）。
- `nebula-notify`：集成测试的 H2 库改为按 Spring 上下文分配独立库名。此前共用固定库名（`DB_CLOSE_DELAY=-1`），出现第二个上下文时会重跑建表脚本，`CREATE INDEX` 等非幂等 DDL 二次执行失败，导致整个上下文加载失败。

- 阿里云 OSS 直链下载 403：通用 S3 实现要求用户自己设对寻址风格，配成 path-style 时 OSS 直接拒绝（`SecondLevelDomainForbidden`）。原生 SDK 自动使用虚拟主机风格寻址，该开关连同这个坑一起消失。
- 阿里云 OSS 直链下载 400：预签名请求上携带 `response-content-type` 会被 OSS 拒绝（`InvalidRequest`），`aliyun-oss` 模块不再发送该参数。
- 图片以 `application/octet-stream` 落地导致前端不渲染：改为上传时按对象键扩展名写入 Content-Type。


### 升级注意

- **对象存储后端换了实现形态，`type=s3` 已移除**（S3 兼容后端随 `0.2.3` 发布过，`0.2.4` 起不再提供）：升级后请把 `nebula.storage.content.type` 从 `s3` 改为具体厂商（`aliyun-oss` / `tencent-cos` / `minio`），配置段相应改为 `nebula.storage.content.<厂商>.*`。以阿里云 OSS 为例：

  ```yaml
  # 旧
  nebula:
    storage:
      content:
        type: s3
        s3:
          endpoint: https://oss-cn-hangzhou.aliyuncs.com
          access-key: xxx
          secret-key: xxx
          bucket: omni-mart
          region: oss-cn-hangzhou
          path-style-access: false

  # 新
  nebula:
    storage:
      content:
        type: aliyun-oss
        aliyun-oss:
          endpoint: https://oss-cn-hangzhou.aliyuncs.com
          access-key: ${NEBULA_STORAGE_ALIYUN_OSS_ACCESS_KEY}
          secret-key: ${NEBULA_STORAGE_ALIYUN_OSS_SECRET_KEY}
          bucket: omni-mart
  ```

  `region` 与 `path-style-access` 不再需要：前者由 SDK 从 endpoint 推导，后者是寻址开关，而 OSS 只支持虚拟主机风格；厂商 AK/SK 只走环境变量。漏改会在**启动期**直接失败并列出当前已安装的类型，不会静默降级。`filesystem` / `db` 的取值不变；仍用 `minio` 的请确保依赖中有 `nebula-storage-provider-minio`（`nebula-app-starter` 已默认引入）。

- 按钮权限码需要在 `auth_button` 表中有对应行（并通过 `auth_permission` 授予角色）才能被非管理员用户获得；开启 `nebula.auth.permission.enforce-enabled=true` 之前，请先在管理端「按钮管理」建好本批新增的权限码，否则相关接口对 ADMIN / SUPER_ADMIN 之外的角色一律拒绝。本批不包含 `auth_button` 种子数据。
- 应用发布管理接口使用新增权限码 `FRONTEND_APP_RELEASE_QUERY` / `FRONTEND_APP_RELEASE_CREATE` / `FRONTEND_APP_RELEASE_EDIT` / `FRONTEND_APP_RELEASE_DELETE` 与 `FRONTEND_CONFIG_SAVE` / `FRONTEND_CACHE_DELETE`，同样需要先在管理端「按钮管理」建行并授权；前端管理页菜单本批未提供。`POST /api/frontend/app-release/check` 与 `GET /api/frontend/init` 是匿名接口，已登记在 `AuthProperties` 固定放行名单内，无需额外配置。
- **推送默认关闭**（`nebula.notify.push.enabled=false`），关闭期间设备**注册会被直接拒绝**（`PUSH_DISABLED`）——不留无用 token。要启用需同时具备：开关打开 + `NEBULA_NOTIFY_PUSH_APNS_KEY_ID` / `TEAM_ID` / `PRIVATE_KEY` / `TOPIC` 四个环境变量齐备（APNs 私钥只走环境变量，**禁止入库入仓**，与微信 AppSecret 同一处理）。四者缺任一则不注册发送器，命中时记 `PROVIDER_NOT_CONFIGURED` 并落明细。
- 本批**只实现 iOS（APNs）**。Android 与鸿蒙客户端注册的设备会因"无对应发送器"投递失败（不静默）；国内 Android 厂商通道在企业内部分发前提下因资质门槛不可实施，独立渠道接入需逐厂商评估。`GET /api/frontend/init` 的 `push.vendors` 会如实反映这一点（没有可用通道时为空数组）。
- 推送设备管理接口使用新增权限码 `NOTIFY_PUSH_DEVICE_QUERY` / `NOTIFY_PUSH_TEST`，需先在管理端「按钮管理」建行并授权；设备注册/注销/心跳/我的设备面向当前用户，**不加权限码**，无需配置。
- **通知偏好判定从此永远生效**（原 `nebula.notify.preference.enabled` 默认 `false`，本次已删除该开关）。已核实的影响面：群机器人通道不参与判定（无 `receiverUserId`）；`category_code` 为空的存量模板归 `DEFAULT`（`allowedChannels` 含 SITE+EMAIL+PUSH，全部放行）；无偏好记录的用户按类别 `defaultEnabled`，5 类内置类别默认全为 `true`。**唯一会变的场景**是被显式归为 `TODO` / `BUSINESS` / `ANNOUNCEMENT` 的模板走 `EMAIL` 或 `PUSH`——这三类的 `allowedChannels` 不含 EMAIL（`ANNOUNCEMENT` 还不含 PUSH），此前投递、升级后按 `CHANNEL_NOT_ALLOWED` 抑制。类别功能本身尚未发版，正式环境不会有这类模板；但开发/预发库里手工归过类的模板会突然被挡，升级前请先核对。用户在开关关闭期间保存过的偏好开关，升级后立即生效。
- 通知类别管理页与类别管理接口使用新增权限码 `NOTIFY_CATEGORY_CREATE` / `NOTIFY_CATEGORY_EDIT` / `NOTIFY_CATEGORY_DELETE` / `NOTIFY_CATEGORY_QUERY`；`0.2.4/01` 脚本已包含「通知类别」菜单、4 条按钮与 ADMIN 授权行，重复执行幂等。若既有环境跳过该脚本，需先在管理端「按钮管理」建行并授权，否则页面与接口 403。
- **默认角色 / 默认组织默认仍为「不绑定」**：两行 `sys_param` 的 `param_value` 为空，行为与升级前一致（自动建号用户无角色）。要启用，请在管理端「系统参数」把 `login.oauth2.default-role-id` / `login.oauth2.default-org-id` 配成已存在的角色 / 组织 ID。**注意它作用于所有自助注册建号**（含用户名注册与手机号 / 邮箱首次登录），本版没有「只给 OAuth2 建号绑角色」的单独开关——要收窄建号入口，请关掉 `login.username.allow-register` / `login.phone.allow-register` / `login.email.allow-register`。配错（ID 不存在）会让**建号直接失败**（`ROLE_NOT_FOUND` / `ORG_NOT_FOUND`），这是刻意的快速失败，别在没核对 ID 的情况下配。`0.2.4/05` 脚本幂等且不覆盖已有值。
- `UserCreatedEvent` 是新增事件，注入 `@NebulaEventListener(eventType = "auth-userCreated")` 即可监听；事件在**事务提交后**派发，监听器里读到的用户行已可见，但**不要**指望它来给本次登录会话补角色（会话在提交前已签发）——需要「开通即有角色」请直接配 `login.oauth2.default-role-id`。
- 存储增强的图片处理默认关闭（`nebula.storage.image.enabled=false`），不开图片处理时行为与升级前完全一致。
- 对象存储各后端的 `create-bucket-if-missing` 默认 `true`（沿用原 minio 的默认值，只在被选中的后端上生效）；多数云厂商的 AK 无建桶权限，生产建议显式设为 `false`。
- `db` 迁移到对象存储 / `filesystem` 的迁移服务已实现，但**触发入口尚未交付**（管理接口与命令行均未提供）；启用前请自行调用 `StorageMigrationService` 并**安排停机窗口**（迁移期间写入会被拒绝，且守卫为进程内状态，需单实例运行）。

## [0.2.2] - 2026-10-01

### Added

- `nebula-auth`：新增 `nebula-auth-oauth2-provider-wechat` 插件，配置按渠道分两级（`mini` / `web`）。小程序渠道支持 `POST /api/auth/wechat/mini-login`（入参 `code`、可选 `phoneCode`/`nickname`/`avatarUrl`，同一次请求直接返回 token，无浏览器重定向）；网站应用渠道（开放平台网站应用，浏览器扫码）支持 `connect/qrconnect` 重定向式登录（`prepare`/`callback`/`status` 三段式，与 GitHub 同一套 state 机制）。`providerUserId` 优先取 `unionid`、缺失退回 `openid`——同一开放平台账号下两渠道 unionid 一致，网站应用扫码绑定后小程序可直接登录同一账号；`session_key` 不落库、不进日志。
- `nebula-auth`：`OAuth2ProviderClient` SPI 新增 `buildAuthorizeUrl(state)` 默认方法；绑定流程对非 GitHub 的重定向式 provider（微信扫码）统一走该方法生成授权地址，`supportsBinding()` 按渠道回答（扫码可绑、小程序不可绑），个人信息页绑定列表据此展示微信扫码绑定入口。
- `nebula-auth`：`OAuth2ProviderClient` 新增 `supportsBinding()` 默认方法，微信小程序返回 `false`，绑定列表与绑定/解绑接口据此隐藏或拒绝该类 provider。
- `nebula-auth`：OAuth2 首次建号时按 `provider_attributes` 约定键写入昵称、头像、邮箱、手机号（GitHub 首次建号也会带上真实的 `name`/`avatarUrl`/`email`）；身份带手机号且该手机号已属既有账号时合并到该账号而非新建用户。
- `nebula-auth` / `nebula-param`：新增微信登录开关——系统参数 `login.oauth2.provider.wechat.enabled`（默认 `false`）与高级配置页「通用配置 → 微信登录」开关。该开关为提供商级，同时覆盖网站应用（扫码）与小程序两个渠道；`/auth/init` 额外返回 `wechatWebEnabled` / `wechatMiniEnabled` 两个渠道可用性字段，前端登录页据此只在网站应用渠道凭据齐备时展示微信扫码入口。
- `docs/sql`：新增 `0.2.2/{mysql,postgresql}/01-wechat-login-param.sql` 升级脚本（发布前位于 `unreleased/`），`init/` 全量脚本同步。

### Changed

- `nebula-frontend`：init 聚合契约不再各自复制一份同构对象。`FrontendInitDto.loginConfig` 直接复用 `nebula-auth-api` 的 `AuthInitDto`，`FrontendStorageInitDto.upload` 直接复用 `nebula-storage-api` 的 `StorageUploadPolicy`，删除 `FrontendLoginConfigDto` 与 `FrontendUploadConfigDto` 两个复制品，`FrontendServiceImpl.getInit()` 改为原样转发。`/api/frontend/init` 的既有字段不变，并借此补上了此前被静默丢弃的 `wechatEnabled` / `wechatWebEnabled` / `wechatMiniEnabled`（见 Added）。
- `docs/spec`：`*-api` 允许依赖其他模块 `*-api`（原为禁止项），用于聚合型契约复用生产方定义的对象，约束为不得成环、只传契约不传实现；`docs/spec/02-layering.md` 同时要求跨模块复用的 DTO 转 Resp 的 Mapper 必须显式声明 `unmappedSourcePolicy` / `unmappedTargetPolicy` 为 `ERROR`。
- `nebula-auth` / `nebula-frontend`：`LoginLocalConverter` 拆出 `AuthInitConverter` 承载 `AuthInitDto → AuthInitResp`，`FrontendLocalConverter` 承载 init 响应映射，两者均开启 MapStruct 双向严格策略。此前 MapStruct 的 `unmappedSourcePolicy` 默认 `IGNORE`，源侧新增字段而目标侧漏加时既不报错也不告警，值会被静默丢弃——微信渠道开关下发不到前端即由此产生。
- `docs/sql`：版本升级目录改为**目标版本**语义——目录名即「升级到该版本」，尚未发版的脚本统一放 `unreleased/`，发版时整体更名为新版本号。原 `0.1.0/`、`0.2.0/` 两个目录实际都随 `0.2.1` 发布（`v0.2.0` 及更早的 tag 里没有任何升级目录），现合并为 `0.2.1/`（`01-add-login-record-client-type`、`02-upload-policy-params`）。此前 `0.2.0` 环境升级到 `0.2.1` 只会执行 `0.2.0/`，会漏掉 `auth_login_record` 的端类型列；按目标版本目录执行后不再遗漏。

### Fixed

- `scripts/set-version.sh`：`--with-backend` 在「当前版本已等于目标版本」时提前退出，导致发版后按文档回填 `backend/pom.xml` 的 `<nebula.version>` 静默失效（模板会锁在上一版本）。现将该分支改为只更新 backend 引用，升版路径行为不变。
- `.github/workflows/sync-template.yml`：模板同步等待 Maven Central 元数据的上限由 15 分钟放宽到 60 分钟。Central 在 release 校验通过后异步发布，实测滞后可超过 50 分钟，原窗口导致每次发版的同步 job 必然失败。
- `.github/workflows/sync-template.yml`：新增 `NEBULA_TEMPLATE_TOKEN` 写权限前置自检（`git push --dry-run`，无副作用）。此前 token 只读时会在同步完成后才以 403 失败，日志只有一句 `denied to <user>`；现在在第一步就给出可操作的报错。
- `.github/workflows/sync-template.yml`：打 tag 步骤改为幂等——重跑 job 时 tag 若已存在不再以 `tag already exists` 中断，指向当前提交则跳过，指向别处则告警保持不动。

## [0.2.1] - 2026-09-30

### Added

- `nebula-storage`：上传策略参数 `storage.upload.max-file-size`（默认 100MB）、`chunk-threshold`（10MB）、`chunk-size`（5MB）、`allowed-extensions`（默认空=不限制）、`temp-retention-days`（14 天），均可在高级配置页「存储 → 上传配置」运行时调整，并随 `GET /api/frontend/init` 的 `storage.upload` 子树下发给前端（复用既有匿名可访问端点，不新增接口）。
- `nebula-storage`：新增错误码 `24018 FILE_TOO_LARGE`、`24019 EXTENSION_NOT_ALLOWED`，同步 zh_CN/en_US 文案；服务端强制点覆盖分片任务创建、整文件上传、分片上传（分片序号越界、单片超限、非分片任务拒收），`chunkCount` 由服务端按配置重算，不再信任客户端。
- `nebula-storage`：启动期传输口径自检 `StorageUploadCeilingGuard`——`spring.servlet.multipart.max-file-size` 小于业务上限时直接启动失败；参数中心启动期读不到时按默认策略继续断言。
- `web`：新增分片上传能力（`createUploadTask` / `uploadTaskPart` / `completeUploadTask`）、按阈值选路与真实进度的 `uploadFileWithPolicy`、上传策略缓存 store，并为上传控件与头像上传接入白名单 `accept` 与本地预校验。

### Changed

- `nebula-storage`：临时上传任务清理天数改由 `storage.upload.temp-retention-days` 决定，替换硬编码的 14 天。
- `docs/sql`：新增 `0.2.1/02-upload-policy-params-{mysql,postgresql}.sql` 升级脚本，`init/` 全量脚本同步。

### Fixed

- 修复上传大小策略「页面显示 100MB、实际 1.1MB 即 413」的静默失效：`spring.servlet.multipart.*` 是启动期装配项（Tomcat 在请求解析阶段限流），写在参数中心不生效，真正生效的是 Spring Boot 的 1MB 默认值。现改为 `application.yml` 静态配置（`max-file-size: 110MB` / `max-request-size: 120MB`），并新增 `server.tomcat.max-part-header-size: 10KB` 以支持长文件名；参数中心中的这两个 key 由 SQL 脚本显式清理（upsert 语义下仅删 INSERT 行不会清理存量库）。
- 修复前端丢弃 init 响应中 `storage` 字段导致策略无法下发的问题（`getAuthConfig()` 此前只取 `loginConfig`）。

## [0.2.0] - 2026-09-12

### Added

- `nebula-base-common`：以自动配置注册 `SpringBeanUtils`（静态 ApplicationContext 持有者），业务应用只扫描自身包时 `JsonUtils`、`IdGenerateUtils` 等静态工具类也能正常初始化。
- `nebula-base-mybatis`：以自动配置注册 `MetaObjectHandler`（`BaseFieldHandler`），业务应用只扫描自身包时也能自动填充 `create_time` / `update_time`；应用自行扫描到该组件时自动退让。
- `nebula-auth`：新增验证码下发扩展点 `VerificationCodeSender`（业务工程实现并注册 Bean 即可对接短信/邮件网关），以及 `nebula.auth.code.log-enabled`（仅本地联调，将验证码输出到日志）。
- `nebula-base-web`：`ApiResultAdvice` 改为随自动配置注册（此前仅组件扫描可达），业务应用只扫描自身包时返回值封装同样生效；新增跨域配置 `nebula.web.cors.*`（默认关闭），`allowed-origins` 非空时注册最高优先级的 `CorsFilter`，预检请求先于鉴权处理。
- `scripts/sync-template.sh`：本地生成模板内容（与 CI 同步规则一致），发布前可本地验证「一键启动」。

### Changed

- 模板工程：显式引入 Lombok；启动类增加 `@MapperScan("cn.cloudomni.nebula.template.**.mapper")`，业务 Mapper 放在 `<业务包>.**.mapper` 下即自动注册。
- 本地开发栈变量隔离：模板 `backend/docker-compose.yml` 的 MySQL/Redis 改用 `NEBULA_LOCAL_*`（库名、账号、端口），不再读取宿主机可能导出的 `NEBULA_APP_DATASOURCE_*`；应用进程仍按 Spring 约定读取 `NEBULA_APP_*`（README 已说明本地联调需 unset 或注释宿主机导出）。
- `01-init-structure-quartz-{mysql,postgresql}.sql` 改为在当前连接的库中建表（不再创建并切换到 `nebula_quartz` 库），与框架实际使用的数据源一致；`docs/sql/README.md` 同步更新。
- 模板 `application.yml` 增补跨域与验证码发送器配置示例；版本号 0.1.1 → 0.2.0。

### Fixed

- 修复模板工程「一键启动」阻断问题：`SpringBeanUtils` / `BaseFieldHandler` 未注册导致静态工具类初始化失败（`@NebulaAudit` 接口直接 500、`create_time` 为空），登录记录、字典、业务数据等所有写入失败；`ApiResultAdvice` 未注册导致业务工程拿不到统一返回值封装；Quartz 表建在 `nebula_quartz` 而应用连接业务库导致启动失败；`NEBULA_APP_DATASOURCE_*` 环境变量污染本地 compose。
- `nebula-web`：删除 `NebulaWebAutoConfiguration` 上无效的 `@MapperScan("cn.cloudomni.nebula.web")`（该包下无 Mapper），消除对 mybatis-spring 的隐式依赖与反射解析注解时的 `DaoSupport` 类缺失问题。
- `nebula-scheduler` / `nebula-event-remote`：以自动配置补齐 `SchedulerJacksonConfiguration` 与 `OutboxEventDao` / `EventConsumeRecordDao` 的注册，业务应用只扫描自身包时不会因缺少这些 Bean 启动失败（事件远程模式）。
- `scripts/set-version.sh`：末行提示 `$NEW_VERSION` 紧跟中文括号引发 `unbound variable` 并以非 0 退出，改为 `${NEW_VERSION}`。

### Security

- 手机验证码登录、邮箱验证码登录、找回密码不再使用固定验证码 `123456`，改为 `SecureRandom` 生成的 6 位随机码并保持原有有效期与发送频率限制；未配置 `VerificationCodeSender`（且未开启日志模式）时发送接口直接返回「验证码发送器未配置」，不再静默下发可预测验证码。
- `/api/auth/send-phone-code`、`/api/auth/phone-login`、`/api/auth/send-email-code`、`/api/auth/email-login` 纳入固定放行白名单，登录页的手机号/邮箱入口恢复可用（此前匿名调用一律返回「未登录或登录已过期」）。
