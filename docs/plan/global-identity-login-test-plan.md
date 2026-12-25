# 全局账号登录与 OAuth2：测试及验收计划

> 对照[改造计划](./global-identity-login-refactor.md)。本文件是**目标验收矩阵**，部分代码/单元测试已存在，但未整体执行/通过。真实基础设施证据目前限于 §0.3/§0.4 的隔离 PostgreSQL 临时库 + Redis DB15 单实例部分冒烟，以及 §0.5 经用户明确授权清空并全新初始化后的本地目标库 + Redis DB15 单实例启动/受控首管验证；没有真实 IdP、SMTP/SMS、设备、Gateway 或多实例验收记录。用例 ID 保留到测试名、参数名或验收记录。表中“拒绝”均指不签发或提升会话、不返回无权限信息、不新增错误归属；必要时再断言相应的公开业务错误契约、审计结果和副作用。

## 当前状态和未关闭门槛（2026-12-22）

- **代码基线已部分落地**：全局 `PERSON`、企业 `TENANT`、平台管理员 `PLATFORM` 身份/会话概念与分流；裸 Host 可选企业代码、可信 Host/单租户默认目标锁定；全局用户名密码、已验证全局手机号/邮箱验证码、租户选择票据；平台/企业 OAuth 后端配置所有权分离。Web 主要内置登录结果分支已有实现。此处是代码存在性，不代表本表 ID 的全部场景已通过。
- **功能未完成/未证明**：全局注册改用全局账号凭证并由后端创建 person + member link；裸域显式选企业，可信企业 Host/单租户由服务端锁定，真实网关尚未验收。全局找回密码已有服务层 `RESET_COMPLETE` 不发会话的测试，真实 OTP 未验收。Web 登录页已接入 `POST /api/auth/invitations/accept-for-person` 并有聚焦回归：全局认证的 `ACCOUNT_ONLY` 凭证只留在页面内存，邀请接受不签发企业会话，用户需重新登录并按需选择企业。移动端新增 `ACCOUNT_ONLY` 凭证内存 lease、密码/手机/邮箱登录分支承接、邀请输入与专用请求集成；当前完整 Mobile 测试 216/216、typecheck 与 source lint 通过，SDK 测试 18/18 与 typecheck 通过。受限令牌不持久化，接受成功后不建企业会话而要求重新登录；无效或到期凭证不能接受，401 会清除凭证。测试没有覆盖 React Native 真正渲染/交互、目标设备、完整业务后端联调或端到端验收；也没有完整个人账号自助承接。Web 个人页已接入设密、改名及个人邮箱/手机号的验证码更新与确认移除；近期全局证明由服务端强制，现有 Web 回归不是实际验证码投递、`ACCOUNT_ONLY` 账号页、完整邀请或自助流程的验收。ACC-06 首次认领闭环已有后端单元、DAO 和 Controller/Filter 测试；Filter 覆盖错误 HTTP method 和不支持联系方式渠道拒绝。ACC-07 既有全局账号关联已在当前工作树实现，并通过 service、H2 DAO、Controller/Filter 及 Web 组件聚焦测试；这不是数据库并发、共享 Redis 多实例或端到端发布验收。企业 OIDC 已在当前工作树实现 provider/发现/JWKS 与 `id_token` 验签/`iss/aud/exp/nonce` 校验、PKCE/nonce 事务绑定、严格配置 JSON、企业作用域 prepare/status/callback 与 Web 入口；并已有显式企业代码 `getAuthConfig(tenantCode)` 的匿名发现/选择聚焦回归，但只有模拟协议和组件测试，真实 HTTP mock IdP、隔离 PostgreSQL/Redis E2E 未执行；企业 GitHub/微信 OAuth 的后端企业作用域 prepare/callback 与认证配置发现、Web 独立企业入口已实现并有聚焦自动化，但真实 OAuth 提供商与浏览器端到端未验收（见 §0.4.7）。旧 `/api/auth/login/binding/complete` 的密码绑定流程不等于 ACC-07。旧 OAuth 解绑接口只返回升级错误。新租户创建不再接收首管用户名/密码（`CreateTenantReq` 字段已废弃，提供服务层拒绝），只创建基础模板并进入 `WAITING_BOOTSTRAP`；平台控制面可生成自动 ADMIN/ROOT 的首管受控邀请，已有全局账号经 `ACCOUNT_ONLY` 会话通过 `accept-for-person` 建立 `TENANT_BOOTSTRAP` 后激活（自动化和隔离单实例证据见 §0.4/§0.4.2，真实 SMTP/OTP、Control 浏览器、多实例和 MySQL 尚未验收）。传统邀请 `accept` 不再在找不到全局账号时创建 Person，而是返回 `auth.19034`；已有全局账号的旧兼容接受保留（见 §0.4.5）。新构建已在隔离 PostgreSQL/Redis 单实例用真实 HTTP 重验 19034 且零写入（见 §0.4.5 后续重验）。没有跨 Host 自动会话转移。
- **发布门槛尚无实证**：本次未重建 MySQL；PostgreSQL 先在隔离临时库完成部分应用冒烟，随后经用户明确授权清空本地目标库 `nebula_multitenant` 并以当前 init SQL 全新初始化、首次启动和受控 bootstrap 登录（§0.5）。这仍不是存量迁移、生产数据迁移或并发锁语义验收。没有双方言真实库、Caffeine 单实例+Redis/多实例、真实 IdP/SMTP/SMS、真实 Gateway/可信 Host 和目标移动设备的完整验收结果。统一登录选择票据/找回 proof 需要 Redis；OAuth 状态缓存另有 Caffeine/Redis 模式，不能据此认为两个模式已同等通过。
- **执行约束**：每条结果需写明用例 ID、实现/测试或人工证据、构建提交、环境、方言、缓存模式及结论。未执行/无法执行必须标为 `NOT RUN` 并给阻断原因，失败记 `FAIL`，不允许仅凭某一层通过将 E/I 用例整体改为通过；这些外部系统、设备与迁移演练属于发布/环境准备门槛，不等同于尚未编写的产品功能。
- **真实基础设施有限进展（2026-12-22）**：在隔离临时库与 Redis DB15 上真实发现并修复注册后凭证未激活（`auth.10004`），修复后完成部分注册、登录、选择、刷新、吊销、登出和平台登录冒烟，见 §0.3。该次运行时原工作目录旧结构库未动（此后经用户明确授权已清空并全新初始化，见 §0.5）；它不是完整 E2E、发布验收或下面任一无功能缺口的关闭依据。
- **首管受控邀请闭环与隔离真实基础设施进展（2026-12-22）**：新租户不再接收共享首管密码，基础模板后进入 `WAITING_BOOTSTRAP`；平台控制面生成自动 ADMIN/ROOT 的首管邀请，已有全局账号经 `ACCOUNT_ONLY` 接受后建立 `TENANT_BOOTSTRAP` 成员并激活。后端 40 个聚焦测试、Control 19 测试+类型检查+构建、Web 1,183 测试+类型检查已通过；此后在隔离 `nebula_multitenant_it` PostgreSQL 临时库 + Redis DB15 完成创建 WAITING→双邀请→`ACCOUNT_ONLY` 接受→`TENANT_BOOTSTRAP`/ADMIN/ROOT→激活→统一登录真实单实例闭环（含旧入口拒绝、直传首管拒绝），并补齐 `TENANT_BOOTSTRAP` 来源注释。真实 SMTP/OTP、Control 浏览器与并发唯一性仍未验收，见 §0.4。
- **邀请并发锁修复与隔离真实并发补证（2026-12-22）**：在隔离真实 PostgreSQL 上发现同一等待首管企业的邀请并发会返回通用系统异常，既有 `uk_user_email` 插入冲突与 `ActivateStep` 首管唯一性校验竞态；已在 `TenantInvitationServiceImpl.completeAcceptance` 对目标租户加 `FOR UPDATE` 行锁并用 current-read 重验 `person_user`，以锁后租户状态决定是否走首管开通，两个回归测试通过。修复后单实例真实并发中，同一账号争抢同租户两份邀请恰一次成功、另一请求按当时构建返回 `auth.19001`/邀请无效且不消费；两个不同账号各持有效邀请时首管开通只产生一个 `TENANT_BOOTSTRAP`，另一人按普通 `INVITE` 加入；同令牌并发仅成功一次。详见 §0.4.2；后续错误语义已改为专用 `auth.19032`（§0.4.4），尚未按新码重跑真实并发；跨实例、MySQL 行锁语义及真实 SMTP/OTP 仍未验收。
- **企业 OIDC 自动化进展（2026-12-22）**：已实现企业作用域 OIDC provider（严格配置 JSON、discovery/JWKS/ID Token 验签、PKCE/nonce、UserInfo 主体一致性、准入组）、`scope=PLATFORM` 显式拒绝、按企业完整配置控制入口可见性、匿名白名单、三接口、系统开关和 Web 入口/回调/表单。OIDC 相关聚焦自动化与边界见 §0.4.3；没有真实 HTTP mock IdP 或隔离 PostgreSQL/Redis OIDC 端到端，OAUTH-10/19 不得标为整体通过。
- **旧邀请入口隔离真实 HTTP 重验（2026-12-22）**：当前构建仅连接隔离 `nebula_multitenant_it` 与 Redis DB15，真实 `POST /api/auth/invitations/accept` 对不存在全局账号返回 `auth.19034`，邀请保持 PENDING/未写 Person；`/api/frontend/init` 的 `loginConfig` 正确下发本轮新增企业 OAuth 字段的 false 值。结束后已删夹具、停止应用、清空 DB15；详见 §0.4.5。
- **企业 GitHub/微信 OAuth 自动化进展（2026-12-22）**：企业 GitHub/微信 Web 登录的后端企业作用域 prepare/callback 已有企业自有配置解析与 `OAuth2LoginServiceImpl.loginVerified` 回归；本轮补齐认证初始化配置发现（仅在目标企业上下文返回完整可用的 `enterpriseGithubEnabled`/`enterpriseWechatWebEnabled`，不向平台作用域回退），并在 Web 登录页提供独立的「企业 GitHub」「企业微信扫码」入口，显式发送 `scope=ENTERPRISE` 与目标企业。聚焦后端 70 tests、Web 组件与工具 92 tests 通过；真实 OAuth 外部网络、真实 IdP/应用、隔离 PostgreSQL/Redis 与浏览器端到端仍未执行，企业 OAuth 相关矩阵项不得整体标为通过。详见 §0.4.7。
- **邀请接受错误契约修复（2026-12-22）**：邀请无效/缺失/过期/已消费不再复用 `auth.19001`（未指定租户），统一为 `auth.19013`；同一全局账号已是目标企业成员（含锁后 current-read 重验到的并发关联）返回新增 `auth.19032`，旧 `/accept` 同样使用冲突码，不消费邀请或合并成员；邀请创建缺联系方式、旧入口缺用户名/密码等请求参数校验使用新增 `auth.19033`。聚焦服务测试、双语词条校验及后续全仓回归见 §0.4.4；尚未按新码重跑隔离 PostgreSQL 真实并发。
- **旧邀请入口停止创建 Person（2026-12-22）**：旧 `/api/auth/invitations/accept` 找不到既有全局账号时返回新增 `auth.19034`，不创建全局或企业本地 Person、不消费邀请、不写成员；已有全局账号且已验证联系方式匹配邀请时仍可兼容接受。企业 OIDC 匿名显式企业代码发现补充聚焦回归；证据见 §0.4.5/§0.4.6。

### 0.1 历史自动化验证记录（2026-12-21）

执行环境为 `global-identity-login` worktree（基线 HEAD `98d02d63`，以下在未提交工作树中执行），使用 H2/Mockito 的测试仍只证明 U/部分 I 行为，不替代实际数据库、共享 Redis、Gateway 或 Provider 验收。

