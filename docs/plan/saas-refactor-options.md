# NEBULA 重构：五项公共能力的「业界可选方案」与抉择点

> 用途：重构前的方案对齐。本文只讲**业界有哪些做法、各自代价是什么、NEBULA 当时站在哪个位置**，不做实现；本文保留为历史决策记录，当前普通上传统一由服务端中转。
> 证据：Web 来源均给 URL（Tavily 检索 + 原文正文）；NEBULA 现状结论来自代码与 `docs/sql/` 可执行 DDL。
> 配套：现状体检与行业对照详见 `docs/plan/saas-common-capabilities-research.md`。

## 0. 怎么读

每个能力给出 2–5 个**互斥的抉择维度**，每个维度下列 A/B/C 方案。带「◆ 建议」的是我基于本仓库现状给出的推荐，你可以整段接受、逐条否决或换方案。文末 §7 是汇总的决策清单，按它回复即可。

图例：✅ = NEBULA 现状即此方案；⚠️ = 部分具备；❌ = 完全没有。

---

## 1. 业务字典

### 1.1 抉择维度一：系统字典与租户字典的关系（最关键）

| 方案 | 做法 | 代价 | 谁在用 |
|---|---|---|---|
| **A 开户复制** | 系统租户当模板，开户时物理复制一份给新租户，运行期不回退 | 系统字典**升级不会下发**已开户租户，需要另建增量同步 | ✅ NEBULA |
| **B 平台层 + 租户覆盖** | 字典行带 `tenant_id`，`tenant_id=0`/`is_system=1` 为平台公共字典；租户可增删改自己的行，读时合并（租户优先） | 读路径要合并两层、要定义"租户能否覆盖/禁用系统项"，缓存键变复杂 | JeeSite 把「参数设置、菜单、系统角色、系统字典」列为**平台公共数据**、其余租户独有 [1]；社区常见做法是加 `is_system` / `is_shared` 两个标志位 [2] |
| **C 全局共享只读** | 字典只有一份，租户只读引用，不允许改 | 租户无法扩展枚举（SaaS 几乎不可接受） | 少数内部系统 |

◆ 建议：**A 升级版**——保留现有表结构和行级隔离，新增 `is_system` + `template_version`，把"开户复制"变成"开户复制 + 模板增量同步任务（按 code 对比、只补新增项）"。理由：改动面最小（不动读路径、不动缓存键），补上了唯一真缺口（升级下发）。若你们的产品允许租户禁用/改写系统字典项，则只能选 B。

### 1.2 抉择维度二：字典项 key 的唯一性

| 方案 | 代价 |
|---|---|
| **A 不约束（现状）** | 同名 value 会静默覆盖前端 Map，`value→label` 反查错乱 | 
| **B 唯一索引 `(tenant_id, dict_code, item_value)`** | 建索引即生效，历史脏数据需先清洗 |
| **C 服务层校验** | 无库级兜底，并发写仍可能重复 |

◆ 建议：**B**（先跑一次脏数据检查）。字典的 value 是稳定身份，这一条没有取舍空间。

### 1.3 抉择维度三：字典 label 的多语言

| 方案 | 做法 | 代价 | 谁在用 |
|---|---|---|---|
| **A 单语文本（现状）** | `name` 存中文，前端直接显示 | 多语言产品做不了 | RuoYi / 芋道 / RuoYi-Cloud-Plus 全部如此 [3][4] |
| **B 复用仓库已有 i18n** | `name` 存 message_key，前端/网关按 locale 解析 | 改造成本低（`sys_i18n_message` 已存在），但字典项变成"翻译资源"，编辑体验变差 | — |
| **C 独立 i18n 表 / JSON 列** | `sys_dict_item_i18n(item_id, locale, label)` 或 `label_json` | 表/列加宽，查询要 join 或解析 JSON；加语言是纯数据操作 | 常见工程做法："字典表加 JSON 列，加语言变成一次纯数据修改" [5] |

◆ 建议：**先不做（A）**，但在表上预留（若确定要做多语言，选 C 的 JSON 列，改动比 B 小且不动写入契约）。这条取决于你们是否有海外租户——**需要你确认**。