| 范围 | 命令/证据 | 结果 | 边界 |
| --- | --- | --- | --- |
| ACC-06-ticket 票据阶段历史聚焦回归 | `mvn -o -q -pl :nebula-auth-core -am -Dtest=PersonClaimPolicyTest,PersonClaimServiceTest,OAuth2LoginServiceImplTest,DefaultLoginSessionServiceTest,UnifiedLoginServiceTest -Dsurefire.failIfNoSpecifiedTests=false test` | **PASS（较早票据阶段快照）**：75 tests，0 failures，0 errors，0 skipped（当时含 10 policy、12 ticket service）。 | 仅说明较早票据阶段的 H2/Mockito 回归，不能用作当前认领闭环测试总数或完整性的依据；当前闭环证据见下方 ACC-06 service/policy/DAO 与 Controller/Filter 行。真实数据库、共享 Redis、IdP 和 UI/E2E 仍未验收。 |
| ACC-06 认领闭环 service/policy/DAO | `mvn -o -B -pl nebula-auth/nebula-auth-core -am -Dtest=PersonClaimServiceTest,PersonClaimPolicyTest,PersonDaoClaimTest -Dsurefire.failIfNoSpecifiedTests=false test`；并由下方全仓 `mvn -o -B test` 复测 | **PASS**：41 tests，0 failures，0 errors，0 skipped（service 25、policy 10、DAO 6）。 | H2/Mockito 与 H2 MyBatis DAO 验证短时单次票据、资格、锁后六类证据的重读/变更拒绝、凭证激活和联系方式写入、过期/重放/占用拒绝、条件更新失败时不登记会话撤销；不能证明 MySQL/PostgreSQL 生产锁语义、Redis 多实例或真实 OTP。 |
| ACC-06 Controller/Filter 权限边界 | `mvn -o -B -pl nebula-auth/nebula-auth-local -am -Dtest=AccountPersonClaimControllerTest,JwtAuthenticationFilterTest -Dsurefire.failIfNoSpecifiedTests=false test` | **PASS（本轮复测）**：15 tests，0 failures，0 errors，0 skipped（Controller 5、Filter 10）。 | MVC Controller 测试验证 3 个认领入口委托及企业 OAuth 范围；Filter 验证企业 OAuth 放行、GLOBAL 与 `ACCOUNT_ONLY` 拒绝，并覆盖三个 POST 认领入口的错误 HTTP method 和 `/contacts/fax/code` 渠道拒绝；拒绝断言包含 filter chain 未执行。H2/Mock 不覆盖真实 HTTP 网关、OTP 投递、浏览器流程或企业 OIDC。此前全仓测试记录里的 14 项是补充负向路由回归前的结果，不代表本轮全仓重跑。 |
| 全仓 Maven（2026-12-21 历史记录） | `mvn -o -B test` | **PASS**：2,400 tests，0 failures，0 errors，0 skipped。 | 此行为历史快照；本工作树本轮结果见 0.2。内存 H2/模拟依赖不等同双 SQL 方言实测，Failsafe 没有额外报告。 |
| 认证聚焦回归 | `UnifiedLoginTicketServiceTest`, `UnifiedLoginServiceTest`, `TenantContextFilterTest`, `TenantInvitationControllerTest`, `SecurityFlowIntegrationTest`, `InternalUserControllerTest`, `AuthPropertiesTest` | **PASS**：111 tests。 | 见 `nebula-auth-core`、`nebula-auth-local` 的 Surefire 报告。覆盖票据端类型与消费、裸域 OAuth/找回入口、后端邀请入口权限；全链使用 MVC 探针，真实 Controller 另单测，不等同邀请 E2E。 |
| OAuth 渠道与邀请聚焦回归 | 从全仓 Maven 同次执行提取：`LoginServiceImplTest`、`OAuth2LoginStateCacheServiceTest`、`OAuth2LoginServiceImplTest`、`TenantOAuth2ProviderConfigResolverTest`、`TenantInvitationServiceTest`、`TenantInvitationControllerTest` | **PASS**：OAuth 102 tests，邀请 22 tests。 | 覆盖 `OAUTH-12`、`OAUTH-14` 的部分渠道契约（`WEB`/`MINI` 配置与状态、适配器小写参数、拒绝错渠道），以及 `SESSION-08`、`ACC-08` 的部分后端契约（邀请成员/角色/组织、写失败拒绝，两个邀请接受入口及单租户默认入口均拒绝未完成开通的企业，模拟提交后在目标企业通知、模拟回滚不通知）。不等同真实 Provider、数据库事务或 SMTP 实测。 |
| 未完成开通租户邀请拒绝 | `mvn -o -q -pl :nebula-auth-core -Dtest=TenantInvitationServiceTest test` | **PASS**：19 tests，0 failures，0 errors，0 skipped；个人接受、多租户旧兼容入口及单租户默认入口的 `PROVISIONING` 用例均先 RED 后 GREEN。 | 三种路径均要求目标租户业务状态和开通状态都是 `ACTIVE`；单租户还拒绝邀请租户与配置默认租户不符。拒绝先于邀请消费、凭证查验/创建、成员关联、权限写入和通知。Mockito 单元证据，不证明真实事务或数据库隔离。 |
| Web 全套单测 | `cd web && env -u NODE_USE_ENV_PROXY -u NODE_OPTIONS PATH="$HOME/.nvm/versions/node/v22.23.1/bin:$PATH" ./node_modules/.bin/vitest run` | **PASS**：138 files、1,140 tests 全通过。 | 本轮当前工作树复测；此前基线中的 `zh-CN/system` 重复通用动作键已移除，CRUD 文案改用 `common.actions.*`。测试输出由本轮 Vitest 运行记录确认。 |
| Web 登录/注册/找回聚焦回归 | 登录页/API、GitHub 回调、微信 Web 面板、企业选择、注册、找回、token session | **PASS**：8 files、127 tests，其中登录页/API 81 tests。 | `target/global-identity-web-auth-regression.log`；覆盖 `SESSION-08`、`ACC-08`、`WEB-04` 的部分 UI 契约（凭证隔离、确认状态、服务替换竞态），不等同完整 E2E。 |
| Web 登录清理/服务替换竞态复测 | `cd web && ./node_modules/.bin/vitest run src/utils/auth/token-session.test.ts src/pages/login/index.test.tsx src/pages/login/github-callback/index.test.tsx --reporter=dot`（Node 22.23.1） | **PASS**：3 files、92 tests。 | 本轮补测：token 会话所有权清理、host handler 接管后卸载/服务替换拒绝、替换 service 已写新会话时旧操作不清新令牌、GitHub callback 服务替换时不转交旧 poll token；仅为这三个文件的聚焦证据。 |
| ACC-03 / WEB-06 Web 平台账号设密与改名 | `cd web && PATH="$HOME/.nvm/versions/node/v22.23.1/bin:$PATH" env -u NODE_USE_ENV_PROXY -u NODE_OPTIONS pnpm test src/pages/profile/info/platform-account/index.test.tsx src/pages/profile/info/index.test.tsx src/utils/auth/token-session.test.ts src/route/route-guard.test.tsx` | **PASS**：4 files、45 tests。 | 真实平台账号面板 + Ant Design 表单与 Axios adapter mock；验证 `passwordSet === false` 才省略旧密码、确认校验、已有/未知值仍要求旧密码、业务拒绝保留会话、成功后清当前会话并重定向、迟到响应不清替换令牌/用户/路由或替换表单草稿；同时验证改名 API 请求、成功后要求重登和业务拒绝时保留会话。首次设密/改名入口缺失相关行为先有 RED；近期全局证明仍由服务端检查。未覆盖联系方式自助、`ACCOUNT_ONLY` 流程或完整 UI/E2E 验收。 |
| ACC-01/02 / WEB-06 Web 平台用户名修改 | `cd web && PATH="$HOME/.nvm/versions/node/v22.23.1/bin:$PATH" env -u NODE_USE_ENV_PROXY -u NODE_OPTIONS pnpm test src/pages/profile/info/platform-account/index.test.tsx` | **PASS**：1 file、12 tests。 | 测试先因用户名字段不存在而 RED，再接通 `PUT /api/auth/account/person/username` 及中英双语 UI；验证当前授权会话发请求、成功要求重登、服务端拒绝保留会话、迟到响应不清理替换登录且保留替换表单草稿。用户名规范化/唯一性由后端校验；未覆盖并发真实 DB、联系方式自助、`ACCOUNT_ONLY` 或完整 E2E。 |
| ACC-05/11 / WEB-06 Web 个人联系方式自助 | `cd web && pnpm test src/pages/profile/info/platform-account/index.test.tsx src/pages/profile/info/index.test.tsx src/utils/auth/token-session.test.ts src/route/route-guard.test.tsx src/request`（Node 22.23.1） | **PASS**：10 files、109 tests；本次新增 7 个联系方式用例。 | 邮箱发码后验证保存；目标变化时需对新值发码；手机号校验业务拒绝保留会话；只提供已验证通道的确认移除；成功要求重登，旧成功不清替换登录；401 不重放，若已切换登录则不影响替换会话。Axios adapter 模拟边界，不证明实际短信/邮件投递、并发数据库约束或新联系方式登录/找回。见 `target/global-identity-web-contacts-focused.log`。 |
| 联系方式接入后的 Web 全量及质量门禁 | `cd web && pnpm test --reporter=dot`、`pnpm typecheck`（Node 22.23.1）；仓库根目录 `bash scripts/quality-check.sh`（Node、Web 和 Mobile 依赖路径已配置） | **PASS**：Web 140 files、1,166 tests；TypeScript、Java、Web ESLint、Mobile ESLint 均通过。 | 日志 `target/global-identity-web-contacts-tests.log`、`target/global-identity-quality-contacts.log`；质量报告 `target/nebula-quality/quality-report.json`。未执行真实 DB、OTP 或浏览器端到端验收。 |
| ACC-03 / WEB-06 Web 静态检查 | `cd web && export PATH="$HOME/.nvm/versions/node/v22.23.1/bin:$PATH" && env -u NODE_USE_ENV_PROXY -u NODE_OPTIONS pnpm typecheck && env -u NODE_USE_ENV_PROXY -u NODE_OPTIONS pnpm lint` | **PASS**：Web TypeScript 检查与 ESLint 均退出 0。 | 仅证明当前 Web 工作树类型与 lint 通过，不代表完整浏览器 E2E。 |
| ACC-03 根仓质量复测 | `PATH="$HOME/.nvm/versions/node/v22.23.1/bin:$PWD/web/node_modules/.bin:$PWD/mobile/node_modules/.bin:$PATH" bash scripts/quality-check.sh && git diff --check` | **PASS**：Java、Web ESLint、Mobile ESLint 均通过；空白检查无错误。 | 本轮复测；首次未配置 Node PATH 的执行因 web/mobile ESLint 不在 PATH 而失败，按项目 PATH 重跑通过。质量脚本结果见 `target/nebula-quality/quality-report.json`，不是全量测试或外部环境验收。 |
| Web i18n 共用动作回归 | `cd web && pnpm exec vitest run src/i18n/i18n.test.ts src/pages/system/config/i18n/i18n-message-table.test.tsx src/pages/system/config/i18n/i18n-message-form-modal.test.tsx --reporter=dot` | **PASS**：1 file、19 tests。 | 将系统文案管理 CRUD 动作改用 `common.actions.*`，移除 zh-CN/en-US 系统命名空间重复定义；此前完整套件发现的 i18n 重复键已由聚焦回归验证。 |
| Web 类型检查/构建 | 在 `web` 目录运行 `./node_modules/.bin/tsc -p tsconfig.build.json --pretty false`、改动四文件 ESLint、`pnpm run build` | **PASS**。 | `target/global-identity-web-focused-post-invite.log`；Vite 仍有大 chunk 提示。 |
| Web 类型检查/构建复测 | `cd web && pnpm run typecheck && pnpm run build`（Node 22.23.1） | **PASS**。 | 当前工作树复测；Vite 有大 chunk 提示，未据此扩展成全量验收结论。 |
| Web 当前构建复测 | `cd web && PATH="$HOME/.nvm/versions/node/v22.23.1/bin:$PATH" pnpm run build` | **PASS**。 | 本轮 i18n 命名空间修改后重建；Vite 报告部分 bundle 超过 500 kB，属于既有大小提示，不影响构建退出码。 |
| Control 类型检查/单测/构建 | 对应三个脚本 | **PASS**：7 files、19 tests。 | `target/global-identity-control-verification.log`；构建有 bundle size 提示。 |
| Control 本轮会话边界回归 | `cd control && ./node_modules/.bin/vitest run`；`./node_modules/.bin/tsc -p tsconfig.build.json --pretty false`；`./node_modules/.bin/vite build` | **PASS**：7 files、19 tests；类型检查退出 0；构建退出 0。 | 本轮新增登录页及启动恢复的 `TENANT`/`ACCOUNT_ONLY` 拒绝测试；构建输出有既存大 chunk 提示。仅证明 Control 客户端清理/拦截，不是 Control token 访问租户 API 的服务端隔离集成测试。 |
| 本轮根目录质量复测 | `PATH="$HOME/.nvm/versions/node/v22.23.1/bin:$PWD/web/node_modules/.bin:$PWD/mobile/node_modules/.bin:$PATH" bash scripts/quality-check.sh` | **PASS**：Java、Web ESLint、Mobile ESLint 均通过，退出 0。 | 最新运行报告：`target/nebula-quality/quality-report.json`。未运行全量 Maven tests；真实 DB/Redis/Gateway/IdP/设备验收仍未执行。 |
| SDK 单测/类型检查 | `npm --prefix packages/client-sdk test && npm --prefix packages/client-sdk run typecheck` | **PASS**：17 tests；类型检查通过。 | `target/global-identity-sdk-final-verification.log`；增加统一登录返回选择票据/租户字段契约测试。 |
| CLIENT-02 SDK 个人邀请契约 | `cd packages/client-sdk && PATH="$HOME/.nvm/versions/node/v22.23.1/bin:$PATH" npm test && npm run typecheck` | **PASS（本轮）**：18 tests；类型检查通过。 | 新增 `acceptInvitationForPerson` 路径、请求 token 与接受结果 DTO 类型契约；SDK 只定义端点/类型，不持有凭证或实现网络调用。 |
| Mobile 统一登录企业选择聚焦回归 | `cd mobile && PATH="$HOME/.nvm/versions/node/v22.23.1/bin:$PATH" node --test --test-name-pattern='tenant selection|cancelled redemption cannot clear|delayed failed-redemption clear' test/login-service.test.ts` | **PASS**：5 tests。 | `CLIENT-02` 选择候选过滤、匿名续接头、错租户拒绝、取消/新登录竞态与失败兑换延迟清理测试。Ticket 不进入 session store；只有返回候选中精确租户 `SESSION` 且 token 有效才保存。仍不是 App 级集成/真机验收。 |
| Mobile 认证会话竞态复测 | `cd mobile && PATH="$HOME/.nvm/versions/node/v22.23.1/bin:$PWD/node_modules/.bin:$PWD/../web/node_modules/.bin:$PATH" node --test test/*.test.ts`；`pnpm run typecheck`；`PATH="$HOME/.nvm/versions/node/v22.23.1/bin:$PWD/../web/node_modules/.bin:$PATH" pnpm run lint` | **PASS**：204/204 tests；TypeScript typecheck 通过；Mobile source ESLint 通过。 | 增补 direct `SESSION`/租户/token expiry 验证、`ACCOUNT_ONLY` 非业务会话、session operation 串行化、旧 401/刷新和 logout/login 竞态回归。首次新增 race case 暴露的行为已修复并复测。完整 Node 测试输出有既存 Node module-type/EnvHttpProxyAgent 提示；App 级集成/目标设备未运行。 |
| CLIENT-02 Mobile 受限凭证到邀请流程 | `cd mobile && PATH="$HOME/.nvm/versions/node/v22.23.1/bin:$PWD/../web/node_modules/.bin:$PATH" node --test "test/**/*.test.ts" && npm run typecheck` | **PASS（最终复测）**：216 tests；TypeScript typecheck 通过；`npm run lint` 通过。 | App 将密码/手机/邮箱 `ACCOUNT_ONLY` 结果接入内存 lease；lease 到期或离开流程清除，接受串行执行，成功后消费凭证，401 清除；专用邀请请求只发送显式 account token，不读业务会话、不带租户头、不触发 refresh，且只接受 `ACCEPTED`。本次有 service/lease 及静态界面词条检查，不是 React Native 实际渲染/交互、业务后端联调、Push 隔离或真机流程证明。 |
| 仓库质量与空白检查 | `bash scripts/quality-check.sh`；`git diff --check` | **PASS**：Java、Web ESLint、Mobile ESLint 均通过，0 违规；`git diff --check` 无错误。 | 报告：`target/nebula-quality/quality-report.json`；日志：`target/global-identity-quality-post-invite.log`。将 Node 22 和已有 Web ESLint 加入 PATH，未跳过规则。 |
| 仓库质量复测 | `PATH="$HOME/.nvm/versions/node/v22.23.1/bin:$PWD/web/node_modules/.bin:$PWD/mobile/node_modules/.bin:$PATH" bash scripts/quality-check.sh`；`git diff --check` | **PASS**：Java、Web ESLint、Mobile ESLint 均通过。 | 当前工作树复测；第一次复跑因 PATH 未包含 Mobile ESLint 失败，补入既有 bin 路径后完整通过。 |
| 本轮根质量复测 | `PATH="$HOME/.nvm/versions/node/v22.23.1/bin:$PWD/web/node_modules/.bin:$PWD/mobile/node_modules/.bin:$PATH" bash scripts/quality-check.sh`；`git diff --check` | **PASS**：Java、Web ESLint、Mobile ESLint 全通过，空白检查无错误。 | `target/nebula-quality/quality-report.json`；本次工作树全量既有改动均包含于仓库级扫描，不能把所有发现归因于本轮移动端切片。 |
| Account-only 实现最终复核 | 根目录 `bash scripts/quality-check.sh`（PATH 含 Node 22 与 Web/Mobile 依赖 bin）；Mobile 全套 `npm test`、typecheck、lint；SDK 全套 `npm test`、typecheck；`git diff --check` | **PASS**：Mobile 216/216、SDK 18/18；两侧 typecheck 通过；Java、Web ESLint、Mobile ESLint 均通过；diff check 通过。 | 先前运行因环境 PATH 未包含 pnpm/ESLint 报 tool-error，补全 PATH 后从仓库根目录完整复跑成功。quality-check 是 Java build/source quality 扫描和 Web/Mobile lint，不等价于全量 Maven 测试或端到端验收；原生设备与真实后端仍未验收。 |
| 认证核心全套单测 | `mvn -o -B -pl :nebula-auth-core test` | **PASS**：683 tests，0 failures，0 errors，0 skipped。 | 包含个人、旧兼容及单租户默认入口拒绝未完成开通租户的回归；H2/Mockito 单元测试，不替代其他 reactor 模块、双 SQL 方言或外部系统验收。 |
| 真实 DB/缓存/外部链路 | 双 SQL 方言空库、Redis/多实例、真实网关、真实 OAuth/OTP、目标设备 E2E | **NOT RUN**：当前没有已核实且授权的专用本地目标数据库及完整测试环境；不得用已配置的外部连接替代授权确认。 | 不是本轮测试通过项，仍是发布阻断。 |

### 0.2 当前工作树自动化验证记录（2026-12-22）

执行对象为独立分支 `global-login-master-execution`，HEAD `98d02d63` 加当前未提交工作树改动；命令均在本工作树执行。Node 22.23.1 用于 Web/Control，Maven 为离线模式。该记录不构成真实数据库、外部系统、浏览器 E2E 或移动真机验收。

| 范围 | 命令/证据 | 结果 | 边界 |
| --- | --- | --- | --- |
| 全仓 Maven 单元测试（修复前基线） | `PATH="$HOME/.nvm/versions/node/v26.15.0/bin:$PATH" mvn -o -B test` | **PASS**：79 个 reactor 项目，2,443 class-level tests，0 failures，0 errors，0 skipped；`BUILD SUCCESS`。 | 这是 AUTH-08 注册补丁前的基线；修复后的重跑见 §0.3。Surefire 单元测试不能替代 Failsafe/真实环境集成测试、双数据库和共享 Redis 验收。 |
| OIDC 键边界、Provider fail-closed 与首管 provisioning 聚焦测试 | `ExternalIdentityKeyTest`、`OAuth2ProviderRegistrarTest`、`TenantProvisioningServiceTest`、`TenantProvisionStepsTest`、`PlatformTenantServiceImplTest`（见 `/tmp/global-login-focused-final.log`） | **PASS**：33 tests，0 failures，0 errors，0 skipped。 | OIDC 证据仅覆盖 `iss + sub` 键格式边界和未实现可验证 token contract 时拒绝注册；不证明 discovery/JWKS/签名或 `iss/aud/exp/nonce` 校验。首管拒绝带密码请求，但仍无受控邀请建立 `TENANT_BOOTSTRAP` 关联的开通路径。 |
| ACC-07 后端聚焦回归 | `mvn -o -B -pl :nebula-auth-core,:nebula-auth-local -am -Dtest=PersonAssociationServiceTest,PersonUserDaoAssociationTest,AccountPersonClaimControllerTest -Dsurefire.failIfNoSpecifiedTests=false test` | **PASS**：`PersonAssociationServiceTest` 21、`PersonUserDaoAssociationTest` 3、`AccountPersonClaimControllerTest` 8，共 32 tests，0 failures/errors/skips。 | Service 测试覆盖目标凭证、坏目标不签发来源票据、票据重放/版本变化、锁后冲突和会话提交后撤销；DAO 用 H2 检查仅更新目标成员归属及唯一键冲突；Controller 覆盖企业 OAuth 会话门槛。OAuth 来源认领由 mock 的 `PersonClaimService` 提供，因此不等于完整 OAuth/Redis/事务并发集成验收。 |
| Web 全套单元测试 | `cd web && PATH="$HOME/.nvm/versions/node/v22.23.1/bin:$PATH" env -u NODE_USE_ENV_PROXY -u NODE_OPTIONS ./node_modules/.bin/vitest run --reporter=dot` | **PASS**：144 files、1,183 tests。 | Node 22. Vitest 输出含既有测试运行时警告；退出码为 0。包含 ACC-07 `association-panel.test.tsx`，不等同真实浏览器 E2E。 |
| Web 类型、Lint、生产构建 | `cd web && PATH="$HOME/.nvm/versions/node/v22.23.1/bin:$PATH" env -u NODE_USE_ENV_PROXY -u NODE_OPTIONS ./node_modules/.bin/tsc -p tsconfig.build.json --pretty false && ./node_modules/.bin/eslint src --ext .ts,.tsx --max-warnings 0 && ./node_modules/.bin/vite build` | **PASS**：三项退出码均为 0。 | 构建有大 chunk 提示；未阻断构建。 |
| Control 测试、类型、构建 | `cd control && ./node_modules/.bin/vitest run && ./node_modules/.bin/tsc -p tsconfig.build.json --pretty false && ./node_modules/.bin/vite build` | **PASS**：7 files、19 tests；类型检查和构建通过。 | 构建有大 chunk 提示；UI/API mock 测试不证明独立 Control 凭证对真实租户 API 的端到端拒绝。 |
| Mobile 测试、类型 | `cd mobile && npm test && npm run typecheck` | **PASS**：216 tests，0 failures；类型检查通过。 | Node 提示部分测试文件重新按 ES module 解析；未覆盖 React Native 真渲染、深链和真实设备。 |
| Client SDK 测试、类型 | `cd packages/client-sdk && npm test && npm run typecheck` | **PASS**：18 tests，0 failures；类型检查通过。 | 纯 TypeScript 契约证据，不等同客户端界面集成。 |
| 根目录质量门禁（修复前基线） | `PATH="$HOME/.nvm/versions/node/v22.23.1/bin:$PATH" bash scripts/quality-check.sh` | **PASS**：Java quality、Web ESLint、Mobile ESLint 均通过，退出码 0。 | 使用仓库原脚本和当前已安装依赖；报告写入 `target/nebula-quality/quality-report.json`。这是补丁前基线，修复后重跑见 §0.3，质量扫描不替代测试矩阵。 |
| Web Playwright | `cd web && ./node_modules/.bin/playwright test` | **NOT RUN**：Playwright 报 `No tests found`，退出码 1。 | `web/tests/e2e` 当前没有用例；未启动/复用浏览器服务器执行测试。 |
| 真实 PostgreSQL + Redis 隔离冒烟 | 同实例新建 `nebula_multitenant_it`，应用连接 Redis DB15；构建、真实 HTTP 与脱敏数据库/缓存观察 | **部分 PASS / 有限范围**：发现并修复 AUTH-08；修复后完成注册登录、票据选择、真实 B 会话、`ACCOUNT_ONLY`、刷新/吊销/登出及平台登录的部分路径。 | 该次只使用隔离临时库/DB15、原库及 Redis DB0 未动；原库随后经授权清空并全新初始化见 §0.5。第二租户与无成员账号是临时库 SQL 夹具，不是完整 OAuth/OTP/开通 E2E。证据见 §0.3。 |
| 双 SQL 方言、真实外部系统、网关和设备 | MySQL、真实 IdP/SMTP/SMS、OAuth 状态两种缓存模式及多实例、可信 Gateway、目标设备 | **NOT RUN**：本轮只有单实例 PostgreSQL 临时库 + Redis DB15 的部分密码登录冒烟；未执行 MySQL、真实邮件/短信/IdP、多实例竞态、Playwright（无用例）、移动真机或真实网关测试。 | 仍为发布阻断；不得把 §0.3 的隔离冒烟、已有真实基础设施命名但使用 Caffeine 的模块 IT（本轮未运行）或单测当作这些范围的验收。 |

### 0.3 隔离 PostgreSQL + Redis 真实基础设施冒烟（2026-12-22）

执行对象仍为 `global-login-master-execution` 的未提交工作树（HEAD `98d02d63`）。以下是本轮真实基础设施证据的**全部范围**：单个本地应用实例、真实 PostgreSQL 临时库与真实 Redis DB15 上的部分 HTTP/持久化断言，不是完整 E2E、跨实例并发/锁语义或发布验收。所有账号与密码均为一次性测试值，不在文档中记录任何真实凭据、令牌、哈希或联系人。

#### 环境、隔离与边界

- 原 `local-tenant` 指向的 `nebula_multitenant` 是旧/中间结构：`auth_person` 仅 13 列，缺少 `credentials_activated`、`credentials_version`，`auth_user` 仍有旧 username/password。**本次冒烟运行没有修改、重建、清空或迁移原库，没有动原 Redis DB0，也没有停用户旧进程。**（后续用户明确授权后的清空与全新初始化单独记录于 §0.5；不是存量升级演练。）
- 同一 PostgreSQL 实例创建隔离临时库 `nebula_multitenant_it`，仅对该库执行当前工作树的 `docs/sql/init/postgresql/01-init-structure.sql`、`02-init-data.sql`、`03-init-structure-quartz.sql`。`public` 65 表；种子 tenants=1、persons=2（`admin`、`superadmin`）、links=1、users=1、roles=2；`auth_tenant_domain` 无行。临时 Redis 目标原 DB15 为空，未用另一条非目标 Redis 连接。
- 应用以仅指向临时库的独立 `local-tenant` 配置运行（真实 Redis DB15、邮箱 provider 关闭、微信关闭、关闭定义同步），初版为工作树旧可执行包；发现 AUTH-08 后重建补丁包并重启同一隔离环境。真实 HTTP 均在 `localhost:18080`、`Host: localhost:18080`；`X-Tenant-Code` 仅证明应用层显式解析，不是 Gateway/Host 透传剥离验收。仅输出脱敏摘要，不输出令牌、口令或哈希。
- `default` 租户与通过真实 `/api/auth/register` 创建的账号来自应用流程。为验证多分支，仅在临时库预置 SQL 夹具：①租户 B（`itverify-b`，名称 `IT Verify Tenant B`）及已注册测试账号到 B 的 ACTIVE `auth_user`/`auth_person_user` 关联；②无任何成员关联的全局账号 `itverify_p0_20261222`，其密码哈希取自本轮注册结果并在临时库内复制，未记入文档。它们不是通过开通 API、邀请或 OTP 建立的，不能作为这些流程的验收。

#### AUTH-08：真实发现、修复与回归

| 项 | 修复前证据（旧包） | 修复后证据（新包） |
| --- | --- | --- |
| 注册 | `POST /api/auth/register`，显式 `X-Tenant-Code: default`，请求含唯一 `platformUsername`、显示名、临时强测试密码与 `tenantCode`；HTTP 200 业务 `0` 返回 `auth_user.id`。 | 新唯一测试账号 `itverify_fixed_20261222`（显示名 `IT Verify Fixed`）调用同一真实接口：HTTP 200、业务 `0`，创建 `auth_user.id=01a29ce2131a712fbab3c3305a608e78`。 |
| 全局凭证持久化 | 真查 `auth_person`：用户名已小写、ACTIVE、非平台管理员、`password_hash` 存在且长度 60、以 BCrypt 前缀开头；但 **`credentials_activated=false`、`credentials_version=0`**。`auth_person_user` 的 default ACTIVE 关联为 `FIRST_LOGIN`，新 `auth_user` status=1。 | 真查新账号：ACTIVE、非平台管理员、哈希存在且长度 60，**`credentials_activated=true`、`credentials_version=0`**；关联为 default tenant、ACTIVE、`FIRST_LOGIN`、`verified_at` 非空。 |
| 立即登录 | 同一注册密码调用 `/api/auth/unified-login` 与 `/api/auth/login` 均 HTTP 200 业务 `auth.10004`（用户名或密码错误），无 data；注册成功却不能登录。 | `/api/auth/unified-login` 立即 HTTP 200 业务 `0`、`SESSION`、default、含 access/refresh；其 access 调 `/api/auth/current-user` 200，`username=itverify_fixed_20261222`、`sessionType=TENANT`、`authenticationScope=GLOBAL`、非平台管理员；登出成功。 |

根因是 `PersonContactService.prepareRegistration` 在编码密码后遗漏设置全局凭证激活状态，持久化取列默认 `false/0`，而全局登录要求已激活。补丁仅在该赋值后设置 `credentialsActivated=true`、`credentialsVersion=0L`。新增 `PersonContactServiceRegistrationTest`：真实服务 + 真实 BCrypt、模拟 DAO/发送器，断言用户名小写/显示名去除首尾空白、ACTIVE、非平台管理员、激活且版本 0、哈希非明文且 BCrypt 可验证。修复后单测 1/1 通过；修复前 2,443 项自动化全绿未能捕获此真实持久化缺口，说明 mock 单测不替代真实数据库验收。

#### 修复后真实通过路径

| 路径 | 真实 HTTP / 数据库 / Redis 证据（脱敏） | 结论与边界 |
| --- | --- | --- |
| 种子管理员基线（旧包修复前） | `admin` 经 `/api/auth/unified-login` 与 `/api/auth/login` 各签发 default 的 `SESSION`；真实 Redis 出现以 `authSessionCache::` 与 `authSessionCache::rt_` 区分的 access/refresh 键及 TTL 标记（约 7200/604800 秒）；access 调 `current-user` 为 TENANT/GLOBAL、角色 ADMIN、权限码 101；refresh 轮换后新 access 可用、旧 access HTTP 401 `auth.10006`、旧 refresh 业务拒绝 `auth.10006`；登出后新 access 401、对应 refresh 拒绝，会话键删除。 | 实际 HTTP、数据库与 Redis 会话生命周期；旧包不含注册补丁，此路径不依赖该补丁。已登出的测试会话不再当作有效证据。 |
| 新注册账号直接登录 | 见上表新包结果。 | 修复后真实回归通过；仅普通成员、非 OAuth/OTP/邀请开通。 |
| 多租户候选与选择（夹具 B） | 同一已注册账号加入 B 后，裸域 `/api/auth/unified-login` 返回业务 `0`、`TENANT_SELECTION`、无 access/refresh、仅含短时 `selectionTicket`；候选为 default 与 `itverify-b`（名/ID 正确）。Redis DB15 出现 `tenantSelectionTicketCache::…`，TTL 约 165 秒。带票据与 B tenantId 调 `/api/auth/tenant-selection/continue` 返回 `SESSION`、B code/id 与 access/refresh；新会话 `current-user` 为 `tenantCode=itverify-b`、`tenantName=IT Verify Tenant B`、`tenantId=<B>`、`sessionType=TENANT`、`authenticationScope=GLOBAL`、`platformAdmin=false`、无角色码。票据重放返回 `auth.10004` 无 data；Redis 中 `tenantSelectionTicketCache::` 键数归零。 | 真实 Redis 单次选择票据与 B 会话绑定通过；B 及成员关系为 SQL 夹具，不证明首管开通/邀请或并发消费。 |
| B 会话刷新、吊销与登出 | B 会话的 refresh 成功返回新 access/refresh；新 access 的 `current-user` 仍为 B/TENANT/GLOBAL；旧 B access 再访问 HTTP 401 `auth.10006`；用新 access 登出业务 `0` 后，该 access 再访问 401 `auth.10006`，其新 refresh 业务拒绝 `auth.10006`。 | 刷新不丢失租户绑定、轮换后旧 access 失效、登出撤销后续凭证均有真实 HTTP 证据。 |
| 显式租户目标 | 对具 A/B 两有效关联的账号，`/api/auth/unified-login` 显式带 `tenantCode:"itverify-b"` 直接返回 `SESSION`、B 与 access/refresh，`current-user` 为 B/TENANT/GLOBAL；显式 `tenantCode:"default"` 直接返回 default `SESSION`。两会话均登出成功。 | 显式已加入企业时跳过候选票据；未测试无效/停用目标、停用成员或跨 Host 切换。 |
| 兼容登录与选择 | 加入 B 后，修复后的已注册账号经 `/api/auth/login` 不再直接签发 default，而返回 `TENANT_SELECTION`、无 access/refresh、有票据且候选为 A/B；用该票据 `continue` 选 default 得到 `SESSION`、default tokens，access 调 `current-user` 为 TENANT/GLOBAL、非平台管理员，可登出。 | 证明兼容入口也接入多租户选择；单租户已注册账号的统一入口直签证据见上表。 |
| 无成员 `ACCOUNT_ONLY`（SQL 夹具） | `/api/auth/login` 对无关联全局账号返回业务 `0`、`flowStatus=ACCOUNT_ONLY`、有 access/refresh、无 tenant。access 调 `current-user` HTTP 200：正确测试用户名、`tenantId=null`、`tenantCode=null`、`platformAdmin=false`、`sessionType=ACCOUNT_ONLY`、scope GLOBAL、权限码 0；调 `/api/auth/tenants` HTTP 403 `auth.18005`。同凭证改走 `/api/auth/unified-login` 返回业务 `auth.10036`（要求升级客户端/从统一入口重试）、无 data；调用前后真实 Redis `authSessionCache::` 键数均为 8，未遗留新增会话族。P0 的 refresh 成功仍为 `ACCOUNT_ONLY`、无 tenant；登出后 access HTTP 401 `auth.10006`，refresh 拒绝 `auth.10006`。 | 真实受限会话与自动注册升级拒绝、无租户提升/泄漏通过；账号为 SQL 夹具，不是真实注册、邮件/短信、OAuth 或邀请接受 E2E。键数为本表隔离环境瞬时快照，不是并发原子性证明。 |
| 平台管理员登录与隔离 | `/api/auth/platform-login` 用种子 `superadmin` 返回业务 `0` 及 access/refresh；其 access 调 `current-user` HTTP 200：`username=superadmin`、`platformAdmin=true`、`tenantId=null`、`tenantCode=null`、`sessionType=PLATFORM`、scope PLATFORM、权限码 0。带该 access 调真实 `/api/auth/tenants?pageNum=1&pageSize=20` HTTP 200 业务 `0`、total=1（临时库此前仅 default）。普通已注册 TENANT 会话及种子管理员 TENANT 会话调用同一接口均 HTTP 403 `auth.18005`。 | 真实控制平面密码入口、PLATFORM 上下文与代表性企业令牌拒绝通过；未做 Control 浏览器/API E2E，也未做平台令牌调用所有管理端点的矩阵。 |

**观察项及后续修复**：上述真实冒烟查询 `auth_person.last_login_time` 时，`superadmin` 经平台入口登录后已更新，而通过统一/兼容全局密码入口成功登录的测试账号仍为 `NULL`；当时代码仅平台密码登录路径更新该字段，`auth_login_record` 已有成功记录。随后已在会话签发层统一修复：新建 tenant / `ACCOUNT_ONLY` / `PLATFORM` 会话签发前通过专门 DAO 更新写入 `last_login_time`；刷新会话不重写该字段，且更新不推进 `credentials_version`。平台登录原先的整实体更新已移除，避免两条路径分别写入。新增真实 MyBatis/H2 DAO 测试验证时间落库且凭证版本不变，会话服务测试验证三类签发写入且租户/平台/受限续期不写。该修复是自动化验证，未重跑真实 PostgreSQL 登录冒烟；两份计划的目标矩阵未把它列为验收条件，不宣称为本轮真实验收阻断关闭。