### 1.4 抉择维度四：缓存一致性

| 方案 | 做法 | 代价 |
|---|---|---|
| **A 单级缓存 + 写后删** | 现状：`@Cacheable`/`@CacheEvict`，默认 Caffeine，可切 Redis | 多副本下 Caffeine 各存一份，最长 300s 脏读 |
| **B 强制 Redis + 写后删** | 一致性靠共享缓存 | 强依赖 Redis 可用性 |
| **C 本地 + Redis 二级 + 失效广播** | 变更后经 MQ / Redis pub-sub / Canal 广播各节点 evict | 多一条广播链路要维护 | 业界标准说法："MQ 广播本地缓存失效 / Canal 订阅 binlog 删缓存 / 延迟双删" [6][7] |

◆ 建议：**B 打底 + C 作为可选增强**。仓库已有 `nebula-event`，加一个「字典变更 → 各节点 evict」的消费者成本很低；网关层再加短 TTL 缓存字典接口是第四层，暂缓。

---

## 2. 业务参数

### 2.1 抉择维度一：作用域模型

| 方案 | 做法 | 代价 | 谁在用 |
|---|---|---|---|
| **A 仅租户一层** | 现状：`sys_param` 一表一租户，缺行回退代码默认值 | 无法表达"平台默认 + 某租户覆盖"之外的组合，也没有用户级 | ✅ NEBULA |
| **B 平台行 + 租户覆盖** | `tenant_id=0` 为平台默认行，租户读时先查自己、miss 再查平台行 | 读路径多一次回退、要定义"租户清空=继承"语义 | JeeSite 把参数设置列为**平台公共数据** [1]；GitEgg 对第三方登录配置的做法是"租户没配就用系统默认" [8] |
| **C 三层 platform/tenant/user + 命名空间** | 参照 Apollo `App→Cluster→Namespace→Item` + Release | 模型重、要配套发布/回滚/灰度 UI | Apollo [9]、Spring Cloud Config 的 `{application}/{profile}/{label}` |
| **D 参数即 Spring 配置项** | 参数 key 直接用 `yudao.captcha.enable` 这类配置项名，启动时注入 Environment，支持动态刷新 | 与部署配置边界模糊，容易把"部署期配置"写进库 | 芋道配置管理：`key` 字段**直接对应 Spring Boot 配置项**，支持 SpringBoot 加载 [10] |

◆ 建议：**B**，并明确一条契约：**部署期配置只走 yaml，`sys_param` 只放运行期业务参数**（这条你们现在其实已经在做，只是没写下来）。不建议 C（对当前体量过重）；如果确定要让业务用 `@Value`/`@ConfigurationProperties` 消费参数，才考虑 D。

### 2.2 抉择维度二：变更生效方式

| 方案 | 生效时延 | 代价 |
|---|---|---|
| **A TTL 被动失效** | 默认 300s（Caffeine 部署下最坏也是 300s） | 安全类开关（关闭注册、锁定策略）有生效窗口 ✅ |
| **B 写后广播 evict** | 秒级 | 加广播链路；Redis 后端本来就能做到 |
| **C 长轮询/推送** | 秒级且无需业务主动刷 | 重（Apollo 那套 `notifications/v2` + 304 + 本地快照兜底）[9] |
| **D 触发 Spring 上下文刷新** | 即时（对已绑定属性） | 只对 `@Value`/`@ConfigurationProperties` 有效，且有刷新副作用 |

◆ 建议：**B**。同时把「哪些参数允许热改、最大生效时延是多少」写进契约。

### 2.3 抉择维度三：是否需要发布快照 / 回滚

| 方案 | 代价 |
|---|---|
| **A 不做（现状）** | 只能靠审计日志与事件反推历史，改错无法一键回退 |
| **B 变更历史表 + 一键回滚** | 一张 `sys_param_history` + 回滚接口，成本可控 |
| **C 完整发布模型（快照/灰度/审批）** | 参照 Apollo Release，工作量大 |

◆ 建议：**B**。这是与业界差距最大、但补起来最便宜的一项。

---

## 3. 定时任务