#### 本轮自动化与质量门禁（修复后）

| 检查 | 证据/命令 | 结果 |
| --- | --- | --- |
| 新增注册回归 `PersonContactServiceRegistrationTest` | 聚焦 Maven 测试 | **PASS**：1 test，0 failures/errors/skipped，真实服务与 BCrypt，BUILD SUCCESS。 |
| 最近登录时间观察项聚焦回归 | `DefaultLoginSessionServiceTest`、`LoginServiceImplTest`、`PersonDaoCredentialTest` | **PASS**：86 tests，0 failures/errors/skipped，`BUILD SUCCESS`。包含真实 MyBatis + H2 的 `last_login_time` 落库与凭证版本不变验证，以及 tenant、`ACCOUNT_ONLY`、平台新签发写入和续期不写入的服务测试。 |
| 全仓离线 Maven（AUTH-08 修复后） | 完整 reactor | **PASS**：79 个 reactor 项目，2,444 tests，0 failures/errors/skipped，`BUILD SUCCESS`（2026-12-22 16:42 +08:00）。旧基线 2,443 加新增注册回归 1 项。 |
| 全仓离线 Maven（最近登录修复后，最新） | 完整 reactor | **PASS**：79 个 reactor 项目，2,446 tests，0 failures/errors/skipped，`BUILD SUCCESS`（2026-12-22 16:55 +08:00）。在 2,444 基础上新增账号级受限签发续期与 H2 DAO 两个测试方法。 |
| 根目录 `bash scripts/quality-check.sh`（AUTH-08 修复后） | Node 22 环境含 pnpm | **PASS**：Java build/quality、Web ESLint、Mobile ESLint 均 passed，退出码 0，报告 `target/nebula-quality/quality-report.json`；使用原脚本及已安装依赖。 |
| 根目录 `bash scripts/quality-check.sh`（最新） | `PATH="$HOME/.nvm/versions/node/v22.23.1/bin:$PATH" bash scripts/quality-check.sh` | **PASS**：Java build/quality、Web ESLint、Mobile ESLint 均 passed，退出码 0，报告 `target/nebula-quality/quality-report.json`（2026-12-22 16:55 +08:00）；最近登录修复后复跑。 |

上述两个修复均未改 Web、Control、Mobile、Client SDK 源文件；其先前通过的 1,183 / 19 / 216 / 18 项及类型/lint/构建结果是修复前基线，不等同修复后重跑。三个命名含 Postgres/Redis 的既有模块 IT 本轮未运行（其配置实际为 Caffeine，不能据此声称共享 Redis 或真实数据库集成通过）。

#### 仍未验收/已知产品缺口（不由本轮冒烟关闭）

- 未做真实 SMTP/短信/OTP、全局找回密码投递与完成、真实邀请/受控认领/首管开通、真实 OAuth IdP/OIDC discovery、JWKS、签名或 claims 校验、企业 OAuth 自动入驻/ACC-07 真实并发、OAuth 两种缓存模式。邮箱 provider 关闭、微信关闭；未外发任何真实邮件/短信。
- 未做错误密码/锁定/限流阈值与恢复的真实端到端矩阵；只在 Redis 见到 `personRateLimitCache::unified-login::…` 计数/冷却类键及 TTL，未打印值、未把键存在当作限流算法正确。未做 Redis 多实例、原子性或数据库锁竞态的真实压测/故障注入。
- 未验证 MySQL 空库/方言、既有三套 IT、真实 Gateway/可信 Host/域名解析（临时库 `auth_tenant_domain` 为空，裸域与 `X-Tenant-Code` 仅应用层）、浏览器 Playwright（无测试用例）、Control 真实浏览器 E2E、移动真机或目标平台回调、生产数据迁移/发布。
- 既定产品功能缺口仍在：首管 provisioning 的创建/受控邀请/激活闭环已于 2026-12-22 在自动化层实现并在隔离真实 PostgreSQL/Redis 单实例补证（见 §0.4），但仍未做 Control 浏览器或并发唯一性验收；旧 `/invitations/accept` 已停止创建 Person，并在隔离 PostgreSQL/Redis 单实例用新构建完成真实 HTTP 拒绝重验（见 §0.4.5），但旧兼容接受仍使用用户名/密码，需迁移到 `accept-for-person`；ACC-07 只有自动化证据、无真实共享 Redis/多租户并发 E2E；企业 OIDC 只有单元/组件及匿名发现聚焦测试，无真实 IdP E2E；企业 GitHub/微信 OAuth 的企业作用域 prepare/callback、认证配置发现与 Web 独立企业入口已有代码及聚焦自动化，但无真实 OAuth 提供商/浏览器 E2E。真实临界流程以外的验收状态沿用本文件矩阵，未因 §0.3 或 §0.4 自动升级为通过。

#### ACC-07 既有全局账号关联当前工作树回归

实现位于当前工作树的 `PersonAssociationService`、`AccountPersonController` 和 Web `AssociationPanel`：目标全局账号需通过密码认证，短时票据绑定来源企业 OAuth 认领证据及目标凭证版本；完成阶段按稳定顺序锁双方 Person，重验目标凭证状态/版本和来源会话证据，拒绝目标在该租户已有成员关联，并用条件更新仅调整当前企业成员的 `person_id`，提交后撤销该成员旧会话。前端在确认前重验会话快照，密码和票据只保留在组件状态。

本节 32 个后端聚焦测试与 Web 全套测试是当前代码自动化证据，不是发布完成声明。来源认领票据与完整 OAuth provider/binding 状态在 ACC-07 service 测试中通过 mock 接入；真实 Redis 原子消费、跨实例并发、MySQL/PostgreSQL 锁/唯一键行为、真实浏览器与完整 A/B 企业集成场景仍未验收。目标凭证或来源 proof 一旦消费后失败即不可重试，UI 会要求重新验证；目标账号已被本企业其他成员关联时，Web 按 `auth.19018` 给出改用其他账号或联系企业管理员的处理引导；该恢复体验仍尚未做端到端验收。

### 0.4 首管受控邀请闭环自动化验证（2026-12-22）

本轮处理 `MEM-03` / 首管 provisioning 的契约冲突：

- 新租户创建请求移除 `adminUsername`/`adminPassword` 的必填约束；服务层拒绝任何首管用户名或密码输入，只创建基础模板。`TenantProvisioningService` 删除编排末尾无条件置 `ACTIVE`，`ActivateStep` 根据是否存在唯一持久化 `TENANT_BOOTSTRAP` 成员写入 `WAITING_BOOTSTRAP` 或 `ACTIVE`；`activate` 步骤即使上次成功也始终重跑，等待首管不会被误标完成。
- `TenantProvisionSteps` 的 `AdminUserStep`、`UserRoleOrgStep`、`VerifyStep` 在无首管凭证/成员时不再失败或现场建密码 Person，仍校验 ROOT、ADMIN 和菜单基础模板。
- `TenantInvitationServiceImpl` 在租户作用域为 `WAITING_BOOTSTRAP` 自动解析 ADMIN 角色与 ROOT 组织，仅平台控制面入口可创建且拒绝调用方篡改角色/组织；`acceptForCurrentPerson` 仅对具备匹配已验证个人联系方式的全局受限会话接受首管邀请，建立唯一 `TENANT_BOOTSTRAP` 关联、授予角色/组织、重跑开通并置租户 `ACTIVE`。旧 `/accept` 对等待首管仍然拒绝，不能现场建密码 Person。
- Control 和 Web 旧租户管理创建表单移除共享管理员用户名/密码字段和 `admin/123456` 文案；Control 创建后引导继续首管邀请，后端自动补 ADMIN/ROOT，无需人工填写。租户类型补充 `WAITING_BOOTSTRAP`。

| 检查 | 证据/命令 | 结果 |
| --- | --- | --- |
| 首管聚焦后端测试 | `PlatformTenantServiceImplTest`、`TenantProvisioningServiceTest`、`TenantProvisionStepsTest`、`TenantInvitationServiceTest` | **PASS**：40 tests，0 failures/errors/skipped，`BUILD SUCCESS`。覆盖拒绝直传管理员、无密码等待首管、激活重跑/等待状态、平台自动 ADMIN/ROOT、拒绝篡改和非平台、当前受限会话首管接受、错误分派拒绝及旧路径拒绝。 |
| 全仓离线 Maven | `PATH="$HOME/.nvm/versions/node/v26.15.0/bin:$PATH" mvn -o -B test` | **PASS**：79 个 reactor 项目，0 failures/errors/skipped，`BUILD SUCCESS`；日志 `/tmp/nebula-bootstrap-full-mvn.log`。 |
| 根质量门禁 | `PATH="$HOME/.nvm/versions/node/v22.23.1/bin:$PATH" bash scripts/quality-check.sh` | **PASS**：Java、Web ESLint、Mobile ESLint 均 passed，退出码 0；日志 `/tmp/nebula-bootstrap-quality-node22.log`。 |
| Control 检查 | `pnpm --dir control typecheck`、`test`、`build` | **PASS**：19 测试通过、TypeScript 类型检查通过、生产构建成功。 |
| Web 检查 | `pnpm --dir web typecheck`、`test` | **PASS**：TypeScript 类型检查通过，144 个测试文件、1,183 tests 全部通过；日志 `/tmp/nebula-bootstrap-web-tests.log`。 |

**自动化阶段未验收边界**：以上自动化服务/步骤/前端构建证据本身不包含真实 PostgreSQL/Redis 数据库首管创建-邀请-接受-登录端到端；该闭环已在下方隔离真实基础设施补证。并发两个邀请已由 §0.4.2 补单实例 PostgreSQL 真实证据，但跨实例接受、MySQL 行锁、真实 SMTP 投递、Control 浏览器 E2E 仍未验收。旧 `/invitations/accept` 只保留已有全局账号的兼容接受，不再创建 Person（§0.4.5）；ACC-07、OIDC、真实 OAuth IdP、MySQL 空库、Gateway/可信 Host、移动真机和发布/迁移验收状态不变，不能由本节推定通过。

#### 0.4.1 隔离真实 PostgreSQL + Redis 单实例首管闭环（2026-12-22）

- **环境与隔离**：从当前工作树 `global-login-master-execution` 构建 `nebula-app/nebula-app-runner/target/nebula.jar`，以私有 `local-tenant` 配置只读加载、命令行覆盖到新初始化的隔离库 `nebula_multitenant_it`（当前 PostgreSQL 初始化脚本，65 张 public 表）、Redis DB15、端口 18080、`nebula.tenant.email.provider=none`、关闭调度定义同步和 GitHub/微信 OAuth provider；启动确认 `Started NebulaAppApplication`。种子平台管理员用一次性环境变量密码激活，值不在文档记录。该次运行原 `nebula_multitenant` 库、原 Redis DB0 及用户原有本地进程均未操作（随后目标库经授权清空并全新初始化，见 §0.5）；冒烟结束已停止隔离应用、删除含一次性密码/令牌的临时文件并清空本次 Redis DB15 会话票据，隔离库保留供复核。
- **真实调用链**：平台 `superadmin` 登录成功 → `POST /api/auth/tenants` 仅传编码/名称/子域，HTTP 200/code 0 返回 `status=ACTIVE`、`provisionStatus=WAITING_BOOTSTRAP` → 另带已废弃 `adminUsername` 创建返回 HTTP 200/code `auth.19007` 且无数据、数据库未新增租户 → 平台 API 仅传合成 `@example.test` 邮箱生成两份首管邀请，响应自动带入 ADMIN 的 `roleId` 与 ROOT 的 `orgId`（未记录令牌）→ 旧 `POST /api/auth/invitations/accept` 无目标企业/带目标企业分别返回 `auth.19001`/`auth.19002`，数据库确认第二份邀请仍 `PENDING`、未新增旧兼容路径 Person 或租户用户 → 真实 API 注册的全局账号因仍有默认企业成员，仅在隔离库另建同密码哈希、已验证合成邮箱且零成员关联的全局 `auth_person`（验证码/真实邮箱投递不在本证据内）→ `POST /api/auth/login` 返回 `flowStatus=ACCOUNT_ONLY` → `POST /api/auth/invitations/accept-for-person` 返回 code 0、`status=ACCEPTED` → 数据库确认 `auth_tenant.status=ACTIVE`/`provision_status=ACTIVE`、`auth_person_user.link_source=TENANT_BOOTSTRAP`/`link_status=ACTIVE`、角色 `ADMIN`、组织 `ROOT`、租户用户 `status=1`，11 个 provisioning 步骤全部 `SUCCESS` 且 `activate` attempt=2（等待首管后按设计重跑）→ 统一 `POST /api/auth/login` 指定目标企业返回 `flowStatus=SESSION`、`tenantCode`/`tenantId` 匹配，`GET /api/auth/current-user` 返回 `sessionType=TENANT`、`loginType=PASSWORD`、`authenticationScope=GLOBAL`、`roleCodeList=["ADMIN"]`、`orgCodeList=["ROOT"]`、101 项权限、2 项菜单。
- **邮件与夹具边界**：控制平面邀请日志确认因 provider `none` 跳过发送；隔离库种子未配置数据平面 SMTP，接受后的欢迎通知走 best-effort 失败日志，主流程不受影响。真实 SMTP/OTP 投递未验收。
- **本轮真实发现并修复**：首管新写入的 `TENANT_BOOTSTRAP` 关联来源未出现在 PostgreSQL/MySQL 初始化注释、`docs/projects/nebula/tenant/ddl.md`、`docs/spec/12-multitenancy.md` 与 `PersonUserEntity` 的 schema 描述中；已全部补齐为完整来源枚举，仅元数据/文档修改，无行为变化。
- **复跑检查**：全仓 `PATH="$HOME/.nvm/versions/node/v26.15.0/bin:$PATH" mvn -o -B test` → 79 个 reactor 项目 `BUILD SUCCESS`，汇总 329 个 Surefire 报告 2,387 tests、0 failures/errors/skipped，日志 `/tmp/nebula-bootstrap-full-mvn-after-e2e.log`；根 `PATH="$HOME/.nvm/versions/node/v22.23.1/bin:$PATH" bash scripts/quality-check.sh` → Java、Web ESLint、Mobile ESLint 全 passed，退出码 0，日志 `/tmp/nebula-bootstrap-quality-node22-after-e2e.log`；`git diff --check` 退出码 0。
- **仍未关闭边界**：真实 SMTP/OTP/找回改密邮件投递、Control 浏览器 E2E、首管/邀请并发的跨实例与 MySQL 行锁竞态（单实例 PostgreSQL 的部分场景见 §0.4.2）、MySQL 空库、真实 IdP/OIDC、ACC-07 共享 Redis 多租户并发、Gateway/可信 Host、移动真机和生产迁移发布均未验收；该阶段未迁移、未改动原库（其后授权重建见 §0.5，不是存量迁移）。

#### 0.4.2 首管邀请并发接受与真实缺陷修复（2026-12-22）