### 3.1 抉择维度一：任务归属模型（本仓库的真问题）

| 方案 | 做法 | 代价 | 谁在用 |
|---|---|---|---|
| **A 任务定义按租户** | 现状：`scheduler_job` 是租户表，但启动同步只跑默认租户 → **新租户没有任何任务** | 除非开户时物化，否则不成立 | ✅ NEBULA |
| **B 平台级定义 + 执行时遍历租户** | 一份任务定义，触发时对每个租户各执行一次（`TenantUtils.execute` 绑租户上下文） | 调度粒度只能到"每租户同一频率"，租户无法差异化启停 | 芋道 `@TenantJob` 注解 + AOP 环绕：查全部 tenantId → `parallelStream()` → 每租户绑上下文执行 [11][12] |
| **C 平台模板 + 租户行** | 平台定义任务模板，开户物化租户行，租户可启停/改 cron（可改字段受限） | 要维护"模板 → 租户行"的同步规则（同字典的 A 升级版问题） | 平台型 SaaS 常见，但公开资料里没有统一范式 |

◆ 建议：**C**，把"开户物化"补上（dict/param 已有 `TenantDataProvisioner`，调度直接复用同一 SPI）。若你们的产品形态其实是"任务全平台统一、不分租户"，那 **B** 更简单——**这条需要你先回答：定时任务是"租户各管各的"还是"平台统一调度、按租户数据执行"？**

### 3.2 抉择维度二：默认引擎

| 方案 | 能力 | 代价 |
|---|---|---|
| **A Quartz RAMJobStore 单节点** | 零外部依赖，进程内跑 | 无 HA、无路由、无分片；集群配置下终止直接报错 ✅ |
| **B Quartz JDBCJobStore 集群** | 多节点抢锁、故障接管 | 需要 `QRTZ_*` 表 + 共享库，节点多了锁争用（业界经验：超过约 3 个节点性能衰减） |
| **C XXL-JOB** | 调度中心 HA、9 种路由、分片广播、阻塞/过期/重试四策略、执行日志 | 要独立部署 Admin；且当前实现把路由固定 `FIRST`、重试固定 0、无分片，等于只用了个"远程触发器" |
| **D 云原生 CronJob / PowerJob / Elastic-Job** | 与 K8s 融合 / 分布式计算 | 换栈成本高 |

◆ 建议：**保留 SPI，默认改 B（Quartz JDBC 集群），把 C 的能力真正打开**（`executorRouteStrategy` 可配、`failRetryCount` 可配、支持分片广播）。理由：现在"支持 XXL"是名义上的，切过去也拿不到分布式能力。

### 3.3 抉择维度三：执行语义四件事，逐项定

| 维度 | 现状 | 业界 | ◆ 建议 |
|---|---|---|---|
| 失败重试 | 只能人工 retry/rerun | XXL 可配次数、K8s backoffLimit 自动重试 | 引擎侧自动重试（退避）+ 保留人工重跑 |
| 幂等 | 平台保证同 `request_id` 不并发；业务自行幂等 | K8s 明确要求业务幂等（至少一次语义） | 保持，并把"必须幂等"写进接入文档 |
| 阻塞 | 全局 `SERIAL_EXECUTION` | 串行/丢弃后续/覆盖之前 三选 | 暴露为每个任务可配 |
| 分片 | 无 | 分片广播 + 取模/区间 | 需要跨租户大表扫描时再加 |
| 留痕保留 | **无任何策略**，run 表无限增长 | 按条数（K8s historyLimit）或按天数 | 按天数（默认 30/90）+ 归档任务 |

---

## 4. 附件存储

### 4.1 抉择维度一：上传路径（最影响架构的一条）