- **环境与合成数据**：仍为 `global-login-master-execution` 未提交工作树，单个本地应用实例监听 `18080`，使用从当前工作树重建的 `nebula-app-runner/target/nebula.jar`，仅连接隔离 `nebula_multitenant_it` 与 Redis DB15，邮件 provider 关闭。经真实平台 API 创建四个合成企业（均返回 `WAITING_BOOTSTRAP`），通过真实平台邀请 API 为它们生成首管邀请（自动 ADMIN/ROOT，`PENDING`）。两个 `ACCOUNT_ONLY` 合成账号由真实注册/登录 API 取得；其“已验证个人邮箱”和 `default` 成员 `REVOKED` 是仅隔离库内的一次性 SQL 夹具，用于进入首管接受条件，**不是邮箱验证/OTP 链路验收**。所有合成账号、邮箱、令牌和密码均不写入文档。
- **修复前真实缺陷一（同人、同租户、两份邀请并发）**：同一合成账号并发接受同一 `WAITING_BOOTSTRAP` 企业的两份合法邀请，HTTP 200 结果为一次业务 `0`/`ACCEPTED`、一次业务 `1`/“系统异常,请联系管理员”。应用日志为 `TenantInvitationServiceImpl.completeAcceptance` 调 `userDao.save` 时真实 PostgreSQL `DuplicateKeyException`（`uk_user_email`）。失败事务已回滚且邀请仍 `PENDING`，持久化未出现重复成员，但接口泄漏通用异常而非明确、可判定的邀请冲突。
- **修复前真实缺陷二（两人、同租户、各一份邀请并发）**：两个不同合成账号并发接受同一等待首管企业的各一份合法邀请，一次业务 `0`/`ACCEPTED`，另一次业务 `1`/“系统异常,请联系管理员”；应用日志为 `ActivateStep.findBootstrapMember` 抛出 `IllegalStateException: Invalid initial tenant member links`。两者都在锁前看到 `WAITING_BOOTSTRAP` 并进入首管写入，失败方整体回滚；数据库仍只有一个已接受邀请和一个 `TENANT_BOOTSTRAP` 关联，但并发输家返回通用异常。
- **最小修复**：`TenantInvitationServiceImpl.completeAcceptance` 先以现有 `TenantDao.getByIdForUpdate` 锁定目标租户行，再用现有 `PersonUserDao.getByPersonAndTenantForUpdate` 作 current-read；无论是否已有 ACTIVE/历史关联，均在消费邀请或创建成员前以 `invalidInvitation` 拒绝。首管判定改用锁后读到的租户状态，第二个不同候选人在首个事务提交后看到 `ACTIVE`，以普通 `INVITE` 正常加入而不是再次执行首管开通。新增两个回归测试覆盖“等租户锁期间成员已由并发请求提交，必须重验且无任何写入”和“锁后已激活时第二候选人按 `INVITE` 接受且不重跑 provisioning”。`TenantInvitationServiceTest` 25 tests 通过；`TenantInvitationServiceTest`、`TenantInvitationControllerTest`、`TenantProvisioningServiceTest`、`TenantProvisionStepsTest`、`PersonUserDaoAssociationTest` 聚焦执行共 43 tests、0 failures/errors/skipped、`BUILD SUCCESS`。未修改表结构或错误码体系。
- **修复后真实复验（同人双邀请并发）**：同一 `ACCOUNT_ONLY` 合成账号并发争抢同一等待首管企业的两份邀请，结果恰一次 HTTP 200/业务 `0`/`ACCEPTED`，另一次 HTTP 200/当时构建业务 `auth.19001`/“邀请无效或已失效”，不再出现业务 `1` 或通用系统异常。隔离库复核：该租户 `ACTIVE/ACTIVE`、邀请 `ACCEPTED=1`/`PENDING=1`、仅 1 个 ACTIVE `TENANT_BOOTSTRAP` 关联和 1 个成员、11/11 provisioning 步骤 `SUCCESS`、无 error_code。后续已改为专用 `auth.19032`，见 §0.4.4；本节记录的是旧构建观察，不代表新码已做真实并发复验。
- **修复后真实复验（不同候选人并发）**：平台为该等待首管企业分别邀请两个不同的已验证合成账号后，两账号并发接受。两者均 HTTP 200/业务 `0`/`ACCEPTED`；隔离库为 2 个不同账号各 1 个 ACTIVE 关联、恰 1 个来源 `TENANT_BOOTSTRAP` 和 1 个来源 `INVITE`、每人各 1 个角色授权和 1 个组织授权、11/11 provisioning 步骤 `SUCCESS`、无 error_code，企业 `ACTIVE/ACTIVE`。这是平台显式签发两份不同候选人邀请后的串行化结果：唯一首管开通身份只有一个，不是对第二份有效邀请的隐式撤销。
- **修复后真实复验（同令牌并发）**：对已激活租户尚未消费的一份合法邀请，由匹配的 `ACCOUNT_ONLY` 账号并发提交两次同一令牌，恰一次业务 `0`/`ACCEPTED`，另一次在当时构建上业务 `auth.19001`/“邀请无效或已失效”；隔离库该企业仍为 2 个不同成员（`TENANT_BOOTSTRAP` 与 `INVITE` 各一）、邀请无额外重复、11/11 步骤成功。此场景同时验证了修复后的行锁不会允许同一邀请被重复消费。后续已改为专用 `auth.19013`，见 §0.4.4；尚未按新码重跑真实并发。

#### 0.4.4 邀请接受错误契约与成员冲突（2026-12-22）

- **已实现**：`TenantInvitationServiceImpl` 的邀请无效/缺失/过期/已消费路径统一返回 `TenantErrorInfo.TENANT_INVITATION_INVALID`（`auth.19013`，中英词条已有）；不再以 `auth.19001`（未指定租户）和硬编码中文掩盖真实原因。同一全局账号在目标企业已有 `person_user` 成员关联时（接受前预检、旧 `/accept` 预检，以及等待租户 `FOR UPDATE` 锁后 current-read 重验发现的并发关联）返回新增 `TenantErrorInfo.TENANT_INVITATION_CONFLICT`（`auth.19032`），不消费邀请、不合并角色、不改绑或删除成员数据。邀请创建缺少邮箱/手机号、旧 `/accept` 缺少用户名/密码等请求参数问题返回新增 `TenantErrorInfo.TENANT_INVITATION_PARAM_INVALID`（`auth.19033`），不再返回“未指定租户”。新增 `auth.19032`/`auth.19033` 中英文词条并修正 `AuthErrorInfo.auth.10036`、`TenantErrorInfo.auth.19030/19031` 的枚举行尾注释与既有中文词条不一致，使 `scripts/i18n-check.sh` 的 G1 恢复通过。
- **自动化**：`PATH="$HOME/.nvm/versions/node/v26.15.0/bin:$PATH" mvn -o -B -pl nebula-auth/nebula-auth-core -am test -Dtest=TenantInvitationServiceTest -Dsurefire.failIfNoSpecifiedTests=false` → 27 tests、0 failures、0 errors、0 skipped，BUILD SUCCESS（`/tmp/nebula-invitation-conflict-focused.log`）；新增/加强用例覆盖已吊销邀请返回 `auth.19013`、既有 active 关联预检、`FOR UPDATE` 锁后并发关联重验，以及旧 `/accept` 既有成员冲突均返回 `auth.19032`；邀请创建缺联系方式返回 `auth.19033`。全仓 `PATH="$HOME/.nvm/versions/node/v26.15.0/bin:$PATH" mvn -o -B clean test` → reactor 80 个项目 `BUILD SUCCESS`；聚合 332 份 Surefire XML、56 个有测试模块、**2,434 tests、0 failures、0 errors、0 skipped**（`/tmp/nebula-invitation-full-mvn-clean.log`）。Node22 `bash scripts/quality-check.sh` 退出码 0，`quality-report.json` 的 `java`、`web-eslint`、`mobile-eslint` 均为 `passed`（`/tmp/nebula-invitation-quality-final.log`）；`bash scripts/i18n-check.sh` 退出码 0，G1-G4 全通过（`/tmp/nebula-invitation-i18n-check.log`）；`git diff --check` 退出码 0、无输出（`/tmp/nebula-invitation-diff-check.log`）。本轮未改 Web/Mobile 源码，未重跑其专项测试；上一轮 OIDC 的 Web/SDK/Mobile 结果仍只对应当时代码快照。
- **未验证/边界**：尚无用新错误码重新打包应用并对隔离 PostgreSQL 执行真实双邀请/同令牌并发的请求级复验；既有 §0.4.2 真实并发证据属旧构建（当时返回 `auth.19001`），不能当作新码证据。Web/Mobile 当前主要展示服务端错误文案，未为 `auth.19032` 增加专用恢复页面；真实 SMTP/OTP、MySQL 行锁、多实例与完整发布验收仍未执行。`auth.19032` 只表示当前已认证全局账号已是本企业成员，不表示企业归属冲突已自动解决。
- **门禁结果**：全仓 `PATH="$HOME/.nvm/versions/node/v26.15.0/bin:$PATH" mvn -o -B test` → 79 个 reactor 项目 `BUILD SUCCESS`，329 份 Surefire XML 合计 **2,389 tests、0 failures/errors/skipped**（较上轮 +2 回归）；根 `PATH="$HOME/.nvm/versions/node/v22.23.1/bin:$PATH" bash scripts/quality-check.sh` → Java/Web ESLint/Mobile ESLint 均 passed、退出码 0；`git diff --check` 退出码 0。日志 `/tmp/nebula-invitation-full-mvn.log`、`/tmp/nebula-invitation-quality.log`。
- **边界**：这是**单实例、真实 PostgreSQL、共享同一隔离 Redis DB15**下的邀请接受并发，不是多实例/跨实例锁验收；未运行 MySQL 行锁或双库并发，不能由 PostgreSQL 结果推定 MySQL REPEATABLE READ 下的当前读行为。合成账号的邮箱验证、成员撤回复用了 SQL 夹具；邮件 provider 关闭，真实 SMTP/OTP 未验收。ACC-07 的关联票据共享 Redis 原子消费/多租户并发不在本次场景内；隔离库保留合成企业/邀请供复核，该次原 `nebula_multitenant` 库未操作（其后授权重建见 §0.5），Redis 仅清空 DB15。

#### 0.4.5 旧邀请入口停止隐式创建 Person（2026-12-22）

- **实现**：`TenantInvitationServiceImpl.accept`（旧 `/api/auth/invitations/accept`）不再调用 `DirectoryPersonService.createPasswordPerson`；用户名/密码找不到既有全局 `auth_person` 时返回新增 `TenantErrorInfo.TENANT_INVITATION_GLOBAL_ACCOUNT_REQUIRED`（`auth.19034`，中英词条），不消费邀请、不写 `auth_tenant_user`/`auth_person_user`/角色组织关联，也不保存 Person。已存在、ACTIVE、已完成全局凭证且密码匹配的既有 Person 仍需已验证邮箱或手机号匹配邀请，可继续走旧兼容接受并建立 `INVITE` 成员关联；新 `accept-for-person` 路径不变。
- **聚焦自动化**：`PATH="$HOME/.nvm/versions/node/v26.15.0/bin:$PATH" mvn -o -B -pl nebula-auth/nebula-auth-core -am test -Dtest=TenantInvitationServiceTest -Dsurefire.failIfNoSpecifiedTests=false` → **28 tests、0 failures/errors/skipped、BUILD SUCCESS**（`/tmp/nebula-legacy-invitation-focused.log`）；包含旧入口无全局账号拒绝且零写入、旧入口既有全局账号接受且不新建 Person、错误密码不回退建号。
- **全仓与 Web**：`PATH="$HOME/.nvm/versions/node/v26.15.0/bin:$PATH" mvn -o -B clean test` → 80 个 reactor 项目 `BUILD SUCCESS`；聚合 332 份 Surefire XML、56 个有测试模块、**2,437 tests、0 failures、0 errors、0 skipped**（`/tmp/nebula-legacy-invitation-full-mvn-clean.log`，已确认包含本轮新增的 2 个旧入口测试与 2 个 OIDC 发现测试）。Node22 `pnpm --dir web test` → 144 个测试文件、**1,194 tests 全部通过**（`/tmp/nebula-legacy-invitation-web-full.log`）；`LoginServiceImplTest` 66 tests、`TenantInvitationServiceTest` 28 tests 均在本次全仓报告中。
- **门禁结果**：Node22 根 `bash scripts/quality-check.sh` → `java: passed`、`web-eslint: passed`、`mobile-eslint: passed`，退出码 0（`/tmp/nebula-legacy-invitation-quality.log`）；`bash scripts/i18n-check.sh` → G1–G4 全通过（321 枚举常量、14 bundle、325 词条；`/tmp/nebula-legacy-invitation-i18n-check.log`）；`pnpm --dir web typecheck` → 退出码 0（`/tmp/nebula-legacy-invitation-web-typecheck.log`）；`git diff --check` → 退出码 0（`/tmp/nebula-legacy-invitation-diff-check.log`）。本轮未改 Mobile 源码，不重跑 Mobile 专项测试。
- **未验证边界**：未重新打包应用或对隔离 PostgreSQL 重跑真实请求级旧入口验证；此变更只证明单测、全仓单测/Mockito 与 Web 组件层。真实 SMTP/OTP、MySQL/PostgreSQL 双库、旧 API 客户端迁移和发布验收仍未执行；旧兼容接受仍使用用户名/密码，产品上应引导使用 `accept-for-person`。
- **后续重验（当前构建，隔离 PostgreSQL + Redis DB15）**：以当前工作树构建的 `nebula-app-runner/target/nebula.jar` 只连接隔离 `nebula_multitenant_it` 与 Redis DB15、端口 18080 启动（命令行覆盖 URL/DB，OAuth/邮件关闭、调度定义同步关闭）；在隔离库临时插入一次性合成 `PENDING` 邀请夹具后，以真实 `POST /api/auth/invitations/accept` 携带该合成企业代码和**不存在的全局用户名**请求，响应 HTTP 200 且 `code=auth.19034`。复核该邀请仍为 `PENDING`、`accepted_at=NULL`，对应用户名 Person 数为 0；随后按主键删除该夹具并清理令牌临时文件。同期 `GET /api/frontend/init` 的 `loginConfig` 返回本轮新增的 `enterpriseGithubEnabled=false`、`enterpriseWechatWebEnabled=false`（当前隔离启动关闭 OAuth），确认字段在真实应用可序列化。结束时停止隔离应用并将 Redis DB15 从 DBSIZE=104 清空为 0；该次未触碰 `nebula_multitenant` 原库、Redis DB0 或旧进程 4630（随后目标库经授权清空并全新初始化，见 §0.5）。该证据为单实例/合成夹具的真实 HTTP 回归，不等同真实 SMTP/OTP、真实 OAuth/IdP 或浏览器端到端验收。

#### 0.4.6 企业 OIDC 匿名显式企业代码发现/选择（2026-12-22）

- **实现核对**：`LoginServiceImpl.getAuthConfig(tenantCode)` 由 `/api/frontend/init` 的初始化聚合链调用，经 `TenantResolver.resolveLoginTarget(requestTenantId, tenantCode)` 解析后，仅在 `TenantContext.runAs(resolvedTenant.getId())` 内填充配置。`oidcEnabled` 只由该目标企业的 `auth_tenant_oauth2_provider` 完整启用配置、系统 OAuth2/OIDC 开关和 provider 注册共同决定，平台、空上下文或其它企业配置不提供回退。Web 登录页在裸域应用显式企业代码后重新请求 `/api/frontend/init`（携带租户码），并按 `loginConfig.oidcEnabled` 展示企业 OIDC 按钮，进入 `scope=ENTERPRISE` 的 prepare 流程。
- **新增回归**：`LoginServiceImplTest` 新增匿名无环境租户、显式 `tenantCode=acme` 时返回目标企业 `oidcEnabled=true` 且不遗留 `TenantContext` 的用例，以及目标企业配置缺失时不得读取其它企业或平台配置的用例（该类当时 **66 tests**，含后续企业 OAuth 用例现为 **70 tests**）。Web `web/src/pages/login/index.test.tsx` 新增裸域输入企业代码后展示「企业 OIDC」并携带解析后的 `tenantCode` 发起 `ENTERPRISE` prepare 的用例（该文件当时 **61 tests**，含后续企业 OAuth 用例现为 **63 tests**；整套 **1,198 tests** 通过）。
- **未验证边界**：这是服务/控制器配置回归与 Web 组件回归，不是真实 HTTP mock IdP、真实 IdP、浏览器端到端或隔离 PostgreSQL/Redis OIDC 端到端。企业 GitHub/微信 OAuth 的独立 Web 入口与后端企业作用域流程见 §0.4.7；它们同样只有自动化证据，无真实 OAuth 提供商或浏览器 E2E。OIDC 的真实 discovery/JWKS/签名回调、多实例和发布验收仍未执行，OAUTH-10/19 不因此整体通过。

#### 0.4.7 企业 GitHub/微信 OAuth 登录入口与认证配置发现（2026-12-22）

- **实现范围**：企业 GitHub/微信 Web 登录的企业作用域后端链路已有实现：`TenantOAuth2ProviderServiceImpl` 允许企业拥有 `github`/`wechat` 的 `WEB` 配置（微信另有 `MINI`），`TenantOAuth2ProviderConfigResolver.resolveOwned` 按目标企业解析自有配置；`LoginServiceImpl.prepareOAuth2Web` 接受显式 `scope=ENTERPRISE` 并读取目标企业配置，`OAuth2LoginServiceImpl.loginVerified` 处理企业外部身份绑定/成员创建。本轮补齐认证初始化的企业入口发现：`AuthInitDto`、`AuthInitResp`、`FrontendLoginConfigResp` 新增 `enterpriseGithubEnabled`/`enterpriseWechatWebEnabled`，SDK 类型同步镜像；`populateAuthConfig` 仅在当前非平台企业上下文且 OAuth2 总开关开启时，要求对应系统开关、provider 注册器与目标企业自有 `WEB` 配置完整可用才返回 true，不回退平台配置，`PLATFORM` 作用域始终为 false。Web 登录页新增独立的「企业 GitHub」「企业微信扫码」入口，分别以 `scope=ENTERPRISE` 调用 `prepareGitHubRedirect` 与 `prepareWechatWebRedirect`，携带当前目标企业；平台 GitHub/微信按钮行为不变。入口开关不包含任何凭据，仅下发布尔值。
- **聚焦自动化**：`LoginServiceImplTest` 新增两个企业 prepare/callback 作用域回归（显式企业代码解析目标企业、读取 tenant-owned 配置、断言 `Source.scope=ENTERPRISE`/owner/target/requestTenantId 与 `loginVerified` 参数）及两个认证配置发现回归（完整企业配置才为 true；平台作用域不对外宣传企业入口），该测试类共 **70 tests、0 failures/errors**。Web `auth-methods.test.ts`、`oauth-redirect.test.ts`、`wechat-web-panel.test.tsx`、`index.test.tsx` 聚焦运行 **92 tests、0 failures**（其中 `index.test.tsx` 63 tests、`wechat-web-panel.test.tsx` 6 tests、`auth-methods.test.ts` 15 tests），覆盖企业 GitHub 直跳 `ENTERPRISE`、企业微信面板 `ENTERPRISE` 与平台入口不混用。
- **全仓与门禁**：`PATH="$HOME/.nvm/versions/node/v26.15.0/bin:$PATH" mvn -o -B clean test` → 80 个 reactor 项目 `BUILD SUCCESS`，聚合 332 份 Surefire XML、56 个有测试模块、**2,441 tests、0 failures、0 errors、0 skipped**（`/tmp/nebula-enterprise-oauth-full-mvn.log`）；Node22 `pnpm --dir web test` → 144 个测试文件、**1,198 tests 全部通过**（`/tmp/nebula-enterprise-oauth-web-full.log`）；`pnpm --dir web typecheck`、SDK `test`（18 tests）与 `typecheck`、Mobile `typecheck` 与 `test`（216 tests）均通过；Node22 根 `bash scripts/quality-check.sh` → `java: passed`、`web-eslint: passed`、`mobile-eslint: passed`（`/tmp/nebula-enterprise-oauth-quality.log`）；`bash scripts/i18n-check.sh` 全通过（`/tmp/nebula-enterprise-oauth-i18n-check.log`）；`git diff --check` 无输出（`/tmp/nebula-enterprise-oauth-diff-check.log`）。本轮未改协议适配器、真实 Provider 网络或数据库层，未重跑隔离应用。
- **未验证/不得误报**：没有真实 OAuth 外部网络、第三方测试应用、真实 IdP、隔离 PostgreSQL/Redis 或浏览器端到端企业 GitHub/微信登录记录；上述为 Mockito 服务测试与 Web 组件测试。未验证真实 GitHub/微信授权页、回调、用户信息查询、邀请/自助入驻策略、绑定撤销和并发幂等；企业 OAuth 相关矩阵项（如 OAUTH-04/05 等）不能整体标为通过。企业入口仅在目标企业已有完整启用配置且对应系统开关开启时出现；未新增第三方回调端点或绕过现有企业作用域配置解析。

#### 0.4.3 企业 OIDC 自动化验证（2026-12-22）

- **已实现范围**：新增 `nebula-auth-oauth2-provider-oidc`（providerId `oidc`，仅 `WEB`）与 `OidcProviderConfig` 严格 JSON（仅 `issuer`、`allowedGroups`、`allowedAlgorithms`、`tokenAuthMethod`）。授权使用 PKCE/nonce，发现文档 issuer 与登记 issuer 精确匹配；ID Token 校验 issuer/audience/expiry/nonce 与 JWKS 签名，支持一次 JWKS 轮换刷新，配置 UserInfo 时要求其主体与 ID Token 一致；算法默认 `RS256`/`ES256` 且拒绝 `none`/HMAC/未登记算法，token 认证仅 basic/post。`allowedGroups` 从已验证声明取组，仅作准入，不映射角色/管理权限，不保存 Provider access token 作为 Nebula 会话。回调只使用登记的 `/api/auth/oidc/callback` 与 state 中的配置 ID/版本/客户端/回跳/租户/租约来源。
- **作用域与入口**：企业 OIDC 只解析目标企业自己已启用的配置；`scope=PLATFORM` 在配置解析前返回 `OAUTH2_CLIENT_NOT_FOUND`，平台作用域和空上下文不展示入口。`login.oauth2.provider.oidc.enabled`（默认 `false`）与 `login.oauth2.enabled` 均须开启，且当前真实企业有完整启用的 OIDC 配置时，`/api/frontend/init` 的 `loginConfig.oidcEnabled` 才为 `true`；无配置时隐藏入口并新增回归验证。匿名 OIDC prepare/status/callback 路径已登记到 `AuthProperties` 固定名单与 `TenantContextFilter` 的 `OPTIONAL_HOST_TENANT_PATHS`（企业 Host 仍锁定租户，裸域留空由显式目标决定，回调仍要求 state 与请求租户匹配）。
- **首次入驻边界**：企业 OIDC 回调用通用 `OAuth2LoginServiceImpl.loginVerified`；已有绑定仍校验成员、Person 与绑定状态。首次主体只有配置 `selfRegistrationAllowed=true` 才创建无角色最小企业成员与绑定，否则返回未在企业内；不按邮箱域赋权，不把目录组映射为角色，不自动创建全局管理员。该路径是服务层/模拟证据，未做真实 IdP 登录或完整 UI 入驻验收。
- **后端自动化结果**：`PATH="$HOME/.nvm/versions/node/v26.15.0/bin:$PATH" mvn -o -B clean test` → reactor 80 个项目（较上轮新增 OIDC 模块）`BUILD SUCCESS`；332 份 Surefire XML 合计 **2,432 tests、0 failures、0 errors、0 skipped**，日志 `/tmp/nebula-oidc-full-mvn-clean.log`。其中 OIDC 协议模块 20 项（`OidcOAuth2ProviderClientTest` 18、`OidcOAuth2AutoConfigurationTest` 2）；认证/OIDC 聚焦测试还包括 `OidcRedirectControllerTest`、`TenantOAuth2ProviderServiceImplTest`、`LoginServiceImplTest`（64，含平台拒绝和缺失企业配置不展示入口）、`AuthPropertiesTest`、`TenantContextFilterTest`、`GeneralConfigControllerTest`、`SystemParamServiceImplTest`、`ExternalIdentityKeyTest` 等。测试覆盖签发前状态消费、issuer/aud/nonce/过期/算法/UserInfo 主体不一致拒绝、准入组拒绝、Provider 错误不回显响应体、配置严格解析与平台作用域拒绝。`AuthInitDto/AuthInitResp/FrontendLoginConfigResp` 的 `oidcEnabled` 逐字段严格映射经统一质量检查发现并补齐，SDK `FrontendLoginConfigResp` 类型也已镜像；干净全量测试覆盖编译通过。
- **Web/质量结果**：Node22 Web `npm run typecheck` 退出码 0（`/tmp/nebula-oidc-web-typecheck-final.log`）；全量 `npm test` → **144 个测试文件、1,193 tests 全部通过**（`/tmp/nebula-oidc-web-full-tests-final.log`）；`npm run lint:check` 退出码 0（`/tmp/nebula-oidc-web-lint-final.log`）。Web 新增/扩展覆盖企业 OIDC 方法展示、prepare 固定 `ENTERPRISE` 与 `tenantCode`、轮询票据保存、OIDC 回调页 provider 状态调用与令牌承接、OAuth provider 表单 OIDC 选项/严格 JSON 校验、路由注册。SDK `npm run typecheck` 退出码 0、测试 18/18 通过；Mobile `npm run typecheck` 退出码 0、测试 216/216 通过（日志 `/tmp/nebula-oidc-sdk-typecheck.log`、`/tmp/nebula-oidc-sdk-test.log`、`/tmp/nebula-oidc-mobile-typecheck.log`、`/tmp/nebula-oidc-mobile-test.log`）。根 Node22 `bash scripts/quality-check.sh` 退出码 0，`quality-report.json` 中 `java`、`web-eslint`、`mobile-eslint` 均为 `passed`（`/tmp/nebula-oidc-quality-final.log`）；`git diff --check` 退出码 0、无输出（`/tmp/nebula-oidc-diff-check.log`）。
- **未验证/不得误报**：没有真实 HTTP mock IdP、真实 IdP 或隔离 PostgreSQL/Redis 的 OIDC 端到端登录；协议测试使用可控传输夹具。OAUTH-10、OAUTH-19 需要真实协议夹具/集成层验收，当前只能报告本节的自动化子集，不能整项标 PASS。未验证真实 discovery/JWKS 网络行为、时钟偏差边界之外的 IdP 差异、组同步撤销、已有会话续期窗口、移动端 OIDC、跨实例 OAuth state 或可信 Gateway/Host 下的回调链路。`allowedGroups` 仅准入，未实现目录同步/角色映射；企业登录页无匿名 Provider discovery/选择，OIDC `PLATFORM` 明确不支持。

### 0.5 授权清空目标库并全新初始化（2026-12-22）

- **授权与目标核实**：用户明确选择“授权清空 `nebula_multitenant` 并全新初始化”。破坏性操作前只读确认 `current_database()=nebula_multitenant`、`current_user=postgres`、`current_schema=public`，仅 `public` 一个业务 schema，65 张表、731 列。原库未做升级迁移；本次是在授权下重建空库。未停止用户旧进程，未触碰无关库/隔离库的业务数据，未读取或清空 Redis DB0；应用验收仍只用 Redis DB15。
- **清空与初始化**：在目标库执行 `DROP SCHEMA public CASCADE; CREATE SCHEMA public; GRANT ALL ON SCHEMA public TO PUBLIC;`，随后按仓库 `docs/sql/README.md` 的顺序逐文件执行 `docs/sql/init/postgresql/01-init-structure.sql`、`02-init-data.sql`、`03-init-structure-quartz.sql`。每个脚本在单个 PostgreSQL 事务中通过 JDBC 执行（UTF-8、任何 SQL 失败即回滚/终止），三份脚本均成功。初始化后 `public` 65 表、731 列；表名哈希 `f9a5fee4349ef3bef9fed25d0f48a63b`、列哈希 `6dfe262219e3fff964df645f72ce4367`，与隔离 `nebula_multitenant_it` 当前初始化结构一致。
- **首次启动与种子状态**：用当前工作树可执行包，仅连接 `nebula_multitenant` 与 Redis DB15、端口 18080，显式关闭邮箱 provider、企业 GitHub/微信 provider 和调度定义同步，不设置引导密码。日志确认 `Started NebulaAppApplication`、`默认租户校验通过`、`权限登记对账通过`；首次启动无 Redis 旧缓存时 `PlatformParamInitializer` 输出 `平台参数行播种完成: created=50`（平台 `tenant_id='0'` 参数 50，默认租户复制参数 0）。最终种子为 tenants=1、persons=2（`superadmin`、`admin`）、auth_person_user=1（默认企业 admin 的 `ADMIN`/`PENDING` 关联）、invitations=0、menus=64；**activated_persons=0、persons_with_password=0**，符合无共享默认密码的种子设计。真实 `GET /api/frontend/init`（`X-Tenant-Code: default`）返回 HTTP 200/`code=0`，本轮企业 OAuth 字段为 `false`；对未激活 `superadmin`/`admin` 的真实登录尝试均返回 HTTP 200/`auth.10004` 且无 access token。
- **受控 bootstrap 验证与恢复初始种子**：在上述已初始化库上临时注入两个互不相同、一次性随机强密码到 `NEBULA_AUTH_BOOTSTRAP_SUPERADMIN_PASSWORD` / `NEBULA_AUTH_BOOTSTRAP_ADMIN_PASSWORD` 后启动应用，仅日志记录两个环境变量的 `SeedAdminBootstrapRunner` 成功计数，不记录口令。真实 HTTP：`POST /api/auth/platform-login`（`superadmin`）→ HTTP 200/`code=0`、有 access token，`GET /api/auth/current-user` → `sessionType=PLATFORM`、`authenticationScope=PLATFORM`、`platformAdmin=true`；`POST /api/auth/unified-login`（`admin`、`tenantCode=default`）→ HTTP 200/`code=0`、`flowStatus=SESSION`、有 access token，`current-user` → `sessionType=TENANT`、`authenticationScope=GLOBAL`、`tenantCode=default`、角色 1、组织 1。验证后停止应用，**再次**对目标库执行上述清空 + 三份 init SQL，并在不带 bootstrap 环境变量的情况下重启应用，重新播种平台参数，恢复“标准种子、无任何已设密或已激活凭证”的最终状态。该次引导验证没有留下可用凭据。
- **最终状态与缓存前置**：最终库为 `nebula_multitenant` / `public`、65 表 731 列（表/列哈希同上）、tenants=1、persons=2、auth_person_user=1、activated_persons=0、persons_with_password=0、sys_param=50（全部平台行）、invitations=0、menus=64、Quartz 作业/触发器=0；应用已停止，18080 无监听，隔离 Redis DB15验收后已清空到 0。**重要：**首次验证时发现 Redis DB15 中上一次运行留下的参数缓存会让 `PlatformParamInitializer` 误判参数已存在而跳过，导致新库 `sys_param=0`；停止应用、清空 DB15、重启后正确创建 50 行。因此重建库后必须同步清理/失效其对应缓存命名空间，不能只清数据库。Redis DB0 未被授权清空、本轮未读取或修改；若随后用默认 `local-tenant` 运行，必须先获额外授权并清理 DB0 的旧缓存，否则可能复用旧库缓存数据。
- **结论与边界**：这补上了 PostgreSQL 单实例空库初始化、首次启动播种、默认种子无默认密码、受控超级管理员/默认企业首管 bootstrap 以及真实 HTTP 登录身份验证的证据；未创建或改动 MySQL，未做生产/存量迁移，未做多实例并发、真实 SMTP/OTP/OAuth/IdP、Gateway/可信 Host、浏览器/移动端 E2E。DB-01 的 MySQL 侧及“双库均通过”仍为 NOT RUN，不能据本节将其标为整体 PASS。

## 1. 测试分层与数据

| 层 | 执行方式 | 不可替代的断言 |
| --- | --- | --- |
| U：单元 | JUnit/Mockito、TS `node:test`，Provider 响应固定夹具，使用可控时间与并发同步点。 | 解析、状态机、候选过滤、OTP 和绑定决定、票据/客户端状态。不要用任意 `sleep` 代替并发协调。 |
| I：集成 | Spring Controller/Filter/Mapper/Redis 等集成；本地虚拟 OAuth/OIDC IdP 或协议夹具；使用独立数据库写入真实事务。 | HTTP 契约、两个 SQL 方言的约束、真实提交回滚、会话刷新/撤销、网关租户传输、并发幂等。H2 或 mock DAO 不替代 SQL 方言验证。 |
| UI：客户端 | Web/Control Vitest + Testing Library；移动/SDK `node:test`；新增或扩展 Playwright 登录路径（现有配置不代表已覆盖）。 | 表单和路由、结果分支、用户选择、接口请求、存储、刷新与提示、嵌入适配。 |
| E：端到端验收 | 独立测试环境，真实代理和 Web/Control，使用授权的服务商测试 App/租户以及实际目标设备。 | 域名/企业代码、跨子域交接、登录后业务访问、控制面隔离、实际 Provider/原生回调。CI 不访问真实 OAuth 服务或保存真实账号信息。 |

### 1.1 固定夹具