| 方案 | 做法 | 代价 | 谁在用 |
|---|---|---|---|
| **A 全服务端中转** | 现状：字节全经应用进程，同步算 hash、校验扩展名/大小，temp 区恒本地 FS | 带宽与连接压在应用上，大文件并发是瓶颈；但校验、分片幂等、去重都好做 | ✅ NEBULA |
| **B 预签名直传** | 服务端只签发短时 PUT URL，浏览器直传对象存储，成功后调 `create` 登记 | 字节绕过服务端 → 大小/类型只能靠签名策略约束，内容校验要事后异步做 | 芋道：`FileClient.presignPutUrl()` + `GET /infra/file/presigned-url` + `POST /infra/file/create` **双模并存**，前端用 `VITE_UPLOAD_TYPE=client` 切换 [13][14] |
| **C 双模开关** | 小文件中转校验、大文件直传，按租户/大小阈值路由 | 两条链路都要维护、返回模型要统一 | 芋道的实际形态就是双模 + 前端开关 [14] |

◆ 建议：**C**。保留现有中转链路做"小文件 + 强校验"，新增直传链路给大文件；直传必须带 `content-length-range`、key 前缀、短 TTL，并挂"事后扫描"。纯 B 会把你们现在最强的部分（服务端校验、两阶段转正）废掉。

### 4.2 抉择维度二：大文件分片

| 方案 | 代价 |
|---|---|
| **A 自研分片（现状）** | 与 filesystem/db 后端同构、分片级幂等与租户内去重都能落地；代价是合并要自己串行写一遍、无分片校验和、无存储侧 abort 保障 |
| **B 厂商 multipart（S3/MinIO/OSS/COS）** | 自带并行、断点、`AbortIncompleteMultipartUpload`；但要按厂商适配，`filesystem`/`db` 后端没有对应能力 |
| **C 前端分片 + 并发池 + 秒传预检** | 前端要算 hash（可用 WebWorker/WorkerPool 加速）、要维护并发池 [15] |

◆ 建议：**走直传时用 B，走中转时保留 A**。二者不冲突：`StorageBinaryStore` SPI 上补 `presignPut` / `createMultipart` / `completeMultipart` 即可。

### 4.3 抉择维度三：去重 / 秒传

| 方案 | 代价 |
|---|---|
| **A 转正时复用（现状）** | 只省存储，不省流量；复用键目前只有 `hash+size`，**不含 provider/bucket**，切后端后会复用失效键 |
| **B 上传前 hash 预检秒传** | 要前端先算 hash 并上传元数据，"命中即完成"；临时区会过期，命中仍要转正 |
| **C 内容寻址 + 引用计数** | 对象键 = hash（不可变），元数据表记块清单/引用数，删除靠引用归零 | 网盘/云盘的标准形态：元数据与内容分离、按内容哈希寻址天然去重 [16] |

◆ 建议：**A + 把 provider/bucket 纳入复用键**；秒传（B）作为可选功能按租户开关。

### 4.4 抉择维度四：安全基线（这几条建议无条件补）

| 项 | 现状 | 建议 |
|---|---|---|
| 扩展名白名单 | ✅ | 保持 |
| MIME / magic bytes 校验 | ❌ 只按扩展名推导 | 加魔数校验（只对图片/文档等白名单类型） |
| 病毒扫描 / CDR | ❌ | 中转链路挂扫描钩子（异步，命中隔离），直传链路必须事后扫 |
| endpoint 出网白名单 | ❌ 租户可填任意地址 → SSRF 面 | 部署级 allowlist + 拒绝私网/非 https |
| 下载权限 | `DefaultStoragePermissionChecker` **默认全放行**，同租户拿到 fileId 即可读 | 按 `source_entity` 授权，默认改拒绝 |
| 孤儿对账 | ❌ 只有计数提示 + 回收失败 warn | 定期对账任务（元数据 vs 对象列表） |

---

## 5. 第三方登录

### 5.1 抉择维度一：state / PKCE 安全基线

| 方案 | 差距 |
|---|---|
| **A 现状**：随机 state + Redis 一次性原子领取 + `loginId` 持有 + 600s TTL，**无 PKCE、state 不绑 UA** | 对 confidential client 而言 PKCE 只是 RECOMMENDED（非 MUST），但"state 与 UA 绑定"是 MUST 级别要求 |
| **B + PKCE S256** | 成本仅是 prepare 时多存一个 verifier、换 token 时带上 |
| **C + state 绑 UA**（HttpOnly cookie / 设备指纹） | 与"iframe + 轮询扫码"形态冲突，要在 cookie 方案与 loginId 方案间做设计取舍 |