- 租户：`default`、启用的 `acme`（A）和 `beta`（B）、已停用 C、开通中 D、仅启用部分登录方式的 E。A/B 品牌、企业代码、昵称、角色、组织、工作联系方式均不同；加一组相同手机号/邮箱的工作联系方式，验证不会影响全局标识。
- 身份：`P0`（无成员）、`PA`（仅 A）、`PAB`（A/B）、`PD`（全局禁用）、`PP`（A 待审批）、`PR`（A 已撤销）、`PU`（A 成员禁用但 B 正常）、`PX`（A 企业 SSO 自开、未激活全局凭证）、平台超管、A 首管和 A 普通成员。至少一人同时有密码、已验证手机、已验证邮箱和平台 OAuth；另备 OAuth-only、无密码、未验证联系方式、无成员但有到期邀请等数据。
- Provider：平台 GitHub、平台微信 Web、独立微信小程序；A/B 独立 OAuth/OIDC 配置、不同 Issuer 返回相同 `sub`；同一 Issuer/来源分别在平台与企业作用域配置（使用允许的测试设置）；两个微信 AppID 下可模拟同 `openid` 值。至少一配置关闭、一个租户关首次自助入驻、一个租户开启。
- 会话：无会话、`ACCOUNT_ONLY`、全局认证后的 A/B 会话、仅企业 OAuth 的 A 会话、`PLATFORM` 控制平面会话；快过期的 OTP/state/选择/认领票据和已消费票据。测试会话记录应明确验证 `personId`、`tenantId`、`userId`、认证范围与 Provider 来源（适用时）。
- 套件：多租户正常、单租户固定 `default`；MySQL、PostgreSQL 各从空库加载；单实例缓存与 Redis 多实例各跑关键用例；Web 走 `localhost:5173/login`、A/B 企业域、真实网关。用例间独立重置，异步事件以提交后的可观测状态断言。

## 2. 租户目标与全局凭证

| ID | 前置与操作 | 验收断言 | 层 |
| --- | --- | --- | --- |
| RES-01 | 多租户裸域打开 `/login`，浏览器无 Cookie/缓存。 | 不经企业门禁，不跳 `/login/unified`；公开配置请求成功；表单可直接提交，无预设代码或默认企业身份。 | I/UI/E |
| RES-02 | 多租户裸域存在用户上次 A、品牌默认租户，清空输入后重新登录。 | 匿名提交、发送验证码、平台 OAuth 准备请求不携带隐式企业；三处后端均按未指定处理。 | I/UI |
| RES-03 | 裸域填 A（含首尾空格、允许的大小写变形），由真实网关转发且自定义头不保留。 | 明确公共输入到达服务端、规范化为 A；登录方法/OTP/回调都用同目标；业务租户和网关身份头仍独立。 | U/I/E |
| RES-04 | 裸域显式输入不存在、停用、开通中或格式不合规企业代码。 | 按统一公开错误处理；不退回裸域选择或默认企业，不发验证码、不开始企业授权、不建号。输入改为空才允许裸域流程。 | I/UI |
| RES-05 | A 企业域打开表单，并分别提交无代码、相同 A、冲突 B；通过可信代理检查。 | A 锁定；无代码/一致代码只进 A；冲突拒绝，不进入 B。错误的 Host 映射或未信任的代理来源不能选中其他租户。 | I/UI/E |
| RES-06 | 单租户：无代码、默认代码、其他代码分别登录。 | 使用 `auth_person` 和默认企业成员；不展示选择入口；无默认成员不能进业务；冲突代码失败。 | I/UI/E |
| RES-07 | 选择 A 后在客户端改成 B，A 的匿名配置响应晚到。 | 方法、品牌、验证码状态和请求目标以当前 B 为准；A 的未完成事务不能产生 B 会话。 | I/UI |
| AUTH-01 | `PAB` 用全局用户名和正确密码，分别在 A/B 登录。 | 同一 `personId`，A/B 的成员 ID、角色、昵称各自不同；不查询成员凭据。 | U/I/E |
| AUTH-02 | 输入与全局账号不同的旧本地用户名，或以租户工作邮箱/手机登录；区分错误密码、未知用户名、全局禁用。 | 一律不能认证；错误凭据无租户候选/个人资料；禁用账号在所有入口失败。旧 API 也不查成员凭据。 | I/E |
| AUTH-03 | 已验证手机号、已验证邮箱各执行发送→正确 OTP；覆盖裸域和 A 锁定。 | 只按 `auth_person` 的已验证联系方式匹配；正确签发目标范围；没有手机号/邮箱 + 密码的隐式分支。 | U/I/UI |
| AUTH-04 | 未验证/未知联系人，错误、过期、重复使用的 OTP；超出频率，或发送服务失败。 | 不能登录或隐式注册；遵循公开错误/提示与频控契约；无验证码值、联系方式明文泄露；并发校验最多核销一次。 | I/UI |
| AUTH-05 | 获取 A、登录用途 OTP 后切换 B、修改标识或改作绑定/找回；请求中的企业重复字段不一致。 | 不跨目标、标识、用途或通道复用；提示重新获取，不更改身份或成员状态。 | U/I/UI |
| AUTH-06 | E 禁用某方式。`PAB` 等包含可用、不允许方式的混合成员，分别从显式目标和裸域登录。 | 显式目标拒绝；裸域候选按本次方法过滤，不通过先裸域登录绕入 E；已有其它有效候选正常。 | U/I |
| AUTH-07 | 在已认证 A 会话中调用业务接口，额外带 B Host/企业代码/头。 | 按会话固定在 A 或按入口不匹配拒绝；永不使用 B 数据和角色。匿名输入与已认证授权层分离。 | I/E |
| AUTH-08 | 走受支持的注册、成员邀请和首管入口建立账号，再用密码/OTP 登录单、多租户。 | 所有渠道均写相同全局账号模型；OTP 未验证不记为已验证；不产生无 `personId` 的有效成员。 | I/E |

## 3. 登录结果、会话与控制平面

| ID | 前置与操作 | 验收断言 | 层 |
| --- | --- | --- | --- |
| SESSION-01 | 裸域成功认证 `P0`，再认证 `PA`、`PAB`。 | 分别得到受限个人会话、A 会话、A/B 候选及一张选择票；在选企业前无业务会话；匿名响应无候选列表。 | U/I/UI/E |
| SESSION-02 | 裸域认证仅有待审批、已撤销、成员禁用、企业停用/开通中关系的用户；再加一个有效关系。 | 不可用关系不会进入候选；分别落到个人会话或唯一可用企业，不创建替代关系。 | U/I |
| SESSION-03 | `PAB` 经 A 显式登录，但 A 无有效成员而 B 有；相反情况对照。 | 不列出 B、不发 B 会话；明确当前企业无访问资格。A 符合条件时只进 A。 | I/UI/E |
| SESSION-04 | B 从 `PAB` 本次候选中兑换；测试过期/已消费票据、非本次候选及不同客户端类型；最后做两个节点并发兑换。 | 一张有效票只换一个对应会话；错端类型和非候选不消费票据。客户端类型绑定不等于同类型客户端实例绑定。真实 Redis 双节点并发仍 `NOT RUN`。 | U/I/E |
| SESSION-05 | 创建候选后、选 B 前停用 B/成员/关联，切换登录策略或禁用 Person。 | 兑换前读取新状态，不发被撤销会话；返回重新登录或明确失败。 | I |
| SESSION-06 | 分别刷新 A 的全局登录会话、企业 OAuth 会话和个人会话。 | 会话范围/认证来源不自动提升；禁止为 `ACCOUNT_ONLY` 或企业 OAuth 续出另一企业或控制面会话；会话存储只缓存允许的上下文。 | I/UI |
| SESSION-07 | 登录 A、B 后分别禁用 A 成员/关系/企业；对照全局禁用。 | A 的受保护请求/刷新按撤销语义拒绝，B 不受影响；全局禁用使所有既有业务/个人/选择状态退出或无法使用；撤销状态不靠前端遮挡。 | I/E |
| SESSION-08 | 个人会话访问本人资料、设密流程、邀请；再尝试租户业务、租户管理、控制台。 | 允许个人专用流程；拒绝业务资源、成员/角色清单、控制面；接受有效邀请后可经独立流程签发目标企业会话。 | I/UI/E |
| SESSION-09 | A 企业 OAuth 会话访问 A 业务、其它企业列表、全局账号自助、跨租户切换；做全局再认证后访问允许的账号功能。 | A 业务可用；后几类不因 `personId` 存在而授权；再认证单独记录，不能把 A 会话直接改成 B 会话。 | I/UI/E |
| SESSION-10 | 独立 Control 使用超管密码登录；尝试把业务 `TENANT`/`ACCOUNT_ONLY` 会话、企业选择票据及 OAuth/OTP 结果用于控制面，并检查退役 handoff 链接。 | 超管密码登录可用；业务会话不被接受为 `PLATFORM` 超管，选择票据/OAuth/OTP 不签发 Control 会话；旧 handoff fragment 仅清理且不触发网络兑换。Control token 访问租户数据必须拒绝。UI/API 自动化与服务端集成分别记录；可信网关、真实会话/API 隔离端到端仍须 E 验收。 | U/I/UI/E |
| SESSION-11 | 多用户/多标签页及切企业后注销，再次刷新，模拟缓存冷启动。 | 只失效本次会话或显式选择的全部会话；不从旧用户缓存恢复租户/权限；两种缓存模式结果一致。 | I/UI |

## 4. OAuth/OIDC、首次注册及企业入驻

| ID | 前置与操作 | 验收断言 | 层 |
| --- | --- | --- | --- |
| OAUTH-01 | 裸域未绑定 GitHub Web 主体首次完成授权，然后以同主体再次登录。 | 首次只创建一条非管理员 Person/全局绑定，默认无密码/无成员，进入个人账号；再次命中同 ID，不重建或覆盖用户资料。 | U/I/UI/E |
| OAUTH-02 | 平台 OAuth 以 `PAB` 分别从裸域、A 域、填写 B 开始。 | 分别进入企业选择、只进 A、只进 B。无目标的平台授权不会自动使用品牌默认或默认为企业自有配置。 | I/UI/E |
| OAUTH-03 | 指定 A，平台首次 OAuth；分别准备有效邀请、允许对应自助入驻、均无。 | 首两种按 A 策略创建一个最小权限成员；无资格只创建全局账号并给明确提示/受限会话，未创建 A/B 成员或泄漏 B。 | I/UI/E |
| OAUTH-04 | A/B 配相同类型的自建 Provider，各有独立配置，已有两企业绑定；A/B 各跑一次。 | 授权、回调、身份查询和会话使用该企业预定的配置；同一外部主体分别绑定可共存；不升级为全局 OAuth。 | I/E |
| OAUTH-05 | A 自有 Provider 首次授权，分别测试有效企业邀请、允许自动入驻、关闭自动入驻。 | 首两种只在 A 创建或使用预先授权的成员、目录关系及企业绑定；关闭时引导邀请，无半成品。不得按第三方角色直接给管理员权限。 | I/UI/E |
| OAUTH-06 | 裸域没指定租户，请求企业 OAuth；或企业配置禁用/缺失，平台配置可用。 | 拒绝企业流程；不猜企业，不静默拿平台配置发起企业授权；平台入口单独可按策略使用。 | I/UI |
| OAUTH-07 | GitHub 用户名变、稳定 ID 不变；第三方名称和既有用户名/昵称冲突。 | 仍为同一身份；不按展示名查找、不覆盖既有用户名和企业昵称。 | U/I |
| OAUTH-08 | 微信 Web/小程序使用不同 AppID，`openid` 相同；再模拟同 AppID 的 `unionid` 有/无两种响应。 | 不同 AppID 不合并；同 AppID+openid 仍命中原绑定；不以 `unionid` 作为无命名空间回退键。 | U/I/E |
| OAUTH-09 | 两个 OIDC issuer 回相同 `sub`，同 issuer 回大小写不同的 subject；对照合法同 `(iss, sub)`。 | 始终按精确键匹配；应不同的记录不被错误归并，两个数据库得到一致结果。双应用若给出不同 pairwise subject，不自动判为同一人。 | U/I |
| OAUTH-10 | 使用无效、已过期、不适用的标准库 OIDC 验证夹具；另测 Provider 返回错误或缺少稳定主体。 | 不创建/更新绑定和会话；身份来源、签发方、受众、时效、nonce 及适用的 UserInfo 主体一致性均由协议适配层验证。 | U/I |
| OAUTH-11 | 平台和企业 Provider 返回与某全局账号相同的邮箱/手机号；测试第三方标为已验证和未标两种。 | 两类都不自动接管、合并或填验证时间；企业目录记录不占用联系标识；绑定必须走独立平台证明。 | I/E |
| OAUTH-12 | 正常 prepare→callback；对照状态缺失、过期、已消费、配置/用途/客户端不匹配、取消授权。 | 成功只消费一次；其它状态无法建号或签会话；OAuth 登录、账号绑定、认领事务不混用；返回的页面提示可重新发起。 | U/I/UI |
| OAUTH-13 | 授权后、回调前禁用配置/租户，替换应用，或轮换同应用 Secret。 | 停用或身份范围变更的陈旧事务拒绝；同应用 Secret 轮换后按契约重新发起，绑定身份不变；不得错误选别的配置。 | I |
| OAUTH-14 | 微信小程序正常授权，分别用唯一已登记 AppID、未登记/不匹配/多重映射 AppID。 | 仅唯一匹配且与目标一致时接受，返回同一作用域结果；冲突有可排查的诊断且不泄漏凭证。 | I/E |
| OAUTH-15 | 同一 state 多次交付、不同合法事务同时首次使用同一主体、两个实例处理登录结果。 | 全局只一账号/绑定；入企只一成员/关联/绑定；每个登录事务只交付一次，只有一个建号/新增成员事件。 | I |
| OAUTH-16 | 在写入 Person、成员或绑定后模拟下一步失败；通知发送失败另测。 | 相应原子事务完整回滚，无幽灵账号或半条关联。提交后的通知/审计按重试策略去重，不能因重复事件再次开通。 | I |
| OAUTH-17 | 已禁用 Person、成员、绑定或已撤销成员重新授权；先停用，再启用并按规则重试。 | 停用时不以“没有可用绑定”为由重新注册/入驻；恢复后也不重复建号；明确解绑需走重新绑定而非自动注册。 | I/E |
| OAUTH-18 | 已有全局账号通过近期全局认证主动绑定；尝试绑定已属于另一个全局账号的外部身份。 | 首次显式绑定不新建 Person；冲突不转移绑定、不泄漏对方资料、不改双方权限；再次认证仍指向原所有者。 | I/UI |
| OAUTH-19 | 正常企业 OIDC 授权、授权方把成员从允许组移除；回调时与已有会话续期分别核对。 | 首次入驻和登录按明确的企业分配策略决定；不会仅凭邮箱域获得资格。已有会话遵循文档规定的本地撤销/续期窗口，不声称未实现的即时供应商同步。 | I/E |
| OAUTH-20 | 第三方临时超时、失败、网络恢复；登录二维码过期后再生成，刷新/多标签页轮询交付。 | 无部分建号，无自动改用其它身份提供方；返回可重试状态，仅有效事务交付成功。 | I/UI/E |
| OAUTH-21 | A 配置企业 Provider、B 配相同类型；A 管理员尝试编辑平台/B 配置，另覆盖停用草稿、凭据不全、轮换 Secret。 | 仅允许管理本企业已批准类型；非法启用被拒绝，停用配置不出现在登录选项；读取 API、审计和错误提示不返回 Secret，原有绑定按命名空间保持。 | U/I/UI |

## 5. 账号自助、邀请和数据模型

| ID | 前置与操作 | 验收断言 | 层 |
| --- | --- | --- | --- |
| ACC-01 | 平台 OAuth 新账号查看用户名，修改为符合约束的新值。 | 初始名全局唯一且不含原始外部标识；改名后原名不能密码登录，新名可用（若已设密）；OAuth、两家昵称、成员 ID/权限保持。 | I/UI/E |
| ACC-02 | 大小写等价重名、非法/保留用户名、过长值，两个账号并发改相同名。 | 规范化/长度校验一致，只有一个事务成功；ID/绑定不变，失败方保留原名，无密码或会话状态副作用。 | U/I/UI |
| ACC-03 | 未设密的 OAuth-only 用户首次尝试密码登录；经近期平台 OAuth 验证后首次设密；随后以旧/新密码改密。 | 无默认密码可用；首次不要求旧密码，只有通过近期有效全局证明才能设置；普通改密校验旧密码，密码规则统一。 | I/UI/E |
| ACC-04 | 平台改密/找回：已验证联系方式、未验证联系方式、企业工作联系方式各尝试，含过期证明和不同账号票据。 | 仅已验证个人联系方式可找回；证明短时、用途限定；重置后旧密码及按规则应撤销的登录状态不可用。 | I/UI |
| ACC-05 | 账号仅一个平台 OAuth，另有企业 OAuth/未验证手机号；先解绑，再设置可用密码后解绑；并发尝试解绑两个有效方式。 | 第一次阻止，后一次成功且能用密码登录；并发至少保留一个可用全局方式，不把企业凭证或关闭的 Provider 算进去。 | I/UI |
| ACC-06 | A 企业首次自开 `PX`；使用 A 登录后在认领入口独立验证一个未被占用的个人联系方式，并首次激活全局凭证。 | 认领前不能直接改全局凭证；成功只激活原 Person、保留成员 ID/权限与企业 OAuth 绑定，并写入已验证的个人联系方式；提交后旧 Person 会话撤销。H2/MVC 自动化为部分 I 证据；真实 OTP、生产数据库与完整 UI/E2E 仍待验收。 | U/I/UI/E |
| ACC-06-route | 对三个认领路由分别用 GET 请求，并以 POST 请求 `/contacts/fax/code`；同时对有效企业 OAuth 会话和全球/ACCOUNT_ONLY 会话做授权范围回归。 | 三个入口只接受 POST 且只允许 email/phone channel；错误 method/channel 及不符合企业 OAuth 范围的凭证不进入下游 filter chain；不影响有效企业 OAuth 会话按计划进入。 | I：`JwtAuthenticationFilterTest.claimRoutesRejectWrongHttpMethodAndUnsupportedContactChannel` 与 `claimRoutesAllowEnterpriseOauthButRejectGlobalAndAccountOnlySessions` |
| ACC-06-ticket | 仅合格 A 企业 OAuth 会话签发 180 秒单次认领票据；消费时检查当前租户会话、Person/member/link/tenant/provider/binding 状态、凭证版本和 OAuth 总开关，并在事务内锁后 current-read 重验。 | 无效/过期/重放/跨会话票据拒绝；Provider、绑定、成员、租户或关联变化后拒绝；完成阶段只条件激活未设密 Person 并写经过验证码验证的联系方式。见本轮自动化记录。 | U/I：`PersonClaimPolicyTest`、`PersonClaimServiceTest`、`PersonDaoClaimTest`、`AccountPersonClaimControllerTest`、`JwtAuthenticationFilterTest` |
| ACC-07 | A 企业首次自开 `PX`，用户独立验证 B 已有账号，以其认领 A 成员；分别测试旧证明/错误账号和双方都已在 A 有成员。 | 成功时只更新 A 的归属，B 和 A 原成员 ID/角色保留；无证明/冲突时不覆盖、不合并、不丢角色，给明确处理引导。 | I/UI/E |
| ACC-08 | A 邀请已有账号和新用户；测试错误租户、过期、撤销、被接受过及两个请求并发接受。 | 合法邀请只产生一条对应成员与关联；无效邀请不产生业务授权；已用邀请不重复建人，依照既有审批策略决定状态。 | I/UI/E |
| ACC-09 | A 管理员改 A 昵称/权限、停用 A 成员，再尝试改用户名、重置全局密码、修改全局个人联系方式。 | 允许租户数据，拒绝全局凭证操作；不能经旧管理 API 绕回本地凭证；B 不受影响。 | I/UI |
| ACC-10 | 单独撤销 A Provider 绑定、A 成员、或全局绑定；复核用户还有足够的可用凭证。 | 撤销精确作用于授权来源；保持既有稳定 ID 和审计；A 不影响 B，解绑最后一种凭证仍受 ACC-05 规则保护。 | I |
| ACC-11 | 给新账号添加/换绑个人联系方式；分别测试验证成功、目的错误、值被占用、并发提交。 | 仅成功且未占用的联系方式能被启用；失败不覆盖旧凭证；不提示另一账号的资料。重新用新联系方式登录和找回。 | U/I/UI |
| ACC-12 | 外部身份曾在裸域误注册且无企业成员；分别只验证一方、验证两方后撤回确认、验证两方并完成转移；另测误注册账号已有成员。 | 只有允许的双证明流程转移绑定；旧账号会话失效，目标账号及其成员不变；已有成员时阻止普通自助自动合并。 | I/UI |
| ACC-13 | A 成员已认领且关联全局账号；之后用 A 企业 SSO 尝试再次认领；并行提交首次有效认领。 | 已认领记录不可用企业认证转移；并发首次成功最多一次，原业务成员 ID 保留，无重复目录记录或遗留可用的旧会话。 | I |
| ACC-14 | 平台 Provider 有一批仅依赖该凭证的账号，检查管理员关闭/替换前影响；用户补充凭证后重试。 | 预览识别受影响账号；按批准的恢复/换绑流程处理，用户有可用入口；没有企业 OAuth 被误算作全局恢复方式。 | I/UI |
| DB-01 | MySQL、PostgreSQL 各从全新空库加载完整初始化脚本并启动应用（单双租户）。 | 两边均无 `auth_user.username/password`、无旧索引依赖；表、索引、外键/等价数据完整性检查与种子一致，默认企业标识/生命周期正确。 | I/E |
| DB-02 | 两人同全局用户名、一人同企业重复关联、同租户成员被两个 Person 关联；另在不同企业加关系。 | 拒绝重复/冲突，允许跨企业正常关系。唯一约束不是仅服务层先查后写；确认并发冲突处理不依赖特定 SQL 方言。 | I |
| DB-03 | 全局重复外部键、企业同配置重复外部键、跨租户/配置同主体、空键和主体大小写。 | 按各自作用域唯一且绑定字段非空，不可把 A 的成员关联给 B；测试最长受支持字符串、MySQL 比较规则和索引可用性。 | I |
| DB-04 | OAuth 未设密、电话/邮箱未验证、撤销状态及绑定插入后重读；新旧节点缓存分别命中。 | 可空密码持久化正确且不会被当成空口令；状态写入与回读一致；无“缓存无绑定”导致重复建号。 | I |
| MEM-01 | 以 A/B 查看用户详情、列表、组织/角色查询、搜索/分页、导出和登录记录。 | `username` 若保留只从全局账号投影，昵称各归其企业；分页总数正确，无跨租户数据和个人验证信息泄露。 | I/UI |
| MEM-02 | `PAB` 改用户名，A/B 刷新会话和缓存；此前已有审计。 | 新读一致，历史审计不会被改写；绑定、角色、组织及业务数据仍指向各自成员 ID。 | I/E |
| MEM-03 | 单租户新库首管、开通新 A/B 首管、首管邀请延期/重发、最后有效管理员变更。 | 可按安全初始化步骤实际登录，权限不依据用户名 `admin`；同名不会合并，初始化和重试不重复创建或提升权限。 | I/E |
| MEM-04 | 管理端新增成员、批量导入/审批（现有支持的路径）、删除/停用成员，观察消息和回调。 | 所有写路径显式处理邀请与关系；不会再次写本地密码，也不会产生缺关联的可用成员；事件载荷保留约定的兼容投影。 | U/I/UI |

## 6. Web、移动、SDK、嵌入和发布验收

| ID | 前置与操作 | 验收断言 | 层 |
| --- | --- | --- | --- |
| WEB-01 | `localhost:5173/login`、A 企业域、单租户三个入口首屏；配置成功、加载中、失败并重试。 | 同一表单；裸域可直接填账号，A 显示锁定企业，单租户无企业输入；加载/失败不伪造固定企业，不退到仅企业代码门禁。 | UI/E |
| WEB-02 | 表单切换密码、手机、邮箱；展示平台与企业 OAuth，修改/清空代码。 | 按后端方法可用性和来源标注；没有重复“统一登录”按钮；切换时清理旧范围的验证码倒计时、轮询和提示。 | UI/E |
| WEB-03 | `/login/unified` 及旧导航入口；携带合法 return path、空值、非法或指向登录/选择/账号承接页的路径。 | 一次跳到 `/login`；合法目标在适用会话下恢复；不发生重定向环，不跳外站；不保留第二份页面表单。 | UI/E |
| WEB-04 | 分别取得直接租户、候选选择、个人账号、无成员/等待邀请、失败结果；取消或回到登录。 | 前端按区分类型承接；个人凭证不写业务 token 槽；失败不进入业务；可返回同一登录页正确重试。 | UI/E |
| WEB-05 | 跨子域选 B/登录并回目标业务页；测试登录记忆开/关、页面 reload、返回、两标签页。 | 正确目标域恢复对应会话和经校验的站内路径；不持久化交接票据；选择页不强制开启自动登录；A、B 的本地状态不互相覆盖。 | UI/E |
| WEB-06 | 个人页改名/首次设密/个人联系方式验证更新与移除/OAuth 绑定与解绑；企业 SSO 通过认领流程回到账号页；在业务页退出。 | 可按权限走完整正常路径；联系方式仅显示验证状态，更新前验证新值，移除需确认；中文/英文错误可理解，受限功能提示再次验证；退出清除相应登录、品牌及页面缓存。 | UI/E |
| WEB-07 | 键盘导航、窄屏、中文/英文、浅色/深色运行登录与账号页；验证错误焦点和禁用按钮。 | 可识别企业锁定/可选输入和各 OAuth 来源；无截断、重复提交或只靠颜色传达状态；沿用现有表单视觉。 | UI/E |
| WEB-08 | 模拟选择/回调返回缺票据、候选为空，或兑换后初始化失败；另跑浏览器正常 OAuth 扫码/回跳。 | 异常响应不推进护栏，清理本次半完成的租户状态，不串用已有会话；回调等待、成功、消费、取消与过期可重新开始。 | UI/E |
| CLIENT-01 | 移动端无历史、深链带 A、用户清空/改 B、默认单租户、匿名配置暂不可用。 | 裸域可不用企业；深链清楚展示目标且按设计可撤销；历史不替代本次主动选择；未知配置不把空企业变成必填，不静默用上次租户提交。 | UI/E |
| CLIENT-02 | 移动登录走 `ACCOUNT_ONLY`、选择、直接企业和要求更新；刷新、注销和设备租户相关状态切换。 | 正确承接各分支，个人/选择阶段不初始化业务 push、菜单或持久化组织数据；完成目标企业后以新会话恢复；原生相关行为上实际设备核对。 | UI/E |
| CLIENT-03 | 共享 SDK 和业务 Web/Mobile 使用同一认证结果类型；用旧版本客户端、auth-remote 契约、嵌入宿主自定义 `AuthService` 验证。 | TypeScript 判别联合覆盖全部结果；旧端不将新结果误判成功，明确兼容或升级；宿主不被静默绕过，未提供新能力有可理解提示/回退。 | U/I/UI |
| CLIENT-04 | 接入企业策略中允许和不允许的渠道，从登录页发起并测试移动端恢复、微信小程序 AppID 回调。 | 只展示支持的按钮；本渠道的流程在正确租户/应用内闭合；不支持的渠道不冒充支持，不默认弹出其它企业的授权方式。 | UI/E |
| CLIENT-05 | Web 嵌入宿主设置 `loginPath`、额外登录方式、自定义 `AuthService` 和成功回调；另测纯自定义入口。 | 内置兼容重定向不覆盖宿主路由；额外登录方式仍可用；成功回调只调用一次，宿主已承接的结果不再触发默认导航或重复持久化。 | UI |
| OPS-01 | 有真实内置 Gateway 的多租户部署与单体直连各验证：匿名配置/登录/验证码/授权发起、回调、选择、刷新、受保护业务。 | 同样的明确企业选择和隔离；不能用 Vite 代理或直连成功代替真实 Gateway/可信 Host 证据。网关保留需要的公开字段，不放松内部租户身份头隔离。 | I/E |
| OPS-02 | 验证 Provider 欠配、企业策略关闭、权限/认证拒绝、正常各链路，查看应用和审计日志。 | 有可关联的请求标识、来源/作用域与结果；无密码/验证码、code/state、业务令牌、原始第三方标识或个人联系方式；无提交成功前的建号成功事件。 | I/E |
| OPS-03 | 双数据库分别重建、初始化 → 普通登录 → 首次 OAuth → 改名/设密 → 邀请 A/B → 停用 A → 重试登录。 | 每个步骤有版本/环境/角色和结果证据；隔离与初始化权限正确；不需要旧库、手工修密或跨环境迁 token。回退演练验证不会让旧二进制访问新 schema。 | E |
| OPS-04 | 用代表性成员量运行详情、组织/角色列表、按用户名搜索分页、登录和 OAuth 建号并发；记录切换前可比较基线。 | 无 N+1 或跨租户全表读取；SQL 可使用约束/索引，失败表现易排查；无资源耗尽或孤立记录。性能阈值按实施基线在 CI/预发布门禁固化。 | I/E |
| OPS-05 | 走网关验证错误企业、错误凭证/OTP、禁止入驻、票据过期、旧端升级请求；比较 zh-CN / en-US。 | HTTP 状态、业务码与类型契约一致；提示可执行下一步，不靠客户端硬编码识别错误文本；敏感状态不暴露给未认证用户。 | I/UI/E |

## 7. 自动化落点、命令和通过标准

- Java：扩展 `TenantContextFilterTest`、`LoginControllerTest`、`LoginServiceImplTest`、`UnifiedLoginServiceTest` / `UnifiedLoginTicketServiceTest`、`DefaultLoginSessionServiceTest`、`OAuth2LoginStateCache*Test`、`OAuth2LoginServiceImplTest`、`OAuth2BindingServiceImplTest`、`TenantInvitationServiceTest`、Provider 测试和 `SecurityFlowIntegrationTest`；新增双数据库真实事务/约束、账号自助/认证范围、A/B 隔离与网关集成套件（可复用已有框架）。用不可用 Provider 的夹具跑失败场景，无需真实密钥。
- Web：补 [登录页组件测试](../../web/src/pages/login/index.test.tsx)、[API 测试](../../web/src/api/auth.test.ts)、认证存储、回跳、路由、LoginBadge/嵌入、个人页和 OAuth 承接测试。按 [Playwright 配置](../../web/playwright.config.ts)新增或扩展 Chromium 登录用例（可用接口夹具）；另执行真实代理与企业域端到端。Control 回归超管密码登录及会话上下文；业务 `TENANT`/`ACCOUNT_ONLY` 身份必须被当前用户检查拒绝并清除本地 Control token，旧 handoff fragment 仅清理、不请求兑换。独立 Control token 对租户 API 的拒绝、OAuth/OTP/选择票据跨面拒绝及真实网关链路仍须独立 I/E 证据，不能由 Control UI 单测推定通过。
- Mobile/SDK：补 [移动登录服务测试](../../mobile/test/login-service.test.ts)、企业代码/会话状态用例与 API 契约类型测试。纯 TS 测试不替代 React Native 界面、深链和设备验收；测试现有支持的设备/渠道，不把未支持的 Provider 当已覆盖。

本地命令矩阵（在独立实施分支执行；需要的依赖/数据库/Redis/Provider 夹具先按仓库规约启动）：

```bash
bash scripts/quality-check.sh
mvn -q -pl nebula-auth/nebula-auth-api,nebula-auth/nebula-auth-core,nebula-auth/nebula-auth-local,nebula-auth/nebula-auth-remote,nebula-auth/nebula-auth-service -am test
mvn -q -pl nebula-auth/nebula-auth-oauth2-provider-github,nebula-auth/nebula-auth-oauth2-provider-wechat,nebula-frontend/nebula-frontend-service,nebula-gateway/nebula-gateway-service,nebula-app/nebula-app-runner -am test
(cd web && pnpm run typecheck && pnpm test && pnpm run build && pnpm run test:e2e)
(cd control && pnpm run typecheck && pnpm test && pnpm run build)
(cd mobile && npm run typecheck && npm test)
(cd packages/client-sdk && npm run typecheck && npm test)
```

上述 Maven 命令覆盖现有模块；企业 OIDC 如新增 reactor 子模块，实施时把它加入验证命令。为双数据库/Redis/网关集成增加可重复执行的命令或 CI job，写明连接方式、如何初始化空库、测试退出码和报告位置。对子域测试配置采用测试域；真实 Provider 用专用注册和测试用户。记录范围与结果，不将 token、密钥或真实联系人附在报告。

**发布阻断**：双数据库实际启动失败、任何跨租户/控制面隔离失败、首次自动注册/认领/首次设密例程不通、单租户或新租户首管无法登录、Web/移动端不能正确承接受支持的登录结果、线上入口需要未经验证的网关透传、合并或撤销时出现账号归属/角色丢失、质量脚本或本次验收矩阵关键项失败。单元测试全部通过不解除这些阻断。所有表格中的 E 用例在预发布环境执行或注明不可执行原因并作为发布前缺口处理。