◆ 建议：**B 必做、C 设计后做**（扫码 iframe 场景下，至少把 `/status` 轮询绑定到 prepare 时下发的 HttpOnly cookie）。

### 5.2 抉择维度二：租户凭证与全局凭证的关系

| 方案 | 做法 | 代价 | 谁在用 |
|---|---|---|---|
| **A 仅 yaml 全局** | 单租户思维 | 多租户下所有企业共用一个 appid（微信开放平台通常不允许） | — |
| **B 租户覆盖 + 回退全局** | 租户没配就用系统默认 | 上线平顺（新租户开箱可用），但"到底用了谁的凭据"要靠推断 | GitEgg：租户配了用租户的、没配用系统默认 [8] |
| **C 租户覆盖 + 不回退** | 现状：无记录 = 该渠道不可用 | 语义清晰、安全，但新租户默认没有第三方登录 | ✅ NEBULA |

◆ 建议：**C + 把"平台默认提供商配置"做成一等公民**（`tenant_id=0` 的一行），既保留"不回退 yaml"的清晰语义，又能让新租户开箱可用。这等价于把回退关系**显式建模**而不是隐式兜底。

### 5.3 抉择维度三：绑定模型

| 方案 | 语义 | 代价 |
|---|---|---|
| **A 租户内唯一（现状）**：`uk(tenant_id, provider_id, provider_user_id)` | 同一自然人在不同租户可各绑各的；同一租户内一个第三方身份只绑一个账号 | 跨租户不自动归一（由 `auth_person` 平台账号层承担） | 
| **B 全局唯一**：`uk(provider_id, provider_user_id)` | 一个微信身份在全平台唯一 → 自动跨租户归一 | 与租户数据隔离原则冲突，且等于把"谁属于哪个租户"写死在绑定表 |
| **C 全局身份表 + 租户绑定表分离** | 第三方身份（全局）+ 绑定关系（租户内）两张表 | 模型最干净，但要重构现有表 | 多渠道账号表设计的常见结论：**不要把 `wx_openid` 塞进用户表**，独立多渠道身份表 [17]；UnionID 用于跨应用归一、OpenID 用于应用内识别 [18] |

◆ 建议：**C 的轻量版**——保留现有 `auth_oauth2_account`（租户内绑定），另建"全局第三方身份"表存 `(provider, provider_user_id, unionid)`，用它做跨租户归一提示，而不是改绑定语义。

### 5.4 抉择维度四：是否需要自建授权服务器（SSO）

| 方案 | 说明 |
|---|---|
| **A 只做 RP（现状）** | 只做"我方登录外部平台"，对外只发自己的 JWT |
| **B 自建 AS** | 对外提供 `/oauth2/authorize`、`/oauth2/token`，让第三方应用接入做 SSO | 可选实现：Spring Authorization Server、MaxKey、justauth.plus [19][20] |

◆ 建议：**保持 A**，除非产品路线里明确要做开放平台/SSO 门户。这条**需要你确认产品路线**。

### 5.5 其它建议无条件补的三条

1. `takeover=true` 迁移绑定前要求二次强认证（现在是"已登录 + 拿到 code"就能把别人的绑定迁走）。
2. 解绑前校验"是否还有其它登录方式"（现在解绑即删，密码是随机值时账号直接失联）。
3. 手机号自动合并落审计事件 + 合并前二次确认（现在是登录即静默合并）。

---

## 6. 跨能力的三个总开关

| 抉择 | 选项 | 影响面 |
|---|---|---|
| **部署形态** | ① 单体默认内嵌 `-local`（现在）② 微服务拆 `-remote` ③ 两者都要，用依赖切换（文档里 `nebula.{module}.mode` 的设想） | 决定 Feign 契约要不要和本地 REST 严格一致（现在 param 的 Feign path 就对不上） |
| **缓存默认值** | ① Caffeine（现在，单机快、多副本脏）② Redis（一致、有网络开销）③ 本地+Redis 二级 | 决定字典/参数/存储配置的生效时延契约 |
| **文档与代码的单一真源** | ① 文档跟随代码（每模块 README 只写构建，能力文档强制与实体/DDL 对齐）② 代码跟随文档（把文档里承诺的字段补齐） | 五项能力里四项文档都描述了不存在的东西，必须先定这个再动手 |

---

## 7. 决策清单（按此回复即可）

| # | 抉择 | 选项 | ◆ 我的建议 |
|---|---|---|---|
| 1 | 字典：系统/租户关系 | A 开户复制 / B 平台+租户覆盖 / C 全局只读 | A 升级版（加 `is_system`+模板增量同步） |
| 2 | 字典：value 唯一性 | A 现状 / B 唯一索引 / C 服务层校验 | B |
| 3 | 字典：label 多语言 | A 单语文本 / B message_key / C i18n 表或 JSON 列 | A 先不做，需确认是否有海外租户 |
| 4 | 字典：缓存一致性 | A 单级+TTL / B 强制 Redis / C 二级+广播 | B 打底 + C 增强 |
| 5 | 参数：作用域 | A 仅租户 / B 平台行+租户覆盖 / C 三层命名空间 / D 即 Spring 配置项 | B |
| 6 | 参数：生效方式 | A TTL / B 广播 evict / C 长轮询 / D 上下文刷新 | B |
| 7 | 参数：发布与回滚 | A 不做 / B 历史表+一键回滚 / C 完整发布模型 | B |
| 8 | 调度：任务归属 | A 按租户（现状，需物化）/ B 平台定义+遍历租户 / C 平台模板+租户行 | 需先答：任务"租户各管各的"还是"平台统一调度"→ 再选 B 或 C |
| 9 | 调度：默认引擎 | A Quartz RAM / B Quartz JDBC 集群 / C XXL-JOB / D 云原生 | B，并把 C 的能力真正打开 |
| 10 | 调度：执行语义 | 重试/幂等/阻塞/分片/留痕保留 逐项 | 自动重试+可配阻塞+run 表按天保留 |
| 11 | 存储：上传路径 | A 全中转 / B 预签名直传 / C 双模 | C |
| 12 | 存储：分片实现 | A 自研 / B 厂商 multipart / C 前端分片+秒传 | 直传走 B，中转保留 A |
| 13 | 存储：去重 | A 转正复用 / B hash 秒传 / C 内容寻址+引用计数 | A（补 provider/bucket） |
| 14 | 存储：安全基线 | 见 §4.4 六条 | 全部补（魔数、扫描、endpoint 白名单、默认拒绝、对账） |
| 15 | 登录：state/PKCE | A 现状 / B +PKCE / C +绑 UA | B 必做，C 设计后做 |
| 16 | 登录：凭证层级 | A 仅 yaml / B 覆盖+回退 / C 覆盖不回退 | C + 平台默认行（`tenant_id=0`） |
| 17 | 登录：绑定模型 | A 租户内唯一 / B 全局唯一 / C 全局身份表+租户绑定表 | C 轻量版 |
| 18 | 登录：是否自建 AS | A 只做 RP / B 自建 AS | A（待你确认产品路线） |
| 19 | 部署形态 | 单体 / 微服务 / 可切 | 需你定 |
| 20 | 缓存默认值 | Caffeine / Redis / 二级 | 需你定 |
| 21 | 文档一致性方向 | 文档跟随代码 / 代码跟随文档 | 文档跟随代码（先修 P0） |

---

## 8. 参考来源

1. JeeSite SaaS 多租户使用文档（公共数据：参数设置、菜单、系统角色、系统字典；其余按租户隔离）— https://jeesite.com/docs/saas-corp-use
2. 多租户字典管理系统完整设计（`sys_dict_type` 带 `tenant_id` / `is_system` / `is_shared`）— https://blog.csdn.net/weixin_44289947/article/details/149903790
3. RuoYi-Vue-fast 数据字典详解（type/data 两级 + Redis 缓存 + 启动预热）— https://blog.csdn.net/gitblog_00453/article/details/153383415
4. RuoYi-Cloud-Plus `SysDictTypeServiceImpl`（`@Cacheable`/`@CachePut`/`CacheUtils.evict`/`resetDictCache`）— https://github.com/dromara/RuoYi-Cloud-Plus/raw/6.X/ruoyi-modules/ruoyi-system/src/main/java/org/dromara/system/service/impl/SysDictTypeServiceImpl.java
5. 字典表加 JSON 列的数据国际化方案（加语言 = 纯数据修改）— https://bbs.csdn.net/weixin_33491377/article/details/100714838
6. 全链路多级缓存架构（本地缓存 + Redis + MQ 广播失效 / Canal / 延迟双删）— https://www.cnblogs.com/huangwentian/articles/23016080
7. Redis 缓存一致性与失效策略（延迟双删、MQ 异步同步、TTL 容错）— https://www.cnblogs.com/vksfeng/p/18875034
8. GitEgg：JustAuth 多租户改造（租户自有配置优先、未配置用系统默认；`t_just_auth_config` + `t_just_auth_source` 两表）— https://developer.aliyun.com/article/1007420
9. Apollo 设计文档（App→Cluster→Namespace→Item、Release、长轮询推送）— https://raw.githubusercontent.com/apolloconfig/apollo/master/docs/zh/design/apollo-design.md
10. 芋道 配置管理（`infra_config` 的 key 直接对应 Spring Boot 配置项，支持 SpringBoot 加载）— https://ruoyi.feixin.app/config-center
11. 芋道 多租户技术组件（`@TenantJob`、`TenantContextHolder`、DB/Redis/Job/MQ 各层封装）— https://cloud.iocoder.cn/saas-tenant
12. 芋道多租户源码解读（`TenantJobAspect` 环绕通知 + `parallelStream` 遍历租户 + `TenantUtils.execute`）— https://www.cnblogs.com/changelzj/p/18830579
13. 芋道 `FileClient` 接口（`upload`/`delete`/`getContent` + S3 专属 `presignPutUrl`/`presignGetUrl`）— https://github.com/YunaiV/yudao-cloud/blob/master/yudao-module-infra/yudao-module-infra-server/src/main/java/cn/iocoder/yudao/module/infra/framework/file/core/client/FileClient.java
14. 芋道 文件存储文档（模式一后端上传 / 模式二前端直传 `presigned-url` + `create`，`VITE_UPLOAD_TYPE=client`；私有桶用预签名 GET）— https://cloud.iocoder.cn/file
15. 大文件分片上传实战（秒传、断点续传、分片并发池、WebWorker 算 hash）— https://juejin.cn/post/7353106546827624463
16. 云存储/网盘架构模板（元数据与内容块分离、按内容哈希寻址天然去重、块清单）— https://study8677.github.io/awesome-architecture/templates/cloud-storage/README
17. 多渠道账号的表设计想法（不要往用户表里加 `wx_openid`，独立多渠道身份表）— https://tangtj.cn/post/2021/08-19-多渠道账号表设计思路.html
18. UnionID 与 OpenID 的分工（UnionID 跨应用归一，OpenID 应用内识别；未绑开放平台时降级）— https://cloud.baidu.com/article/9474716
19. MaxKey 社交账号登录（基于 JustAuth，后台配置 provider + 账号绑定流程）— https://www.maxkey.top/doc/docs/conf/social
20. justauth.plus（OAuth2 / OIDC / PKCE / SSO 一体化认证中间件）— https://justauth.plus
21. 芋道 三方登录（`system_social_user` + `system_social_user_bind` + `system_social_client` 租户级配置，库配置优先级高于 yaml）— https://api.feixin.app/social-user
22. Azure 多租户 SaaS 租户模型（单库多租户 / 分片多租户 / 混合，及迁移代价）— https://learn.microsoft.com/zh-cn/azure/azure-sql/database/saas-tenancy-app-design-patterns
23. 多租户 SaaS 模式：隔离、扩展与 AI 设计（缓存键必须带租户前缀、队列按租户分区、对象存储按前缀+策略隔离）— https://koder.ai/zh/blog/duo-zu-hu-saas-mo-shi-ge-chi-kuo-zhan-ai-she-ji
