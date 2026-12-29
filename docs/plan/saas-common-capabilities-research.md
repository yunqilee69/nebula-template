# NEBULA 五项公共能力设计调研：业务字典 / 业务参数 / 定时任务 / 附件存储 / 第三方登录

> 文档性质：调研报告（Web 行业对照 + 本仓库代码实证），不改动代码。
> 适用读者：做中台能力补齐、代码评审、对外技术输出的人。
> 生成时间：2026-12-11。
> 证据约定：所有仓库结论给到 `路径:行号` 级别；凡 `docs/projects/nebula/**` 与代码或可执行 DDL 冲突，一律以代码与 `docs/sql/` 为准，并把漂移点单列。
> 本文为生成时的历史调研快照。固定缓存 TTL 现已迁移至 `nebula.cache.caches.<cacheName>.ttl-seconds`，当前配置以 [配置规范](../spec/10-config.md#58-固定缓存-ttl-配置) 与各模块配置页为准。

## 0. 调研方法与可信度说明

### 0.1 为什么"先 Web 搜索"

本报告要求先确认**行业通行做法**，再与本仓库实现对照，避免把"我们一直这么做"当成"业界都这么做"。行业侧结论全部落到可引用的权威来源：RFC（OAuth 安全 BCP）、OWASP Cheat Sheet、AWS/Azure 官方架构与安全指南、Spring 官方文档、XXL-JOB / Quartz / Kubernetes 官方文档、以及 RuoYi 这类国内事实标准实现。

### 0.2 检索通道的实际情况（重要）

本环境可用的检索能力有限，这一点会影响结论的可信度边界，必须写清楚：

| 通道 | 状态 |
|---|---|
| DuckDuckGo（html / lite） | 被反爬挑战页拦截 |
| Google / Brave / searx / Mojeek | 429、浏览器校验或需 JS |
| Bing（`cn.bing.com/search`） | **可用**，但中文关键词分词极差，返回大量与查询无关的本地化结果 |

因此本报告的策略是：**英文关键词检索定位 + 直接抓取权威原文正文**。凡是抓取不到正文的来源（阿里云 OSS / 腾讯云 COS / MinIO 帮助页、微信开放平台正文、OpenID Connect Core 正文等在本环境返回非 HTML 或被跳转拦截），一律在正文中标注「未能从公开资料确认」，**不做推断性引用**。

### 0.3 一页速览

| 能力 | 代码模块 | 数据载体 | 租户模型 | 缓存/生效 | 主要扩展点 | 与业界最大的差异 |
|---|---|---|---|---|---|---|
| 业务字典 | `nebula-dict` | `sys_dict_type` + `sys_dict_item` | 共享表 + `tenant_id`，开户时**模板复制** | cache-aside，`dictCode::onlyEnabled`，TTL 300s | `DictOperationHook` + 6 个领域事件 | 无系统/租户两级覆盖，靠开户复制；label 无 i18n |
| 业务参数 | `nebula-param` | `sys_param` | 仅租户一层，无用户级/层级覆盖 | `systemParamByKey`，TTL 300s，主动失效 | `SystemParamOperationHook` + 3 个事件 | 无发布快照/灰度/回滚；不进 Spring `Environment` |
| 定时任务 | `nebula-scheduler` | `scheduler_job` + `scheduler_job_run` | 真隔离（`tenant_id` 进唯一键、进 Quartz JobKey） | 注解注册 → 启动同步落库 | 引擎 SPI（Quartz / XXL 双实现） | 默认引擎单节点无 HA；XXL 的路由/分片/重试被关掉 |
| 附件存储 | `nebula-storage` | `storage_upload_task`/`_part`/`storage_file`/`storage_content` | 共享表 + `tenant_id` + 对象键 `t/<tenantId>/` 前缀 | 租户级 `sys_param`，5s TTL | 两层 SPI（`StorageContentProvider` + `StorageBinaryStore`） | **无预签名直传**，字节全经应用进程 |
| 第三方登录 | `nebula-auth` | `auth_oauth2_provider` + `auth_tenant_oauth2_provider` + `auth_oauth2_account` | 全局 provider 目录 + 租户级凭证 + 租户内绑定 | state 缓存 600s，一次性原子领取 | `OAuth2ProviderClient` SPI | **无 PKCE**，state 未与 UA 绑定 |

三条最值得先看的结论：

1. **五项能力共享同一套骨架**（五段式分层 + `tenant_id` 行级隔离 + cache/crypto/event 三条横切能力 + "yaml 部署配置 / `sys_param` 租户运行期配置 / 模块业务表"三层配置），这是本仓库真正的架构资产，比单项功能更有价值。
2. **文档漂移是系统性风险**，不是个别疏漏：五项能力里有四项（字典、参数、存储、认证）存在"文档描述的能力/字段在代码里根本不存在"的情况，定时任务则**完全没有独立文档**。按文档开发必然写错代码。
3. **与业界的差距集中在四个点**：参数缺发布/回滚模型、存储缺直传、登录缺 PKCE、调度缺默认的高可用与分布式语义——四处都是"可解释的取舍"，但取舍理由目前只活在代码注释里，没有写成契约。

## 1. 业务字典

### 1.1 行业通行做法（Web 调研）

1. **"数据字典"有两层含义，业务字典属于应用级 code table。** 权威定义区分三类：①描述数据库的文档；②DBMS 内部元数据（主动式/被动式数据字典）；③扩展 DBMS 原生字典的中间件层。[1] 中台里的「业务字典/数据字典（字典类型+字典项）」属于第 ③ 类中的业务子集——把可配置枚举收敛为表数据，而非依赖 DBMS 元数据。[1]
2. **type + item 两表模型是主流形态。** 一个"类型"定义字典域，一个"项"承载具体取值；[1] 列出的典型属性可作为字段设计清单：展示标题、字段显示顺序、默认值、控件类型（下拉/复选/区间）、是否必填、是否只读、外键引用表名（用于校验或选择列表）、描述。[1]
3. **取值与展示必须分离（value / label）。** 平台实现里选项由 `label`（展示给用户）和 `value`（系统内唯一、不展示）成对组成，并建议不要随意改动 value，以保证跨方案导入后取值不冲突。[2] 这套 value/label 二分是所有主流字典/选择列表模型的共同骨架。[2]
4. **"全局可复用选项"与"表内局部选项"要分层。** 一套标准取值被多个字段复用时定义为全局 choice，仅供单处使用时用局部 choice；两套相同取值各自维护而不共享，会产生映射错误。[2][3] 同时官方明确提醒：所有 choice 都做成全局会让全局列表膨胀难维护，需要按复用度取舍。[3]
5. **项级元数据不止 label。** 主流平台在选项上还支持描述、颜色（图表着色）、隐藏、外部值映射（对接外部数据源）、默认选项等；并且明确「隐藏」只影响界面展示，不构成安全边界，敏感控制要用列级安全。[2]
6. **缓存采用 cache-aside（读穿 + 写后失效）。** 标准模式是：读时命中缓存则返回，未命中回源并回填；写时先写数据源、再删缓存键（顺序不能反，否则会把旧值回填形成脏数据）。[4] 缓存时长要与数据访问模式匹配，太短会反复回源、太长会变脏。[4]
7. **本地缓存的多实例一致性是已知缺口。** 官方明确指出：进程内本地缓存是"私有副本"，多实例之间会快速不一致，需要更频繁失效或改用共享/分布式缓存。[4] 这直接约束"字典缓存放 Caffeine 还是 Redis"的选型。
8. **多租户共享表的通行做法是一个共享表 + 租户标识列。** 官方反模式清单明确把"每个租户一张表"列为应避免的做法，推荐"单一多租户表集合 + tenant identifier 列"；行级安全需要把租户身份贯穿应用直到数据库。[5]
9. **国内开源框架的事实标准是 `sys_dict_type` + `sys_dict_data`。** RuoYi 的实现（`com.ruoyi.common.utils.DictUtils`）提供 `getDictLabel(dictType, dictValue)` / `getDictValue(dictType, dictLabel)` 双向映射、`setDictCache` / `removeDictCache` / `clearDictCache`，缓存名与键前缀分别由 `Constants.SYS_DICT_CACHE`、`Constants.SYS_DICT_KEY` 决定。[6] 这一模式（单语 label、按字典类型整体缓存、服务端把 value 翻译成 label）是国内中台最普遍的基线。[6]
10. **一个类型下的"值"应唯一。** value 是系统内身份标识，官方建议保持唯一以避免与其它方案导入的取值冲突。[2] 换言之 `(dict_type, value)` 需要唯一性保障，否则 value→label 映射无解。
11. **多语言 label**：本轮可访问的权威页面只确认 label 是"面向用户的展示名"[2]，未取得可引用的"字典 label 按 locale 存储/渲染"的权威页——多语言 label 的字段级存储方案**未能从公开资料确认**。Salesforce picklist / Custom Metadata Type 的对照同样**未能从公开资料确认**（抓取只返回页面标题，无正文，故不引用、不臆断）。

### 1.2 NEBULA 的设计与实现

**分层与依赖方向（五段式，依赖单向指向 api/core）**

- `nebula-dict-api`：稳定契约。`cn.cloudomni.nebula.dict.service.IDictService`（`nebula-dict/nebula-dict-api/src/main/java/cn/cloudomni/nebula/dict/service/IDictService.java:22`）、Command/Query/DTO、扩展点 `DictOperationHook`（`.../dict/hook/DictOperationHook.java:32`）、6 个事件类、缓存名常量 `DictCacheNames.java:11-26`、错误码 `DictErrorInfo.java:13-27`（20001-20106）。
- `nebula-dict-core`：实现。`DictServiceImpl`（`.../core/.../service/impl/DictServiceImpl.java:58`）、`DictTypeDao`/`DictItemDao`、`DictTypeEntity`/`DictItemEntity`、缓存定义 `DictCacheDefinitionConfiguration.java:16`、Hook 默认装配 `DictHookConfiguration.java:16`。
- `nebula-dict-local`：`DictController`（`.../local/.../controller/DictController.java:44`），类上 `@RequestMapping("/api/dict")`，另用 `@NebulaAudit` 标注 6 个写接口做审计。
- `nebula-dict-remote`：`DictFeignClient`（`.../remote/.../feign/DictFeignClient.java:33`，`@FeignClient(name="${nebula.dict.remote.service-name:nebula-dict-service}", path="/api/dict", url="${nebula.dict.remote.service-url:}")`）、`DictRemoteServiceImpl.java:34`、`DictRemoteProperties.java:8`（`nebula.dict.remote.*`）。
- `nebula-dict-service`：独立启动模块 `NebulaDictServiceApplication`，`application.yml` 中 `server.port: 9901`、`nebula.cache.type: caffeine`。
- 装配：`nebula-app/nebula-app-starter/pom.xml:61` 只引入 `nebula-dict-local`（单体形态默认内嵌）。

**核心表结构（真实 DDL，`docs/sql/init/mysql/01-init-structure.sql:380-411`）**

| 表 | 关键字段 | 约束/索引 |
|---|---|---|
| `sys_dict_type` | `id CHAR(32)`（UUID v7）、`tenant_id`、`code VARCHAR(100)`、`name`、`remark`、`create_time`、`update_time` | PK `id`；`UNIQUE KEY uk_dict_type_code (tenant_id, code)` |
| `sys_dict_item` | `id`、`tenant_id`、`dict_code`、`name`、`parent_id`、`path VARCHAR(500)`、`item_value VARCHAR(255)`、`sort`、`is_enabled`、`tag_color`、`remark`、时间戳 | PK `id`；索引 `(tenant_id, dict_code)`、`(tenant_id, is_enabled)`、`(tenant_id, dict_code, sort)`、`(tenant_id, parent_id)` |

- 实体：`DictItemEntity` 用 `@TableName("sys_dict_item")`，`enabled` 字段映射 `@TableField("is_enabled")`；两个实体都继承 `TenantBaseEntity`（`nebula-base/nebula-base-mybatis/.../entity/TenantBaseEntity.java:16-20`，`tenantId` 由 `@TableField(fill = FieldFill.INSERT)` 自动填充）。
- 树形：`parent_id` + `path`（`path` 为 `祖先ID,...,当前ID` 链），由服务端在创建后回写（`DictServiceImpl.java:182-183`、`buildPath` 341-346）；树在内存里按 `parentId` 分组递归挂载（`buildTree` 274-293），父节点被 `onlyEnabled` 过滤掉时子节点升为根，不静默丢失（287-289）。排序统一 `sort ASC, create_time ASC`（`DictItemDao.java:52-53`）。
- **没有 `scope`/系统级标志字段**：租户区分只靠 `tenant_id`，内置/系统字典由"系统租户里的模板数据"表达（见下）。

**对外 API（`DictController` 实测路径）**

- 字典类型：`POST /api/dict/types`、`PUT /api/dict/types/{id}`、`DELETE /api/dict/types/{id}`、`GET /api/dict/types/{id}`、`POST /api/dict/types/page`（`DictController.java:51-84`）。
- 字典项：`POST /api/dict/items`、`PUT /api/dict/items/{id}`、`DELETE /api/dict/items/{id}`、`GET /api/dict/items/{id}`、`POST /api/dict/items/page`、`GET /api/dict/items/dict/{dictCode}?onlyEnabled=`（`DictController.java:89-129`）；后者返回 `List<DictItemTreeResp>` 树结构。
- 远程契约与本地 REST 一一对应（`DictFeignClient.java:35-67`），remote 侧统一用 `RemoteServiceSupport.execute*/executePage` 包装异常（`DictRemoteServiceImpl.java:40-95`）。

**缓存与失效**

- 缓存名：`dictItemByType`、`dictItemTreeByType`、`dictTypePage`、`dictTypeDetail`、`dictItemPage`、`dictItemDetail`（`DictCacheNames.java:11-26`），全部在 `DictCacheDefinitionConfiguration.java:19-46` 按 `nebula.dict.cache-ttl-seconds`（默认 300s）注册为 `CacheDefinition`。
- 实际读缓存：`listDictItems` 用 `dictItemTreeByType`，键 `#p0 + '::' + (onlyEnabled==null?true:enabled)` → 形如 `order_status::true`（`DictServiceImpl.java:263-264`）；分页/详情键由 `DictCacheKeyBuilder` 拼 `code/name/pageNum/...`（`.../util/DictCacheKeyBuilder.java:11-32`）。
- 失效：所有写操作 `@Caching(evict=...)`，类型/项变更清对应 `allEntries`（`DictServiceImpl.java:77-81、100-103、121-126、160-164、193-198、223-228`）。
- 租户隔离：缓存实体被 `DynamicTtlCacheManager` 包成 `TenantAwareCache`，物理键加 `tenantId + "::"` 前缀（`nebula-base/nebula-base-cache/.../tenant/TenantAwareCache.java:74-81`），开关为 `TenantProperties.enabled` 且不在 `ignoreCaches` 中时生效（`DynamicTtlCacheManager.java:91-96`）。即同一 Redis 内不同租户的 `order_status::true` 不会互串。
- 失效范围：`clear()` 无法枚举命名缓存条目，只能清当前租户的 Caffeine 条目（`TenantAwareCache.java:63-70`）。

**多租户隔离**

- 行级插件：`NebulaTenantLineHandler` 对登记为 TENANT 的表自动追加 `tenant_id = ?`，全局表与忽略栈放行（`nebula-base/nebula-base-mybatis/.../tenant/NebulaTenantLineHandler.java:34-48`）；`sys_dict_type`、`sys_dict_item` 明确登记在 `TenantTableRegistry.TENANT_TABLES`（`.../tenant/TenantTableRegistry.java:67-68`），GLOBAL 表只有 `auth_*` 与 `frontend_app_release`（24-30）。
- 语义：注册表注释为"租户表查不到就是没有，不做任何跨租户回退"（`TenantTableRegistry.java:14-18`），与字典模块的设计一致。
- 内置字典下发方式：`DictTenantDataProvisioner implements TenantDataProvisioner`，`module()` 返回 `"dict"`，在系统租户上下文（`TenantContext.runAsSystem`）读出模板，按 `code` 只复制目标租户缺失的字典与字典项（`.../dict/tenant/DictTenantDataProvisioner.java:35-67`）；类注释明确"复制后字典完全归属目标租户，运行时不再回退系统租户"（21-26）。由 `TenantResourceProvisioner` 在开户流程中统一回调（`nebula-auth/.../service/impl/TenantResourceProvisioner.java:106`）。

**扩展点**

- 同步 SPI：`DictOperationHook`，12 个默认方法（`before/after × Create/Update/Delete × Type/Item`），api 层定义、core 用 `@ConditionalOnMissingBean` 兜底 `NoopDictOperationHook`（`DictHookConfiguration.java:18-22`）。调用点位于"既有校验之后、写库之前"（如 `DictServiceImpl.java:86、171`）与"写库之后、发事件之前同事务内"（92、184）。注意 remote 消费方注册 Hook 拦截不到远端写入（Hook 在真正执行写的一侧生效）。
- 领域事件：`AbstractNebulaEvent` 子类 + `@NebulaEventDefinition(module="dict", code="itemCreated"...)`（`.../event/DictItemCreatedEvent.java:9-15`），载荷自包含（id/dictCode/name/parentId/path/itemValue/sort/enabled），写成功后经 `NebulaEventPublisher.publish(...)` 发布（`DictServiceImpl.java:93-94、185-187` 等）。

**前端消费方式**

- 服务层封装：`web/src/services/dict.ts` 对应 `/api/dict/*`（测试断言见 `web/src/services/dict.test.ts:25,39,52` 等）。
- 全局缓存：`web/src/stores/dict-cache-store.ts` 以 `dictCode` 为 key 缓存 `DictItemData[]`，并用 `promise` 做同 code 请求去重（41-73），`reset()` 可整体清空。
- 组件：`web/src/components/dict-select/use-dict-items.ts` 把项转成选项：`label: item.name`、`value: item.itemValue`、`disabled: !item.enabled`、`tagColor`，并支持层级扁平化与 `Map<itemValue, item>` 反查（12-49）。
- **label 不按语言返回**：`DictController.listDictItems` 无 `locale`/`Accept-Language` 入参（`DictController.java:126-128`），`web/src/types/dict.ts:29-40` 也没有 locale 字段，前端直接显示后端存储的 `name` 单语文本。

**与「业务参数」的边界**

- 定位：字典 = 可选项全集（枚举/分类树），参数 = 当前选定的那个值/开关。参数表通过 `optionCode` 关联字典：`SystemParamEntity.optionCode`（`nebula-param/.../model/entity/SystemParamEntity.java:40`），`SystemParamServiceImpl` 注入 `IDictService` 并在保存前按字典校验取值（`.../service/impl/SystemParamServiceImpl.java:66、514-516`）。文档口径一致："字典模块负责维护可选项全集，参数模块负责维护当前选了哪个或哪些值"（`docs/projects/nebula/param/design-and-implementation.md:204`）。

### 1.3 对照与取舍结论

| 维度 | 行业通行做法 | NEBULA 现状 | 判断 |
|---|---|---|---|
| 模型 | type + item，value/label 分离 [1][2] | `sys_dict_type` + `sys_dict_item`，`code`/`item_value`/`name` | 一致 |
| 复用 | 全局选项 + 局部引用 [2][3] | 统一 `code` 命名空间，无 scope 字段 | 思路一致，缺"系统级只读"层 |
| 层级 | 一般无层级 [1][2] | `parent_id` + `path` 物化路径 | 自主增强，但只支持建树 |
| 租户 | 共享表 + tenant 列，禁"每租户一表" [5] | `tenant_id` + MyBatis 行级插件 + `(tenant_id, code)` 唯一键 | 与推荐一致 |
| 缓存 | cache-aside + 写后失效 [4] | `@Cacheable`/`@CacheEvict`，键 `dictCode::onlyEnabled`，带租户前缀 | 与推荐一致 |
| label | 面向用户的展示名 [2] | 单语 `name`，无 locale 入参 | 缺多语言维度 |

**A. 与主流一致之处**

1. type + item 两表、`code` 作稳定对外身份、`value`/`label`（`item_value`/`name`）分离 —— 与 [1][2][6] 完全同构；写路径把 value 翻成 label 的诉求可由 `GET /api/dict/items/dict/{dictCode}` 直接满足。
2. 选项带描述、颜色（`remark`、`tag_color`）、排序（`sort`）、启停（`is_enabled`），与 [1] 的典型属性清单、[2] 的项级元数据对齐。
3. "标准取值可复用"由统一的 `code` + 全局字典域承担，等价于 [2][3] 的 global choice 思路，避免了同值多份维护。
4. cache-aside 落地正确：读走 `@Cacheable`、写后 `@CacheEvict`（`DictServiceImpl.java:77-263`），符合 [4] 的"先写库后失效"顺序，无回填脏值窗口。
5. 多租户采用"共享表 + `tenant_id` 列 + 行级插件"，正是 [5] 推荐做法、且规避了 [5] 点名的"每租户一张表"反模式。
6. 缓存 key 已带租户前缀（`TenantAwareCache.java:74-81`），比多数开源实现（如 [6] 的单实例 cacheName+key）更强的多租户正确性。

**B. 差异与自主取舍**

1. **没有 scope/系统-租户覆盖模型，改用"开户时模板复制"。** 主流平台倾向"全局集合 + 局部引用"[3]；NEBULA 选择把系统租户当模板，开户时物理复制并切断回退（`DictTenantDataProvisioner.java:21-26`）。取舍判断：优点是租户可自由改字典且无运行时回退歧义、查询简单；代价是**系统字典后续升级不会下发给既有租户**，需要另建"模板增量同步"能力。
2. **树形字典是自主增强。** `parent_id + path` 的物化路径使区域/分类树与平铺枚举共用一套模型（`DictItemEntity` 注释、`DictServiceImpl.buildTree:274-301`），而 [1][2] 的字典/choice 模型本身并不含层级；这是针对中台"分类树"场景的合理扩表。但 `path` 只在创建时写一次、更新不改 `parentId`（`DictServiceImpl.java:206-211`），因此该模型目前只支持"建树"，不支持"移树"。
3. **缓存粒度：按字典编码整树缓存**（`order_status::true`），而非按单值缓存。参照 [4]，字典是"相对静态、读多写少"的典型适合缓存对象；按整个字典编码缓存更利于前端一次性拿全量选项，代价是任一字典项变更即整体失效（`allEntries=true`）。
4. **remote 模式无缓存。** `DictRemoteServiceImpl` 未加 `@Cacheable`（`DictRemoteServiceImpl.java:34-95`），缓存只在提供字典能力的一侧生效；这与"字典中心集中缓存、消费方轻量"的分工自洽，但与文档宣称的"模块内置缓存"在 remote 部署下不等价。
5. **前端自行做一层内存缓存**（`dict-cache-store.ts:41-73`），后端也缓存，形成两级；后端 TTL 300s，前端只在 `reset()` 时清，属于 [4] 提醒的"本地副本"风险区。

**C. 风险与待改进点（逐条给依据）**

1. **文档与代码/DLL 大面积漂移（高）。** `docs/projects/nebula/dict/design-and-implementation.md:66-110` 与 `overview.md` 声明 `sys_dict_type.status`、`sys_dict_item.status/default_flag/extra_json`；真实 DDL（`01-init-structure.sql:380-411`）与实体（`DictItemEntity`）无这些字段，只有 `is_enabled`，前端类型（`web/src/types/dict.ts:9-40`）同样没有 `defaultFlag/extraJson`。`ddl.md:44-50、134-138` 声明的 `uk_dict_type_code(code)` 与 `idx_dict_type_status(status)` 也不存在（真实为 `(tenant_id, code)`）。→ 按"文档与代码不一致以代码为准"处理。
2. **`nebula.dict.mode` 是无效配置（高）。** `configuration.md:16-56` 与 `design-and-implementation.md:361` 声称 `@ConditionalOnNebulaModuleMode` 按 mode 门控；实测全仓不存在该注解（`grep ConditionalOnNebulaModuleMode` 无命中），`DictLocalGateAutoConfiguration.java:14-18` 只有 `@AutoConfiguration/@ComponentScan/@MapperScan`，且 `nebula.dict.mode` 无任何代码读取（`nebula-dict-service/src/main/resources/application.yml` 里写了但没人用）。真正的 local/remote 切换靠 Maven 依赖（`nebula-app-starter/pom.xml:61` 引 local）。同时文档写"默认端口 17779"，实际 `server.port: 9901`。
3. **`dictItemByType` 缓存命名空间空转（中）。** 该名字只在 `DictCacheNames.java:11` 与 5 处 `@CacheEvict` 出现（`DictServiceImpl.java:79、124、162、196、226`），没有任何 `@Cacheable` 写入点，`DictServiceImpl.listDictItems` 只写 `dictItemTreeByType`（263-264）。测试仍按 `it_order_status::true` 对其做 evict（`DictPostgresRedisIT.java:43-44`），说明"平铺缓存"是遗留/未完成设计。
4. **"不允许环形引用"未实现（中）。** `DICT_ITEM_PARENT_CYCLE`（`DictErrorInfo.java:27`）从未被抛出；`DictItemDao.listDescendantsByPath`（`DictItemDao.java:72-80`）无调用方；`deleteDictItem` 只校验直接子节点（`DictServiceImpl.java:231`），删除有孙节点的中层节点会被"直接子节点存在"挡住（安全），但由于 update 不改 `parentId`，环只能靠库外写数据制造——文档（`design-and-implementation.md:9.2`）声称的环校验属于未兑现约束。
5. **`itemValue` 无唯一约束（中）。** 唯一键只覆盖 `(tenant_id, code)`（`01-init-structure.sql:389`），`sys_dict_item` 上无 `(tenant_id, dict_code, item_value)` 唯一键；而前端 `buildItemMap` 以 `itemValue` 为 Map 键（`use-dict-items.ts:38-49`），重复值会静默覆盖，value→label 反查随之错乱。参照 [2]"value 应保持唯一"的要求，建议补唯一索引或至少服务层校验。
6. **多实例缓存失效不自洽（中）。** 失效是本地实例内的 `@CacheEvict`，仓库内看不到跨实例失效广播（`nebula-base-cache` 无 pub/sub 失效实现），而字典服务默认 `nebula.cache.type: caffeine`（`nebula-dict-service/src/main/resources/application.yml`）。按 [4] 对"本地缓存私有副本"的判断，多副本部署下最长有 300s 脏读窗口，应显式要求生产走 Redis 或加失效广播。
7. **label 无 i18n（中）。** 仓库已有国际化机制：`sys_i18n_message(tenant_id, scope, message_key, locale)`（`docs/sql/unreleased/mysql/12-i18n-message.sql:11-25`）、`II18nMessageService`（`nebula-frontend/nebula-frontend-api/.../i18n/II18nMessageService.java`）与 `I18nOverrideProvider`；但字典 `name` 是单语自由文本，API 无 locale 入参、前端直接展示。行业页 [2] 只确认 label 面向用户，多语言 label 的权威做法未能从公开资料确认；从本仓库既有能力看，"`name` 存 message_key + 前端/网关按 locale 解析"是成本最低的补齐路径。

### 1.4 引用

1. Data dictionary — Wikipedia. https://en.wikipedia.org/wiki/Data_dictionary
2. Create a choice column — Microsoft Learn（Power Apps / Dataverse）. https://learn.microsoft.com/en-us/power-apps/maker/data-platform/custom-picklists
3. Create and edit choices (picklists) overview for Microsoft Dataverse — Microsoft Learn. https://learn.microsoft.com/en-us/power-apps/maker/data-platform/create-edit-global-option-sets
4. Cache-Aside pattern — Azure Architecture Center, Microsoft Learn. https://learn.microsoft.com/en-us/azure/architecture/patterns/cache-aside
5. Architectural approaches for storage and data in multitenant solutions — Azure Architecture Center, Microsoft Learn. https://learn.microsoft.com/en-us/azure/architecture/guide/multitenant/approaches/storage-data
6. RuoYi 字典工具类 `com.ruoyi.common.utils.DictUtils`（`getDictLabel`/`getDictValue` + `SYS_DICT_CACHE`/`SYS_DICT_KEY`）. https://raw.githubusercontent.com/yangzongzhuan/RuoYi/master/ruoyi-common/src/main/java/com/ruoyi/common/utils/DictUtils.java

> 代码/仓库证据（非 Web 引用，按仓库相对路径）：`docs/sql/init/mysql/01-init-structure.sql:380-411`、`nebula-dict/*/src/main/java/cn/cloudomni/nebula/dict/**`、`nebula-base/nebula-base-cache/src/main/java/cn/cloudomni/nebula/cache/{tenant/TenantAwareCache.java,config/DynamicTtlCacheManager.java}`、`nebula-base/nebula-base-mybatis/src/main/java/cn/cloudomni/nebula/mybatis/tenant/{NebulaTenantLineHandler.java,TenantTableRegistry.java}`、`web/src/{services/dict.ts,stores/dict-cache-store.ts,components/dict-select/use-dict-items.ts,types/dict.ts}`、`docs/projects/nebula/dict/*.md`。

## 2. 业务参数

> 调研范围：`nebula-param/`（api / core / local / remote / service）与 `docs/projects/nebula/param/`、`docs/sql/{init,0.3.0}/mysql`。
> 凡文档与代码冲突处，一律以代码与可执行 SQL 为准，并在文中标注漂移点。

### 2.1 行业通行做法（Web 调研）

**(1) 两类东西不要混为一谈：应用配置 vs 特性开关。**
十二要素把「配置」严格定义为随部署变化的部分，要求与代码彻底分离，并且不主张按 `development/test/production` 这类环境名把配置成组打包——那样会随部署数量增长产生组合爆炸，env var 应当彼此正交、逐项管理 [1]。Fowler 站点的特性开关长文则把「运行期改变系统行为」单列一类能力，按生命周期与动态性分成 Release / Experiment / Ops / Permissioning 四类开关，并明确指出：能静态就不动态（配置进源码与流水线最省事），只有 Ops / Permissioning 这类才需要运行期重配 [4]。这解释了为什么成熟中台通常把「部署配置」与「业务参数/开关」分成两套载体。

**(2) 配置中心的经典数据模型是「多级命名空间 + 发布版本」。**
Apollo 的模型是 `App(应用) → Cluster(集群) → Namespace(命名空间) → Item(key/value)`，另有 `Release`（发布记录，一次发布即该 namespace 全量快照）与 `Commit/Audit` [3]。Spring Cloud Config 则以 `{application}`（客户端 `spring.application.name`）、`{profile}`、`{label}`（服务端版本标签）三个变量参数化 `Environment`，并给出明确优先级：`foo-mysql.yml > application-mysql.yml > foo-dev.yml > application-dev.yml > foo.yml > application.yml`，多 profile 时「后列者胜」[2]。两者的共同点是：**覆盖关系是显式建模的层级，而不是靠 key 命名习惯**。

**(3) 覆盖优先级是产品的一部分，不是实现细节。**
Spring Boot 自身给出 15 级 `PropertySource` 顺序：默认属性 < `@PropertySource` < config data（`application.yml`）< 随机值 < 环境变量 < 系统属性 < JNDI < Servlet 参数 < `SPRING_APPLICATION_JSON` < 命令行参数 ……；配置文件内部再有 jar 内 < jar 外、无 profile < `application-{profile}`、`spring.config.import` 的导入项优先于引入它的文件 [5]。Fowler 还补充了「default + 环境覆盖 + per-request 覆盖（cookie/header）」的做法，并提醒环境级覆盖会削弱「同一制品同一配置走完流水线」的 CD 理想 [4]。

**(4) 动态生效的主流实现是长轮询 + 兜底轮询 + 本地快照。**
Apollo 客户端与服务端保持 HTTP 长轮询：`notifications/v2` 挂起请求（`Spring DeferredResult`），60 秒无变更返回 304；有变更立即返回变化 namespace，客户端再去拉最新值；同时客户端每 5 分钟兜底轮询（可上报本地版本，多数返回 304），并在本地文件系统缓存一份以应对服务端全挂 [3]。

**(5) 敏感配置的通行做法是「密文入库 + 前缀标记 + 服务端解密 + 失败按不可用处理」。**
Spring Cloud Config 用 `{cipher}` 前缀标记密文，服务端在返回客户端前解密；解密失败时不返回密文，而是把该 key 改名成 `invalid.<key>` 并给 `<n/a>`，理由是「避免密文被当成口令误用、进而泄漏」；同时提供 `/encrypt`、`/decrypt` 端点与对称/RSA 密钥，配合多密钥轮换 [6]。密钥放进 KMS/HSM 是该模式的常见企业化延伸，但具体各家是否强制走 KMS **未能从本次抓取的公开资料确认**。

**(6) 参数与字典/枚举的边界、以及「租户」这一维度的标准化程度。**
Apollo 用 namespace/cluster 做隔离，Spring Cloud Config 用 application/label/profile 做隔离；两者都没有把「租户」作为原生一等维度，中台里的「平台级 / 租户级 / 用户级」覆盖该由产品自己定义，**未能从公开资料确认存在统一的行业标准**。参数值「必须取自受控选项集合」这类需求（即参数引用字典/枚举）在本次抓取的权威文档中也**未见专门模式**，属于实现层常见组合。

### 2.2 NEBULA 的设计与实现

**(a) 分层结构（真实代码结构）**
- `nebula-param-api`：稳定契约。`ISystemParamService`、`Create/Update/SaveOrUpdateSystemParamByKeyCommand`、`ParamValueUpdateItem`、`PageSystemParamQuery`、`SystemParamDto/SystemParamDetailDto`、`SystemParamDataTypeEnum`、`ParamErrorInfo`、`ParamCacheNames`、`ParamButtonCodes`、`ParamApiCodes`、`SystemParamOperationHook`、三个 `SystemParam*Event`。
- `nebula-param-core`：`SystemParamServiceImpl`、`SystemParamDao`/`SystemParamMapper`、`SystemParamEntity`、`SystemParamDefinitions`、`SysParamCryptoScope`、`SystemParamCacheDefinitionConfiguration`、`ParamHookConfiguration`、`ParamTenantDataProvisioner`，以及两个运维作业 `ParamEncryptBackfillJobHandler` / `ParamEncryptRekeyJobHandler`。
- `nebula-param-local`：`SystemParamController`、`GeneralConfigController` + req/resp 模型 + `ParamLocalGateAutoConfiguration`。
- `nebula-param-remote`：`SystemParamFeignClient`、`SystemParamRemoteServiceImpl`、`ParamRemoteAutoConfiguration`、`ParamRemoteProperties`。
- `nebula-param-service`：`NebulaParamServiceApplication`（独立启动，`server.port=9902`，见 `nebula-param/nebula-param-service/src/main/resources/application.yml:2`）。

**(b) 核心表结构（以 `docs/sql/init/mysql/01-init-structure.sql:720-739` 为准）**

| 列 | 语义 |
|---|---|
| `id CHAR(32)` | UUID v7 主键 |
| `tenant_id CHAR(32)` | 租户 ID，非空 |
| `param_key VARCHAR(150)` | 参数键 |
| `param_name` / `description` | 名称、说明 |
| `param_value TEXT` | 参数值（敏感参数存 `enc:` 密文） |
| `is_encrypted TINYINT(1)` | **写意图**：该参数应以密文存储 |
| `data_type VARCHAR(20)` | `STRING/INT/DOUBLE/BOOLEAN/SINGLE/MULTIPLE` |
| `option_code VARCHAR(50)` | 字典选项编码（SINGLE/MULTIPLE 用） |
| `module_code VARCHAR(50)` | 分组用模块编码 |
| `is_builtin TINYINT(1)` | 内建参数不可删除 |
| `is_deleted TINYINT(1)` | 软删除（`@TableLogic`） |

唯一键 `uk_sys_param_key (tenant_id, param_key)`，索引 `(tenant_id, module_code)`、`(tenant_id, data_type)`。`is_encrypted` 由后续迁移 `docs/sql/0.3.0/mysql/03-sys-param-encrypted-flag.sql` 加入，脚本注释明确了「标记=写意图，`enc:` 前缀=存储事实，冲突信事实」的语义。全库只有这一张参数表，无平台级/用户级表。

**⚠️ 文档与代码的实质漂移（以代码为准）**：`docs/projects/nebula/param/ddl.md:16-47` 给出的 `sys_param` 含 `min_value/max_value/min_length/max_length/default_value/validator_regex/validator_message/render_enabled/placeholder/display_order/sensitive_flag/builtin_flag/editable_flag/visible_flag/deleted_flag` 且**无** `tenant_id`；`overview.md:92-112` 与 `design-and-implementation.md:96-125` 据此宣称「范围校验、长度校验、正则校验、可见性/可编辑性治理」。但 `SystemParamEntity`（`.../model/entity/SystemParamEntity.java:20-57`）只有 `paramKey/paramName/description/paramValue/dataType/optionCode/moduleCode/builtin/encrypted/deleted`，真实 DDL 同样没有上述列；`ddl.md` 自述来源 `nebula-param-service/src/test/resources/db/test/param-schema-mysql.sql` 已不存在（现存 `param-schema-h2.sql`、`param-schema-postgres.sql`）。结论：**范围/长度/正则/可见性/可编辑性在当前实现中不存在**。

**(c) 作用域与优先级：只有「租户」一层，没有层级覆盖**
- `sys_param` 在 `TenantTableRegistry` 中被登记为 TENANT 表（`nebula-base/nebula-base-mybatis/src/main/java/cn/cloudomni/nebula/mybatis/tenant/TenantTableRegistry.java:69`），`tenant_id` 由 `TenantBaseEntity` 自动填充（`@TableField(fill = FieldFill.INSERT)`），查询由 `NebulaTenantLineHandler` 自动追加 `tenant_id = ?`。
- 无用户级作用域（表中无 `user_id`），无「全局默认表 + 租户覆盖表」的双层结构：`getParamValueByKey` 在租户行缺失时回退到**代码内**默认值，并明确注释「不再回退到 `__system__` 模板租户」（`SystemParamServiceImpl.java:258-266`）。
- 平台级配置不落在本表：控制平面（平台管理端）的邮件等平台级参数走部署配置 `TenantProperties.email`，注释写明「不读取数据平面租户的 `sys_param`」（`nebula-base/nebula-base-common/src/main/java/cn/cloudomni/nebula/common/config/TenantProperties.java:75-81`）。
- `module_code` 只是分组标签（`listParamsByModule` 按它过滤，`SystemParamServiceImpl.java:245-256`），不构成命名空间层级。
- 结论：作用域 = 平台（部署配置，非本模块）/ 租户（本表）/ 无用户级；**不支持分组层级覆盖**，同 key 在全平台每租户等价。

**(d) 值类型与校验（真实实现）**
- 六种类型枚举见 `SystemParamDataTypeEnum`（另有 `numeric()`/`selectable()` 便捷判定）。
- 保存在 `validateBeforeSave` → `validateValueByDataType`（`SystemParamServiceImpl.java:517-548`）：`STRING` 不校验内容；`INT` 用 `Long.parseLong`、`DOUBLE` 用 `Double.parseDouble`、`BOOLEAN` 严格只接受 `true/false`；`SINGLE`/`MULTIPLE` 通过 `IDictService.listDictItems(optionCode, true)` 递归展平取 `itemValue` 集合，值不在集合内抛 `INVALID_PARAM_VALUE`，选项集合为空抛 `INVALID_PARAM_OPTIONS`（`SystemParamServiceImpl.java:596-641`）。
- 空值/null 直接放行（`!StringUtils.hasText(value)` 短路），因此「未配置」合法。`MULTIPLE` 用逗号分隔。
- 无 JSON 类型：JSON 配置按 `STRING` 承载（`ParamErrorInfo` 中 `INVALID_PARAM_RANGE(21006)`、`INVALID_PARAM_CONSTRAINT_TYPE(21008)` 在仓库内**无任何引用**，是设计收缩后的死码）。
- **参数与字典的边界**：字典（`nebula-dict`）负责维护「可选项全集」，参数只存 `option_code` 引用与当前选中值；校验方向是参数 → 字典（参数模块单向依赖 `IDictService`），字典不感知参数。

**(e) 敏感参数的加密与脱敏**
- 算法与密钥：`nebula-base-crypto`（AES-256-GCM），密钥只来自配置/环境变量 `NEBULA_CRYPTO_KEY_<id>`，空串表示「未下发」、加密能力降级为直通（`NebulaCryptoProperties.java:30-62`、`EnvKeyProvider.java:30-45`）。
- AAD 作用域集中在 `SysParamCryptoScope.of(paramKey)` → `CryptoScope.of("sys_param", "param_value", paramKey)`，即把表、列、参数键绑进 GCM 认证，读写两端必须一致。
- 判定与自愈：读取按**存储事实**（`enc:` 前缀）判定，标记为加密但值仍是明文时按明文直通并打 ERROR，下次写入自动加密（`readPlainValue`，`SystemParamServiceImpl.java:452-470`）；写入只在 `encrypted=true && 非空` 时加密（`encryptIfNeeded`，`:474-480`）；加密参数强制 `dataType=STRING`（`ENCRYPTED_REQUIRES_STRING`）。
- 脱敏返回：管理端详情对加密参数**只回传 `configured` 布尔**，`paramValue` 置 null（`toApiDetail`，`:225-243`）；更新时 `paramValue=null` 表示「不修改」，避免前端回填破坏密文（`:100-119`）。
- 事件与审计不泄密：三类事件 Payload 均不含 `paramValue`；控制器审计注解用 `excludeFields = {"paramValue","defaultValue"}`（`SystemParamController.java:53`、`:65`、`:112`）。
- 存量治理：`param.encrypt.backfill`（幂等，判据 `is_encrypted=1 AND param_value<>'' AND param_value NOT LIKE 'enc:%'`）与 `param.encrypt.rekey`（按密文信封 keyId 用当前密钥重加密，参数 `{"sourceKeyId":"1"}`）两个调度作业。

**(f) 缓存与热更新**
- 缓存名 `systemParamByKey`（`ParamCacheNames.SYSTEM_PARAM_BY_KEY`），TTL 由 `nebula.param.cache-ttl-seconds` 控制、默认 300 秒（`SystemParamCacheDefinitionConfiguration.java:18-21`）。
- 读路径：`SystemParamDao.getByParamKey` 上 `@Cacheable(cacheNames = "systemParamByKey", key = "#paramKey")`（`.../dao/SystemParamDao.java:30`），服务层 `getParamValueByKey`/`getBooleanParamByKey`/`getIntegerParamByKey` 全部经由它。
- 写路径：create 用注解 `@CacheEvict`（`SystemParamServiceImpl.java:73`），update/delete/saveOrUpdate/batch 用显式 `evictParamCache`（`:437-443`）；只有值真的变化才发 `SystemParamUpdatedEvent`。
- 后端：Redis 优先、Caffeine 回退（`DynamicCacheFactory.create`）；多租户开启时由 `TenantAwareDynamicTtlCache` 给物理 key 加 `tenantId::` 前缀（`nebula-base/nebula-base-cache/src/main/java/cn/cloudomni/nebula/cache/tenant/TenantAwareDynamicTtlCache.java`），因此缓存本身不会跨租户串值。
- 生效时延：Redis 共享后端时，写后逐出对其他节点立即生效；Caffeine 单机后端时各节点各自持缓存，最坏要等 TTL（默认 300s）。仓库内**没有任何** `SystemParam*Event` 的消费者（`grep` 无命中），即**没有广播失效/推送通道**，与 Apollo 的长轮询推送 [3] 完全不同。

**(g) 对外 API 与 remote 客户端**
- 本地 REST（`SystemParamController`，`@RequestMapping("/api/param")`）：`POST /`、`PUT /{id}`、`DELETE /{id}`、`GET /{id}`、`GET /key/{paramKey}/detail`、`PUT /key/{paramKey}`、`POST /page`、`GET /module/{moduleCode}`、`POST /batch-update-values`、`GET /key/{paramKey}`（原始字符串）、`GET /key/{paramKey}/boolean`、`GET /key/{paramKey}/integer`、`GET /key/{paramKey}/exists`。
- 页面级聚合：`GeneralConfigController`（`/api/general-config`，`GET` 读、`PUT` 写）把一屏配置聚合成 `GeneralConfigDto`，权限码 `PARAM_GENERAL_CONFIG_QUERY` / `PARAM_GENERAL_CONFIG_EDIT`，写入走 `batchUpdateParamValues`。
- 远程：`SystemParamFeignClient` 声明 `path = "/api/param/system-params"`（`SystemParamFeignClient.java:29`），由 `SystemParamRemoteServiceImpl` 实现 `ISystemParamService`。**注意**：本地控制器前缀是 `/api/param`，仓库内不存在 `/api/param/system-params` 的映射，remote 模式若无网关重写会 404 —— 属实现缺陷/待确认项。
- 模式切换：`ParamLocalGateAutoConfiguration` / `ParamRemoteAutoConfiguration` 均为无条件 `@AutoConfiguration`，实际由 Maven 依赖决定装配；`nebula.param.mode` 仅被 `NebulaModeResolver` 以 `nebula.{module}.mode > nebula.architecture.mode > local` 的优先级解析（`nebula-base/nebula-base-common/.../condition/NebulaModeResolver.java:38-48`），文档 `configuration.md` 把它描述成门控开关，与代码不符。

**(h) 扩展点**
- 同步 Hook：`SystemParamOperationHook` 五对 `before*/after*`（create / update / saveOrUpdateByKey / delete / batchUpdate）；`before*` 抛异常即中止且不发事件，`after*` 与写库同事务、抛异常回滚；默认实现 `NoopSystemParamOperationHook` 由 `ParamHookConfiguration` 以 `@ConditionalOnMissingBean` 注册。
- 领域事件：`SystemParamCreatedEvent`(`param-created`)、`SystemParamUpdatedEvent`(`param-updated`，带 `old*` 快照与 `valueChanged`)、`SystemParamDeletedEvent`(`param-deleted`)，经 `NebulaEventPublisher` 发布。
- 租户供给：`ParamTenantDataProvisioner implements TenantDataProvisioner`，建租户时调 `materializeTenantDefaults()` 把 `SystemParamDefinitions` 的 47 条内建定义物化为该租户自己的行（`SystemParamServiceImpl.java:269-285`）。

**(i) 启动期加载方式**
没有 Spring `Environment`/`PropertySource` 集成（param 模块内无 `PropertySource` 相关代码），参数是**运行期查询**：需要时调 `ISystemParamService.getParamValueByKey` 走 DAO + 缓存；启动期唯一的参数动作是「租户参数行物化」这类数据准备，而不是把参数注入 `Environment`。这与 Apollo 启动期把远端配置组装成 `PropertySource` 插到首位 [3]、进而纳入 Spring Boot 的 15 级优先级体系 [5] 的做法相反。

### 2.3 对照与取舍结论

**与主流一致的部分**
1. 中心化存储 + 稳定契约分层（api/core/local/remote/service），与行业「配置中心后端 + 客户端 SDK」的分层同构 [2][3]。
2. 按 key 缓存 + 写后失效，是「读多写少」配置场景的标准做法；有 `module_code` 分组、批量保存，对应特性开关文档里「结构化配置 + 管理 UI」的实践 [4]。
3. 敏感配置「密文入库 + 前缀标记 + 解密失败保守处理 + 不回传明文」的骨架与 Spring Cloud Config `{cipher}` 模式一致 [6]；额外用 `configured` 布尔与事件剥离值，安全性更强。
4. 承载功能开关（`BOOLEAN` + `login.*.enabled`、`*allow-register`）符合 Fowler 对 Ops/Release 开关「需要运行期重配」的判断 [4]。

**差异与取舍（以及为什么合理）**
1. **无 application/profile/label 三层命名空间**，改用 `tenant_id + module_code`。取舍：贴合多租户 SaaS（一份代码、按租户不同值），但代价是没有 Apollo 的 `Release` 概念 [3]——缺少「发布快照 / 灰度 / 一键回滚 / 变更审批」，历史只能靠审计日志与事件还原。
2. **只有租户单层，没有层级覆盖**。Apollo/Spring Cloud Config 的覆盖是显式层级 [2][5]，Fowler 还给出 default→env→per-request 三段覆盖 [4]。NEBULA 无法表达「全局默认值 + 某租户覆盖」以外的组合，也**不支持按用户灰度**（无用户级作用域），Permissioning/Experiment 类开关 [4] 在此模型下无处落地。
3. **主动失效而非推送**。不做长轮询/websocket，省掉了 Apollo 那套通知链路与本地快照兜底 [3]，但换来「变更生效时间不确定」：Redis 后端下是即时，Caffeine 后端下最坏 300s，且跨节点无广播。
4. **参数不进 `Environment`**。避免污染部署配置、避免「参数」与 12-factor 意义上的 deploy config 混淆 [1]，但也放弃了 `@Value`/`@ConfigurationProperties` 的透明绑定与刷新能力（目前刷新要靠自行重新读取）。
5. **加密在应用层而非配置中心/KMS**。与 `{cipher}` + 服务端解密 [6] 等价，但密钥治理靠环境变量 + 两个幂等作业，缺少托管 KMS 的自动轮换与访问审计（行业是否强制 KMS **未能从公开资料确认**）。
6. **参数—字典单向绑定**是本地化取舍：把「可选集合」外包给字典模块，保证选项集中治理，代价是参数校验与 `nebula-dict` 强耦合（remote 模式下字典不可用则 SINGLE/MULTIPLE 校验不可用）。

**风险与待改进点（按严重度）**
1. **文档与代码严重漂移**：`overview.md` / `ddl.md` / `design-and-implementation.md` / `business-capabilities.md` 仍在描述 `min_value/max_value/min_length/max_length/validator_regex/render_enabled/placeholder/display_order/sensitive_flag/editable_flag/visible_flag` 等**不存在**的字段，并据此宣称具备范围/长度/正则校验与可见性治理；`configuration.md` 把 `nebula.param.mode` 说成门控开关。新人或 AI 依文档开发会直接写错代码。
2. **Feign 路径不一致**：`SystemParamFeignClient` 的 `path = "/api/param/system-params"` 与本地 `@RequestMapping("/api/param")` 对不上，remote 模式存在 404 风险，需确认是否有网关改写。
3. **无跨节点缓存失效通道**：Caffeine 部署下参数变更最长 300s 才全局可见；对安全类开关（如关闭注册、锁定策略）是可用性/安全窗口。
4. **死错误码**：`INVALID_PARAM_RANGE(21006)`、`INVALID_PARAM_CONSTRAINT_TYPE(21008)` 无引用，易误导使用方以为存在范围/类型约束能力。
5. **缺失能力**：无 JSON 结构化类型（仅 STRING 承载）、无用户级覆盖、无发布快照与回滚、敏感参数不支持非 STRING 类型（合理但需在文档中说明）。
6. **参数键无命名规范校验**（形如 `module.feature.item` 仅靠约定），与 12-factor「正交、逐项管理」的理念相比，键空间治理依赖人工。

### 2.4 引用

1. The Twelve-Factor App — III. Config（Store config in the environment）— https://12factor.net/config
2. Spring Cloud Config — Environment Repository — https://docs.spring.io/spring-cloud-config/reference/server/environment-repository.html
3. Apollo 配置中心 — 总体设计（基础模型、Namespace/Release、长轮询推送、Spring 集成）— https://raw.githubusercontent.com/apolloconfig/apollo/master/docs/zh/design/apollo-design.md
4. Pete Hodgson / Martin Fowler — Feature Toggles (aka Feature Flags)（开关分类、Toggle Configuration、覆盖与 per-request override）— https://martinfowler.com/articles/feature-toggles.html
5. Spring Boot Reference — Externalized Configuration（PropertySource 优先级、profile、`spring.config.import`）— https://docs.spring.io/spring-boot/reference/features/external-config.html
6. Spring Cloud Config — Encryption and Decryption（`{cipher}` 前缀、解密失败处理、`/encrypt` `/decrypt`、多密钥轮换）— https://docs.spring.io/spring-cloud-config/reference/server/encryption-and-decryption.html

## 3. 定时任务

### 3.1 行业通行做法（Web 调研）

**控制面 / 执行面分离是主流架构。** XXL-JOB 采用"调度中心（中心式）+ 执行器（分布式）"两级结构：调度中心自研调度组件并支持集群部署保证调度 HA；执行器集群部署保证执行 HA；执行器周期性自动向注册中心注册，调度中心自动发现新执行器并触发，从而实现弹性扩容缩容——新机器上下线后"下次调度时将会重新分配任务" [1]。调度中心与执行器之间提供语言无关的 RESTful OpenAPI，第三方可用任意语言对接调度中心或实现执行器 [1]。Kubernetes 侧把同样的分离表达为 CronJob（只负责按时间表创建 Job）与 Job（负责管理 Pod）两级对象 [3]。

**任务定义落库 + 页面化 CRUD 是标配。** XXL-JOB 特性第一条即"支持通过 Web 页面对任务进行 CRUD 操作"，并支持"动态修改任务状态、启动/停止任务，以及终止运行中任务，即时生效" [1]。Quartz 的调度状态可持久化到 JDBC JobStore，集群节点的调度状态共享同一套表 [2]。

**路由与分片是分布式执行的两个独立维度。** XXL-JOB 在执行器集群下提供首个、最后一个、轮询、随机、一致性 HASH、最不经常使用、最近最久未使用、故障转移、忙碌转移等路由策略；路由策略选"分片广播"时，一次调度会广播触发集群中所有执行器，任务按分片参数分片执行，且分片以执行器为维度、支持动态扩容增加分片数 [1]。故障转移策略下某台执行器故障会自动 Failover 到正常节点 [1]。

**防重与一致性靠中心侧锁 + 状态机。** XXL-JOB 明确"调度中心通过 DB 锁保证集群分布式调度的一致性，一次任务调度只会触发一次执行" [1]。Quartz 集群只支持 JDBC-JobStore，各节点共享数据库，靠"谁先给 trigger 加锁谁触发"实现负载均衡，"每次触发只有一个节点执行"；节点失败时其余节点接管，但只有标记了 requests recovery 的 Job 会被重新执行；由于使用全集群范围的锁，节点数超过约三个后性能会衰减 [2]。

**阻塞、过期（misfire）、超时、重试是四组正交策略。** XXL-JOB 分别提供阻塞处理策略（单机串行默认、丢弃后续调度、覆盖之前调度）、调度过期策略（忽略、立即补偿触发一次）、任务超时控制（超时主动中断）、失败重试（自定义重试次数，分片任务支持分片粒度重试）与失败告警 [1]。Quartz 侧对应 `org.quartz.jobStore.misfireThreshold` 与各类 misfire 指令 [2]。

**执行语义是"至少一次"，因此幂等是使用方义务。** Kubernetes 文档直言 CronJob 的创建时机是近似的，"某些情况下可能创建两个 Job，也可能一个都不创建"，"因此定义的 Job 应当是幂等的"；并指出在 `startingDeadlineSeconds` 未设置且 `concurrencyPolicy` 为 `Allow` 时 Job"至少运行一次" [3]。并发控制由 `concurrencyPolicy` 三态表达：`Allow`（默认，允许并发）、`Forbid`（跳过本次）、`Replace`（替换正在运行的那次），且该策略只作用于同一 CronJob 创建的 Job [3]。

**历史保留区分"条数"与"天数"两种口径。** Kubernetes 用 `.spec.successfulJobsHistoryLimit`（默认 3）与 `.spec.failedJobsHistoryLimit`（默认 1）按条数保留，置 0 表示不留 [3]。XXL-JOB 用 Rolling 实时日志在线查看调度结果与执行器完整输出日志 [1]。行业里没有统一口径：按条数（K8s）、按天数（多数执行器本地日志清理）、或按业务表归档。

**暂停语义需要显式定义。** K8s 的 `.spec.suspend` 只影响后续执行、不影响已启动 Job；暂停期间错过的计划算作 missed，恢复时只补最近一次错过的计划，更早的不补 [3]。这也是"暂停/恢复后是否补偿"最常被踩的语义坑。

**Cron 表达式方言不统一。** K8s 用 5 字段标准 cron，支持 `@monthly` 等宏与 `.spec.timeZone`，且显式拒绝在 schedule 里写 `CRON_TZ`/`TZ` [3]；Quartz 用 6 或 7 字段（含秒、可选年），支持 `?`、`L`、`W`、`#` 等扩展字符 [4]。所以"页面上的 Cron 输入框"在换引擎时不是等价迁移。

**多租户不是调度引擎的原生能力。** XXL-JOB 的权限模型是"执行器维度进行权限控制，管理员拥有全量权限，普通用户需要分配执行器权限"，用户角色只有管理员与普通用户两种 [1]；Quartz 集群是一组节点共享一套 `QRTZ_*` 表 [2]。两者都没有"任务按租户归属"的原生模型，租户隔离需在上层控制面实现——公开资料中未见 XXL-JOB / Quartz 内置租户维度（该结论基于上述两处官方描述的边界，更细的"多租户最佳实践"未能从公开资料确认）。

**进程内 `@Scheduled` 仍是基础设施轮询的合理选择。** Spring 提供 `TaskScheduler` / `TaskExecutor` 抽象并用它们承载 Quartz 集成 [5]；`@Scheduled` 跑在单进程内，没有路由、注册、执行留痕与跨实例互斥语义，只适合"本实例自扫"的轻量轮询。

**小结：行业方案的能力清单（调研得出的"该有的东西"）**

| 能力 | XXL-JOB [1] | Quartz [2] | K8s CronJob [3] |
|---|---|---|---|
| 控制面/执行面分离 | 调度中心 + 执行器 | 无（库即控制面） | CronJob 建 Job |
| 执行器注册发现 | 周期性自动注册 + 手动录入 | 无 | 无（Pod 由 Job 管理） |
| 集群 HA | 调度中心集群 + 执行器集群 | 仅 JDBC JobStore，共享库加锁 | 控制器自身 HA |
| 路由策略 | 9 种（首个/轮询/随机/HASH/故障转移…） | 无 | 无 |
| 分片广播 | 有，支持动态分片 | 无 | 无 |
| 阻塞处理 | 串行/丢弃后续/覆盖之前 | 并发由线程池决定 | concurrencyPolicy 三态 |
| 过期（misfire）补偿 | 忽略 / 立即补偿一次 | misfireThreshold + 指令 | startingDeadlineSeconds |
| 自动失败重试 | 可配置次数，分片粒度 | 无 | 由 Job 的 backoffLimit 表达 |
| 执行留痕/日志 | 执行日志表 + Rolling 实时日志 | JobListener 自行实现 | Job/Pod 状态对象 |
| 历史保留 | 日志表按策略清理 | 由业务表自行管理 | historyLimit 按条数 |
| 租户维度 | 无（仅执行器级权限） | 无 | 无（靠 namespace 近似） |

### 3.2 NEBULA 的设计与实现

**模块结构。** 8 个子模块，边界清晰（`nebula-scheduler/pom.xml`）：
`nebula-scheduler-api`（注解 + DTO/Command/Query + `INebulaJobHandler` + `ISchedulerJobService`）、
`nebula-scheduler-engine-spi`（引擎契约）、
`nebula-scheduler-engine-quartz`、`nebula-scheduler-engine-xxl`（两个引擎插件）、
`nebula-scheduler-core`（实体/Dao/注册表/分发/状态机/租户联动/DDL）、
`nebula-scheduler-local`（`SchedulerController` + Req/Resp）、
`nebula-scheduler-remote`（`SchedulerFeignClient` / `SchedulerRemoteServiceImpl`）、
`nebula-scheduler-service`（独立部署组合根）。

**编程模型与注解。** 业务侧实现 `cn.cloudomni.nebula.scheduler.service.INebulaJobHandler#execute(NebulaJobContext)`，类上标 `@NebulaScheduledJob`（`nebula-scheduler-api/.../annotation/NebulaScheduledJob.java`），字段为 `code / name / cron / description / executionTarget / paramClass / defaultParamJson / enabled`。执行上下文 `NebulaJobContext` 提供 `jobCode`、`requestId`、`triggerSource`、`retryIndex`、`operatorId/Name`、`scheduledFireTime`、`rawParam` 与 `getParamAs(Class)`。返回 `NebulaJobResult`。业务代码不直接依赖 XXL-JOB 注解。

**核心表结构。** DDL 在 `nebula-scheduler-core/src/main/resources/db/schema/02-scheduler-schema-{mysql,pgsql}.sql`，同时进入 `docs/sql/init/mysql/01-init-structure.sql:745` 与 `:767`（`SchedulerSchemaCompatibilityTest` 校验两方言列集一致）。
- `scheduler_job`：`tenant_id`（NOT NULL，`CHECK (tenant_id <> '')`）、`job_code`、`job_name`、`description`、`handler_bean_name`、`param_class_name`、`cron_expr`、`enabled`、`execution_target`、`engine_job_ref`、`manual_trigger_enabled`、`param_override_enabled`、`default_param_json`、`timeout_ms`；唯一键 `uk_scheduler_job_code (tenant_id, job_code)`。
- `scheduler_job_run`：`tenant_id`、`request_id`、`job_code`、`trigger_source`、`run_status`、`engine_execution_ref`、`final_param_json`、`manual_reason`、`operator_id/name`、`retry_index`、`result_message`（LONGTEXT）、`result_json`、`terminate_reason`、`terminated_by`、`timeout_ms`、`duration_ms`、`trigger_time/start_time/finish_time/terminated_at`；唯一键 `uk_scheduler_job_run_request_id (tenant_id, request_id)`，另有 `(tenant_id, job_code)`、`(tenant_id, run_status)`、`(tenant_id, create_time)` 索引。

**控制面 API。** `SchedulerController`（`nebula-scheduler-local/.../controller/SchedulerController.java`），基路径 `/api/scheduler`：
`GET /jobs`（:61）、`POST /jobs/page`（:69）、`GET /jobs/{jobCode}`（:77）、`PUT /jobs/{jobCode}`（:88）、`POST /jobs/{jobCode}/trigger`（:101）、`POST /job-runs/page`（:114）、`GET /job-runs/{requestId}`（:122）、`GET /job-runs/{requestId}/logs`（:130）、`POST /job-runs/{requestId}/terminate`（:141）、`POST /job-runs/{requestId}/retry`（:160）、`POST /job-runs/{requestId}/rerun`（:178）、`POST /jobs/{jobCode}/enable`（:196）、`POST /jobs/{jobCode}/disable`（:207）。
写操作统一带 `@NebulaAudit` 与 `@NebulaPermission`（`SCHEDULER_JOB_MANAGE` / `SCHEDULER_JOB_TRIGGER`，见 `SchedulerButtonCodes`）。错误码 `SchedulerErrorInfo` 占 `27001`–`27014`，含 `TERMINATION_UNSUPPORTED`、`TENANT_INACTIVE`。前端消费方为 `web/src/services/scheduler.ts` 与 `web/src/pages/system/monitor/scheduled-task/`，页面支持改 `jobName / description / cronExpr / enabled / defaultParamJson`。

| 能力 | 接口 | 权限码 | 行为 |
|---|---|---|---|
| 列表/分页/详情 | `GET /jobs`、`POST /jobs/page`、`GET /jobs/{code}` | 仅登录 | 读 `scheduler_job` |
| 改 Cron / 改参数 | `PUT /jobs/{code}` | MANAGE | 落库后 reconcile 到引擎 |
| 启用 / 停用 | `POST /jobs/{code}/enable`、`/disable` | MANAGE | 改 `enabled` 后 `resume`/`suspend` |
| 立即执行 | `POST /jobs/{code}/trigger` | TRIGGER | 建 PENDING run → `engine.trigger` |
| 执行留痕 | `POST /job-runs/page`、`GET /job-runs/{id}`、`/logs` | 仅登录 | 读 `scheduler_job_run` |
| 终止 | `POST /job-runs/{id}/terminate` | MANAGE | `RUNNING→TERMINATING`，引擎不支持则抛 27013 |
| 重试 / 重跑 | `POST /job-runs/{id}/retry`、`/rerun` | MANAGE | 复用 `triggerNow` 新建 run |

**引擎 SPI 与双引擎。** `SchedulerEngine` 只有 6 个方法：`reconcileDefinition`、`trigger`、`terminate`、`removeDefinition`、`suspend`、`resume`，入参出参均为不可变 record（`SchedulerEngineReconcileRequest` 等）。`SchedulerEngineSelectionAutoConfiguration` 校验 `nebula.scheduler.engine` 只允许 `xxl|quartz`，并要求容器内**恰好一个** `SchedulerEngine` 候选，否则启动失败。
- 默认引擎 Quartz：`SchedulerProperties.engine = "quartz"`（:29）；`QuartzSchedulerEngineAutoConfiguration` 默认 `org.quartz.jobStore.class=org.quartz.simpl.RAMJobStore`、线程池 5、`instanceId=AUTO`，并允许用 `org.quartz.*` 覆盖。进程内单节点，无集群语义；`terminate` 在集群模式下直接抛 `TERMINATION_UNSUPPORTED`（`QuartzSchedulerEngine.java:106`）。
- 可选引擎 XXL：`XxlSchedulerEngine` 通过自造 JSON 载荷调用 Admin OpenAPI（addJob/updateJob/removeJob/startJob/stopJob/triggerJob）。`XxlSchedulerEnginePayloadMapper` 强制 `executorHandler = dispatcherHandlerName`、`executorParam = {"jobCode":...}`、`executorRouteStrategy = FIRST`（:65）、`executorBlockStrategy = SERIAL_EXECUTION`、`executorFailRetryCount = 0`（:70）、`glueType = BEAN`、无 Cron 时 `scheduleType = NONE`（:62）。`jobGroup` 由 `nebula.scheduler.xxl.job-group-mapping[executionTarget]` 解析，缺失或非正数在发请求前失败（:83）。执行侧只有**一个** `@XxlJob("nebulaSchedulerDispatcher")` handler（`NebulaSchedulerXxlExecutor`），用 `requestId` / `jobCode` 区分具体任务，`engineExecutionRef` 取 XXL 日志文件名。

实际存在（`SchedulerProperties` 为唯一真源）的配置项：

| 配置 key | 默认值 | 位置 |
|---|---|---|
| `nebula.scheduler.mode` | `local` | `SchedulerProperties:22` |
| `nebula.scheduler.engine` | `quartz` | `SchedulerProperties:29` |
| `nebula.scheduler.definition-sync.enabled` | `true` | `:61` |
| `nebula.scheduler.definition-sync.startup-failure-policy` | `DEGRADED` | `:67` |
| `nebula.scheduler.xxl.enabled` | `false` | `:96` |
| `nebula.scheduler.xxl.admin-addresses` / `appname` / `access-token` | 空 / `nebula-scheduler` / 空 | `:102` 起 |
| `nebula.scheduler.xxl.job-group-mapping` | 空 Map | `:113` |
| `nebula.scheduler.xxl.executor-route-strategy` | `FIRST` | `:131` |
| `nebula.scheduler.xxl.executor-block-strategy` | `SERIAL_EXECUTION` | `:137` |
| `nebula.scheduler.xxl.misfire-strategy` | `DO_NOTHING` | `:143` |
| `nebula.scheduler.xxl.log-retention-days` | `30` | `:175` |
| `nebula.scheduler.xxl.dispatcher-handler-name` | `nebulaSchedulerDispatcher` | `:181` |
| `org.quartz.*` | 引擎自定（默认 RAMJobStore） | `QuartzSchedulerEngineAutoConfiguration` |

**注册与运行期真源。** 两段式：
1. `SchedulerJobRegistry` 实现 `SmartInitializingSingleton`，在 `afterSingletonsInstantiated()`（:38）里 `getBeansOfType(INebulaJobHandler.class)` 扫注解（`AopUtils.getTargetClass` + `AnnotationUtils.findAnnotation`），按 `code` 建立内存注册表。
2. `SchedulerJobSyncRunner` 实现 `ApplicationRunner`，受 `nebula.scheduler.definition-sync.enabled`（默认 true）控制，失败策略 `nebula.scheduler.definition-sync.startup-failure-policy = DEGRADED|FAIL_FAST`（默认 `DEGRADED`，此时只把健康贡献器 `schedulerDefinitionSync` 置 DOWN，不阻断启动）；启动期无请求上下文，故显式 `TenantContext.runAs(nebula.tenant.default-tenant-id, ...)`（:59–67）。
3. `SchedulerJobServiceImpl#syncAnnotatedJobs()`（:297）是**非破坏性合并**：新任务插入；已存在的行只覆盖 `job_name / handler_bean_name / param_class_name`，`cron_expr`、`execution_target`、`default_param_json` **仅在库中为空时才回填**，`enabled` 从不被注解覆盖。这确立了"注解提供默认值、`scheduler_job` 是运行期真源"的规则；每次落库前后都调 `synchronizeJobDefinition()`（:442）把定义 reconcile 到引擎并回填 `engine_job_ref`。

**多租户与分布式语义。** 任务**按 tenant 维度隔离**，不是平台级共享：真源表带 `tenant_id`，唯一键以 `tenant_id` 为前缀；Quartz 的 JobKey/TriggerKey 用 `definitionRef = tenantId + ":" + jobCode`（`QuartzSchedulerEngine.java:199`），`docs/spec/12-multitenancy.md` 明确 `QRTZ_*` 物理表不加 `tenant_id`，"租户进 JobKey/TriggerKey"；`NebulaQuartzJob` 从 JobDataMap 取 `tenantId` 后 `TenantContext.runAs` 还原租户上下文再分发。租户生命周期联动的三层收口：`SchedulerTenantStatusListener`（状态非 ACTIVE 时 `suspendTenantJobs`，恢复 ACTIVE 时只恢复仍 enabled 且有 Cron 的任务；系统租户与单租户模式跳过）、`ISchedulerTenantJobService`（:346/:366）、以及执行前 `TenantActiveChecker` 兜底（`SchedulerDispatchService.java:118`、`triggerNow` 抛 `27014 TENANT_INACTIVE`），自动触发遇到不可用租户把本次运行记为 `SKIPPED` 而不是静默不执行。
防重靠状态机而非分布式锁：`markRunStarted` 用条件更新 `WHERE request_id=? AND run_status='PENDING' AND (engine_execution_ref IS NULL OR ='')`，更新 0 行即"重复或状态不满足"幂等跳过（`SchedulerDispatchService.java:123`）；`markRunCompleted` 同样只允许从合法前置状态迁移。**没有分片广播、没有执行器路由选择、没有跨实例抢占**——分布式一致性完全依赖底层引擎（Quartz 侧只有单节点；XXL 侧交给 Admin 的 DB 锁）。

**失败重试与幂等约束。** 重试是**平台侧手动**语义：`POST /job-runs/{requestId}/retry` 只允许 `FAILED` 的历史实例，`rerun` 不校验状态；两者都委托 `triggerNow` 新建一条 `PENDING` run。运行状态机为 `PENDING→RUNNING→SUCCESS/FAILED/TIMEOUT`，终止走 `RUNNING→TERMINATING→TERMINATED`，租户不可用走 `SKIPPED`。超时用 `FutureTask` + `future.get(timeoutMs)` + `cancel(true)` 实现，`timeout_ms` 优先取 run、再取 job、最后 30000ms 默认（`SchedulerDispatchService.java:133/201`）。幂等是**业务 handler 的义务**，平台只保证"同一 `request_id` 不会被并发执行两次"。

**执行留痕。** `scheduler_job_run` 是留痕真源，`engine_execution_ref` 存 Quartz `fireInstanceId` 或 XXL 日志文件名；`result_message` 已从 `VARCHAR(512)` 扩为 TEXT（changelog:126），失败时落异常链类名+message（`describeFailure`，不含堆栈）；日志查询走 `GET /job-runs/{requestId}/logs`（`SchedulerJobLogService`）。**Nebula 自身没有对 `scheduler_job_run` 做任何保留期或清理**：仓库内唯一的保留配置是 `nebula.scheduler.xxl.log-retention-days`（默认 30，`SchedulerProperties.java:175`），它只作用于 XXL 执行器的本地日志文件。

### 3.3 对照与取舍结论

**与主流一致的**
1. 控制面/执行面分离、引擎可插拔：与 XXL-JOB 的"调度中心 + 执行器"、K8s 的 CronJob/Job 两级对象同构 [1][3]。
2. 任务定义落库 + 页面化启停/调频/立即执行 + 执行留痕表：对应 XXL-JOB 的 Web CRUD 与动态启停、Quartz JDBC JobStore 的持久化思路 [1][2]。
3. 注解声明 + 启动同步，等价于"代码定义身份与默认值、控制面管运行态"，是业内避免"改 Cron 要发版"的常见解法 [1]。
4. misfire 选择 `withMisfireHandlingInstructionDoNothing()`（`QuartzSchedulerEngine.java:191`），与 XXL-JOB"忽略"策略、K8s `Forbid`/missed 语义同向 [1][3]。
5. 明确承认"至少一次 + 业务必须幂等"，与 K8s 的官方告诫一致 [3]。

**差异与取舍**
1. **默认引擎选 Quartz(RAM) 而非 XXL-JOB**：换来零外部部署、单进程可跑（对模板仓/fork 用户友好），代价是**没有 HA、没有路由、没有分片、没有集群**。README 已如实写明"single-node，不提供集群部署语义"，且集群配置下拒绝终止。这是有意识的取舍，但意味着"分布式调度"能力要真正生效必须切 XXL 并独立部署 Admin。
2. **XXL 原生能力被大面积关闭**：`executorRouteStrategy` 固定 `FIRST`、`executorFailRetryCount` 固定 `0`、未使用分片广播（`SHARDING_BROADCAST` 在 `nebula-scheduler/` 内 grep 无命中）。理由是"平台统一一个 dispatcher handler + `jobCode` 区分任务"的控制面抽象更利于留痕与治理，但代价是 [1] 中列出的路由/分片/故障转移/执行器级重试全部不可用，只剩 `SERIAL_EXECUTION` 串行阻塞策略。
3. **重试从"引擎自动"降级为"人工触发"**：XXL 的失败重试能力被强制置 0，改为页面手动 retry/rerun。好处是每次重试都有独立的 `request_id` 与留痕，坏处是没有自动退避重试，瞬时故障需要人工介入。
4. **幂等靠状态机 + 唯一键**：`uk(tenant_id, request_id)` + `PENDING→RUNNING` 条件更新，思路接近 XXL-JOB 的 DB 锁"一次调度只触发一次" [1]，但作用域是单条 run，不是跨实例调度抢占。
5. **多租户是真隔离，而非主流引擎的原生能力**：租户进真源主键、进 Quartz JobKey、进 `TenantContext`，这是本仓库相对 XXL-JOB（执行器维度权限 [1]）/Quartz（共享 `QRTZ_*` [2]）自己补的一层。

**风险或待改进点**
1. **该能力缺乏独立文档（事实）**：`docs/projects/nebula/` 下没有 `scheduler/` 目录（现有只有 auth/design/dict/extensibility/frontend/mobile/notify/param/release/spec/storage/tenant），`docs/publish/cludix-doc/` 侧边栏无任何 scheduler 条目，`changelog.md` 里也只有零散条目。全部设计语义目前承载在 `nebula-scheduler/README.md` —— 而按根 `AGENTS.md`，模块内 README 只应保留"构建与本地运行"。**这是最需要补的缺口。**
2. **文档与代码不一致（以代码为准）**：
   - `nebula.scheduler.xxl.sync-enabled` **不存在**。`SchedulerProperties.XxlProperties` 无 `syncEnabled` 字段（全文只剩 `enabled / adminAddresses / appname / jobGroupMapping / jobAuthor / alarmEmail / executorRouteStrategy / executorBlockStrategy / misfireStrategy / address / ip / port / accessToken / logPath / logRetentionDays / dispatcherHandlerName`）。实际行为是：只要 `nebula.scheduler.engine=xxl`，定义同步就**无条件**发生，没有独立开关。README §5.4/§5.5/§7/§8 的四处描述均失效，`docker-compose`/`application.yml` 若照抄会静默无效（Spring Boot 默认忽略未知键）。仓库内 `.omo/drafts/scheduler-engine-plugin-refactor.md:42` 已记录同一问题。
   - README §5.6 称 `name`/`description` 页面不可改、`enabled` 只能走 enable/disable；但 `UpdateSchedulerJobReq` 实际含 `jobName`、`description`、`enabled`，`SchedulerJobServiceImpl#updateJob`（:122）会接受并落库，前端 `web/src/pages/system/monitor/scheduled-task/index.tsx:132` 也确实提交 `jobName` 与 `enabled`。
   - README §4 只列了 7 个接口，`SchedulerController` 实际有 13 个（含 `jobs/page`、`job-runs/{id}`、`/logs`、`/terminate`、`/retry`、`/rerun`）。
   - `NebulaSchedulerXxlExecutor` 的 handler 名 `@XxlJob("nebulaSchedulerDispatcher")` 是**硬编码字面量**，而 `nebula.scheduler.xxl.dispatcher-handler-name` 配置项只用于返回 `dispatcherHandlerName()` 与载荷字段；把配置改成别的值会让 Admin 侧 handler 名与执行器注册的注解名不一致。
3. **多租户语义的实际边界**：启动同步只跑默认租户（`SchedulerJobSyncRunner.java:59-67`），而 `scheduler_job` 是租户表、`uk` 以 `tenant_id` 打头。也就是说**其他租户在启动后不会有任何任务定义行**。代码里没有"新租户创建时批量物化平台任务定义"的逻辑（`suspendTenantJobs/resumeTenantJobs` 只操作已有行）。`docs/spec/12-multitenancy.md` 的租户表清单也没有规定 `scheduler_*` 的物化规则。这是需要明确的语义缺口：要么任务本质是"平台级模板 + 租户自己启用"，要么需要开户时物化。
4. **与 XXL-JOB 原生能力的重叠区是最大的治理风险**：XXL Admin 控制台本身可改任务/启停/改 Cron/终止，而 Nebula 把 `scheduler_job` 当作运行期真源、只在启动同步与页面写操作时单向 reconcile。人工在 Admin 改过之后，Nebula 侧不知道，下次启动同步会用库里的值覆盖回去（`addJob/updateJob` 全量字段），形成"回弹"。README §7 只描述了 Nebula→XXL 方向，没有描述反向检测/漂移报告。
5. **`scheduler_job_run` 无保留策略**：长期运行会无限增长。行业有按条数（K8s history limit 默认 3/1 [3]）和按天数两种现成口径，本仓库两者都没有，也没有归档任务；`retry_index` 恒为 0、`TriggerSourceEnum.RETRY` 定义但从未使用（重试走 `MANUAL`），说明"重试链"这一维度尚未真正建模。
6. **`resumeTenantJobs` 不补历史**：租户恢复可用后只 resume Triggers，暂停期间错过的触发不会补偿。这与 K8s `suspend` 的"只补最近一次 missed"不同 [3]，但对业务任务通常更安全，建议在文档中显式写成契约。
7. **Cron 方言与引擎绑定**：页面允许直接编辑 `cron_expr`，Quartz 用 6/7 字段（含秒）[4]、XXL 用其自身 cron 解析、K8s 用 5 字段 [3]。切引擎时既有表达式不保证等价，当前没有校验/转换层（`SchedulerJobParamSchemaService` 只管参数 JSON）。

### 3.4 引用

1. XXL-JOB 官方仓库 README（架构定位、注册中心、路由策略、分片广播、阻塞/过期策略、失败重试、DB 锁一致性、权限模型）— https://github.com/xuxueli/xxl-job
2. Quartz Configuration Reference — Configure Clustering with JDBC-JobStore（集群仅 JDBC JobStore、共享库加锁、单一节点触发、fail-over 与 requests recovery、锁争用导致的节点数上限、misfireThreshold）— https://www.quartz-scheduler.org/documentation/quartz-2.3.0/configuration/ConfigJDBCJobStoreClustering.html
3. Kubernetes Documentation — CronJob（CronJob/Job 两级、concurrencyPolicy Allow/Forbid/Replace、startingDeadlineSeconds、suspend、successfulJobsHistoryLimit/failedJobsHistoryLimit、至少一次与幂等要求、timeZone 与 5 字段 cron）— https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/
4. Quartz Cron Trigger Tutorial（6/7 字段 cron 格式与 `?` / `L` / `W` / `#` 扩展字符）— https://www.quartz-scheduler.org/documentation/quartz-2.3.0/tutorials/crontrigger.html
5. Spring Framework Reference — Task Execution and Scheduling（`TaskScheduler` / `TaskExecutor` 抽象与 Quartz 集成）— https://docs.spring.io/spring-framework/reference/integration/scheduling.html

## 4. 附件存储

### 4.1 行业通行做法（Web 调研）

**（1）上传路径：代理中转 vs 预签名直传。** 主流对象存储都提供两种模式。代理中转（proxy upload）指客户端把字节交给业务服务，由服务端写入存储；预签名直传（direct upload）指业务服务只签发一个短时有效的 PUT URL 或 POST 表单，客户端直接与服务端之外的存储交互，从而"让对方在没有云凭据的情况下上传对象"[2][4]。AWS 明确把预签名 URL 定位为**不带凭据的能力委派**：URL 的能力上限由签发者权限决定，等同 bearer token，因此必须保护[2][6]。

**（2）直传的代价与对应的限制手段。** 直传把字节绕过了业务进程，服务端无法再检查内容，因此业界的补偿做法是：把约束前置到签名策略里（POST policy 的 object key 前缀、响应头条件、大小区间等），并用 STS 临时凭证 + 最小权限 IAM 策略替代长期 AK[4][8]；同时对有效期做强收敛——预签名 URL 默认按分钟级设置，AWS 甚至建议用 `s3:signatureAge` 把签名年龄硬限在 15 分钟量级[7]。文档还提示：用临时凭证签出的 URL 会在凭证过期或撤销时一并失效，实际有效期取"配置到期时间"与"凭证有效期"的较小者[2]。

**（3）大文件：分片 / 可续传。** 对象存储侧的标准做法是 multipart upload：init → upload part（可乱序、可并行、单片失败只重传该片）→ complete，建议 100 MB 以上走分片；传输中断不一定要从头开始。同时强调"未完成的 multipart 上传必须显式 complete 或 abort，否则持续计费"，推荐用生命周期规则 `AbortIncompleteMultipartUpload` 自动清理[3]。这实际上是"临时态的垃圾回收"在存储侧的标准答案。

**（4）上传内容校验（服务端视角）。** OWASP File Upload Cheat Sheet 给出一组硬性建议：**只白名单允许的扩展名**；**不信任 Content-Type 头**（可伪造），应结合文件签名（magic bytes）与内容校验；文件名不要用用户输入，改为服务端生成（UUID），并限制长度与字符集；统一设置文件大小上限；文件应存放在 Web 根目录之外、独立主机上；有条件时过一遍杀毒/沙箱与 CDR（PDF/DOCX 等），并防 CSRF[1]。注意：这些检查的前提是**字节经过服务端**——纯直传架构里它们只能退化为"签名策略约束 + 事后异步扫描"。

**（5）多租户隔离：bucket / 账号 / 前缀。** OWASP 多租户手册把对象区分为 global / tenant-scoped / user-scoped，并要求"用 tenant-aware object key、bucket、account 或可执行的存储策略做分区"，并明确指出**仅靠命名或前缀本身不构成授权边界**；同时应校验 tenant 标识的规范格式、拒绝 `..` 与路径分隔符逃逸；上传、下载、删除、签发 URL 前都要对"确切租户 + 对象 + 操作"授权；签名 URL 应限定对象与操作、有合理过期与吊销模型；租户删除必须用精确前缀边界（`tenants/acme/` 而非 `tenants/acme`），并考虑版本/副本/备份[5]。

**（6）元数据表、去重与引用计数、访问域名。** "元数据表 + 对象键"分离、按 `hash+size` 去重物理内容、删除时按引用计数决定是否回收二进制，是对象存储附件系统的常见工程做法；**本次调研的公开文档未给出逐条规范，故不单独引用**。自定义访问域名（CDN / 自有域名）同样是主流做法，且签名覆盖 Host、签发地址与实际访问域名必须一致，否则会 `SignatureDoesNotMatch`；该结论在本次调研的公开文档中未取得权威原文（仓库内 `docs/plan/tencent-cos-custom-download-domain.md` 2.1 节记录了同一实测结论）。

**（7）检索与来源局限。** 本环境 DuckDuckGo / Google / Brave / searx / mojeek 均被拦截，Bing 中文站返回与英文关键词无关的本地化结果，因此结论主要来自直接抓取权威文档原文。阿里云 OSS、腾讯云 COS、MinIO 中文/英文帮助页在本环境返回非 HTML 内容或被跳转拦截，**其直传、预签名与自定义域名的官方细节未能从公开资料确认**，下文只以 AWS 同构能力作类比，不代其立论。

### 4.2 NEBULA 的设计与实现

#### 4.2.1 模块与 SPI 抽象

`nebula-storage/` 是 Maven 多模块：`-api`（契约、命令/查询/DTO、错误码 24001–24039）、`-core`（实现、DAO、Entity、路由、策略）、`-local`（REST Controller）、`-remote`（Feign 代理）、`-service`（独立服务入口），外加 5 个 provider 模块：`-provider-spi`、`-provider-minio`、`-provider-aliyun-oss`、`-provider-tencent-cos`，以及内置在 core 的 `filesystem` / `db`。

SPI 是**两层**接口，分工明确：

- `cn.cloudomni.nebula.storage.provider.spi.StorageBinaryStore`（`nebula-storage-provider-spi/src/main/java/.../StorageBinaryStore.java:13`）：纯二进制操作 `type()` / `bucket()` / `store(key, in)` / `open(key)` / `delete(key)`，直连能力用默认方法声明——`supportsDirectAccess()` 默认 `false`、`presignGet(key, downloadFilename, contentType)` 默认 `Optional.empty()`，因此"新增后端无需改动调用方"。
- `StorageContentProvider`（同目录 `StorageContentProvider.java:15`）：一个 `type()` 一个模块，方法 `create()`、`create(StorageBackendSettings)`（支持租户参数热更新）、`startupSettings()`、`requiredSettingFields()`。
- 业务语义层 `cn.cloudomni.nebula.storage.support.StorageContentRepository`：`storeTemp` / `storeTempPart` / `mergeTempParts` / `promoteToFormal` / `storeFormal` / `openTemp` / `openFormal` / `deleteTemp` / `deleteFormal` / `presignFormal`，把"临时区/正式区"生命周期差异封装在仓库内部。
- 两个实现：`RoutingStorageContentRepository`（**temp 恒为本地文件系统，formal 路由到当前选中的 provider**）、`ConfigurableStorageContentRepository`（按租户解析后端，见 4.2.4）。
- 对象存储共用一个基类 `AbstractObjectStorageBinaryStore`（`presignGetObject` 为唯一抽象点，`:184`），各厂商只实现自己的预签名调用，避免用一份"通用 S3 兼容"实现掩盖厂商差异。

**新增一家厂商的实际步骤**：新建 `nebula-storage-provider-xxx` 模块 → 实现 `StorageContentProvider`（`type()` 返回 `nebula.storage.content.type` 的取值、`requiredSettingFields()` 声明必填项）+ 继承 `AbstractObjectStorageBinaryStore` 实现 `presignGetObject(...)` → 用 `@AutoConfiguration` 注册为 Bean → 在 `NebulaStorageProperties.ContentLocation` 中增加该后端配置段。core 的选型、路由、必填项校验都没有按类型名的 `if` 分支（`StorageBackendFields` / `StorageContentProviders` 按 `type()` 匹配）。

#### 4.2.2 上传链路：服务端中转 + 两阶段转正，**没有直传、没有厂商 multipart**

- 单文件：`POST /api/storage/upload` → `StorageServiceImpl#uploadSimpleFile`（`StorageServiceImpl.java:194`）把流写进 temp 区并同步计算 SHA-256/size；若实际字节数超过 `chunk-threshold`，直接删临时内容并抛 `INVALID_UPLOAD_MODE`（24009），强制走分片。
- 分片：`POST /api/storage/upload-tasks` → `PUT /api/storage/upload-tasks/{taskId}/parts/{partNo}`（`uploadTaskPart`，`:224`）→ `POST /api/storage/upload-tasks/{taskId}/complete`（`:265`）。这是**自研分片**：分片键 `part/<taskId>_<n>.part` 固定生成，先按 `(taskId, partNo)` 判幂等再落盘，重传时校验 `partHash`（24006）；complete 用 `SequenceInputStream` 在 temp 区合并、再整体算 `fileHash`。**没有断点查询接口**（`UploadTaskDetailDto` 只暴露 `uploadedChunkCount`），续传靠"已传分片数 + 分片幂等重传"实现。
- 转正（bind）：`applyFileChanges`（`:330`）由业务保存流程调用；本地为 `POST /api/storage-internal/files/changes`（`StorageInternalController`，签名保护），remote 模式由 `StorageFeignClient` 转调。上传成功**不等于**正式入库，bind 才生成 `storage_file`。
- 关键结论：**整条上传链路不触达对象存储**。`RoutingStorageContentRepository#storeTemp/storeTempPart/mergeTempParts` 只碰 `tempStore`（本地 FS），只有 `promoteToFormal` / `openFormal` / `presignFormal` / `deleteFormal` 才第一次访问 provider。

#### 4.2.3 下载链路：三条通路

1. 登录态代理下载 `GET /api/storage/download?fileId=&filename=`（`StorageController.java:232`）：查 `storage_file` → `StoragePermissionChecker` → 服务端流式转发；`filename` 有值 ⇒ `attachment`，为空 ⇒ `inline` 预览。
2. 下载位置解析 `GET /api/storage/download-location`（`:253`）：恒返回数组，`mode=DIRECT` 返回预签名直链，`mode=PROXY` 返回**同源相对路径** `/api/storage/download?fileId=...`（`UriComponentsBuilder.fromPath`，不猜客户端的 host/scheme，避免网关后拿到内网地址）。
3. 分享下载 `POST /api/storage/generate-signed-url` + `GET /api/storage/download-signed`（`:310`/`:332`）：`StorageSignedDownloadSupport` 用 HMAC-SHA256 对 `tenantId + fileId + fileName + expireAt + maxDownloadCount` 签名（`StorageSignedDownloadSupport.java:129`），校验用 `MessageDigest.isEqual` 常量时间比较，并可加**最大下载次数**（计数器丢失时按"拒绝"而非"归零"处理，`COUNT_MISSING = -1`）。签名下载恒走服务端代理，不签发对象存储直链。

#### 4.2.4 核心表结构与租户归属

MySQL 建表在 `docs/sql/init/mysql/01-init-structure.sql`，四张表**全部带 `tenant_id CHAR(32) NOT NULL`**，所有业务索引以 `tenant_id` 打头（`docs/spec/12-multitenancy.md` §storage 行）：

| 表 | 作用 | 关键列 / 约束 |
| --- | --- | --- |
| `storage_upload_task` | 上传生命周期（临时态） | `task_mode(simple/chunk)`、`file_hash`、`chunk_size/chunk_count/uploaded_chunk_count`、`temp_storage_key`、`status(INIT/UPLOADING/COMPLETED/FAILED)`；索引 `(tenant_id, status)`、`(tenant_id, upload_user_id)` |
| `storage_upload_part` | 分片明细 | `part_hash`、`part_storage_key`，`UNIQUE (tenant_id, task_id, part_number)` |
| `storage_file` | 正式文件元数据 + 业务归属 | `storage_provider`、`storage_key`、`storage_bucket`、`source_entity/source_id/source_type`、`upload_task_id`、`file_hash`；`UNIQUE (tenant_id, upload_task_id)`（`docs/sql/unreleased/mysql/11-storage-file-upload-task-unique.sql`）、`idx (tenant_id, source_entity, source_id, source_type)`、`idx (tenant_id, file_hash)` |
| `storage_content` | 仅 `db` 后端用的二进制 | 主键 `(tenant_id, storage_key)`，`content LONGBLOB` |

- **归属模型**：`bizType/bizId` 在 NEBULA 里叫 `source_entity`（业务实体名，如 `tenant-profile`）/ `source_id` / `source_type`（细分槽位）。两者都为空时写入占位值 `__unbound__` 以满足非空约束。**没有引用计数字段**——"引用计数"是查询时现算的（见 4.2.7）。
- **内容去重**：转正时按 `file_hash + file_size` 锁定一条可复用正式文件（`StorageFileDao#getReusableFormalFileForUpdate`，`FOR UPDATE LIMIT 1`），命中则复用同一 `storage_key`，否则 `promoteToFormal` 写入键 `<hash>/<sanitizedFileName>`（`StorageServiceImpl#persistBoundFile`，`:917`）。**不做上传前秒传**（临时文件会过期，命中也不省后续转正）。
- **租户边界**：存储层 SQL 不含 `tenant_id` 条件，由 `NebulaMybatisConfig` 注册的 `TenantLineInnerInterceptor` 统一附加（`nebula-base/nebula-base-mybatis/.../NebulaMybatisConfig.java`）。

#### 4.2.5 租户级存储配置

存储后端两层配置：`application.yml` 的 `nebula.storage.*`（启动期，只读）与参数中心 `sys_param` 的 `storage.backend.*`（**每租户一份，可写，5 秒内生效**）；下载策略另按 `storage.download.*` 逐字段回退应用/平台/租户配置：

- 键：`storage.backend.type` / `.filesystem.base-dir` / `.endpoint` / `.region` / `.bucket` / `.access-key` / `.secret-key` / `.create-bucket-if-missing`。下载策略现独立使用 `storage.download.*` 参数。
- 哨兵语义：`storage.backend.type=application`（默认）表示**跟随 `application.yml`**，其余 `storage.backend.*` 不参与解析，避免在线配置默认值静默覆盖启动配置。
- 优先级与缓存：`ConfigurableStorageContentRepository#resolveTenantSettings`（`:165`）——无租户上下文（后台任务）用启动配置；有租户且 `type=application` 用启动配置；否则按该租户参数建实例，**5 秒 TTL 重解析，配置未变则复用实例不重建 SDK 客户端**（`:32`）。
- 凭据：AK/SK 落 `sys_param` 必须 `is_encrypted=1`，参数接口只写不回显（`docs/spec/09-security.md`），保存采用"`null` 保持 / 空串清除 / 非空覆盖"三态。
- 上传策略（也是租户级 `sys_param`）：`storage.upload.max-file-size`（默认 100MB）、`.chunk-threshold`（10MB）、`.chunk-size`（5MB）、`.allowed-extensions`（空=不限制）、`.temp-retention-days`（14 天），不变式 `chunk-size <= chunk-threshold <= max-file-size`，运行期违反时**向下收敛并告警**、保存时**直接报错**（`StorageUploadPolicyResolver`）。`storage.backend.*` 与 `storage.upload.*` 的在线配置入口是 `GET/PUT /api/storage/settings`（`StorageSettingsController`）。

#### 4.2.6 访问域名与签名

- 自定义对象存储 endpoint：`nebula.storage.content.<provider>.endpoint`（启动配置）↔ `storage.backend.endpoint`（租户参数）贯通到 `StorageBackendSettings.endpoint`。腾讯云 COS 非空时用 `UserSpecifiedEndpointBuilder` 替换 client 的 endpoint builder（`TencentCosStorageContentProvider.java:79`），让正式区读写与预签名直链同走该域名；**不允许"签完再替换 URL host"**（COS 签名覆盖 Host，必然 403），也不关闭 `signHost`。CDN host 独立由 `storage.download.cdn.base-url` 配置。
- 对象存储直链有效期：默认 300s，**上限 3600s**，由下载策略保存校验与 provider 签名边界共同保证。
- `Content-Type` 在上传时随对象键落上（`content/<taskId>.<ext>`、`<hash>/<file>.<ext>`），由 `ObjectKeyContentTypes.byObjectKey` 从键扩展名推导，而不是读取时覆盖响应头（阿里云 OSS 实测对 `response-content-type` 直接 400）。
- 直链是凭据：`StorageDirectUrl` 的 Javadoc 明确"禁止写入日志、审计快照或错误信息"；`download-location` 响应只给 `private, max-age=60` 短缓存。

#### 4.2.7 删除与孤儿治理

- 释放正式文件：`StorageServiceImpl#deleteStorageFile`（`:686`）与 `applyFileChanges` 的 `removedFileIds`，都只做"删记录 + 发事件"；先 `assertCurrentFormalLocation` 校验记录确属当前后端，否则抛 `STORAGE_BACKEND_MISMATCH`（24026，防止删记录留下旧后端孤儿）。
- 内容回收：事件 `storage-files-released` 提交后投递，`StorageContentReleaseHandler#onEvent`（`:42`）用 `countEachByStorageKeys` 一次查出各 `storage_key` 的剩余引用数，**为 0 才 `deleteFormal`**；失败只 warn（"留下的只是孤儿内容，不影响业务数据"）。类注释自认一个已知窗口：统计与删除之间有并发绑定复用同一键时可能误删，选择接受、不加分布式锁。
- 临时区治理：调度任务 `storage.upload.task.cleanup`（`StorageUploadTaskCleanupJobHandler`）按 `temp-retention-days` 清理 `COMPLETED` 且 `updateTime` 过期的任务：temp 主内容、各分片 temp 内容、`storage_upload_part` 与 `storage_upload_task` 行；**不删 `storage_file` 与正式区内容**。bind 成功后不立即删临时内容，只刷新任务 `updateTime` 作为保留期新基线。
- 后端切换：`StorageSettingsDto.foreignFileCount`（`StorageFileDao#countNotInBackend`）在配置页提示"多少条正式文件不在当前后端"，配 `StorageMigrationService.migrate()`（逐项 SHA-256 校验、可重入跳过、不删源）+ `StorageMigrationGuard` 迁移期间拒写（24024）。

#### 4.2.8 安全限制

- 类型与大小：扩展名白名单（`requireExtensionAllowed`，`:862`）→ `EXTENSION_NOT_ALLOWED`（24019）；单请求字节数由 `StreamDigestInputStream` 在读流时截断超额（24018）；`StorageUploadCeilingGuard` 在**启动期断言** `spring.servlet.multipart.max-file-size >= storage.upload.max-file-size`，不满足直接起不来，避免"页面显示 100MB、容器 413"的静默失效。MIME 由扩展名推导，**不做 magic bytes 嗅探**；唯一的内容级校验是租户品牌图（`validateTenantBrandImage`，ImageIO 解码 + 压缩后 10MB / 4096px / 16MP 上限，防图片炸弹）。
- 防越权/IDOR：所有文件接口走登录态 + `@NebulaApiPermission(StorageApiCodes.STORAGE_FILE_QUERY)`，再叠加当前租户（MyBatis 租户插件）与 `StoragePermissionChecker`（默认实现 `DefaultStoragePermissionChecker` **直接放行**，业务需自行覆盖）；`download-location` 不进入匿名白名单（`docs/spec/09-security.md`）。签名下载把 `tenantId` 纳入签名载荷，跨租户不可拼装。
- 防路径穿越/跨租户键：`RoutingStorageContentRepository#scoped`（`:113`）给所有键加 `t/<tenantId>/` 前缀，已带 `t/` 但前缀非本租户的直接拒绝，同时拒绝 `..`、`\`、`\0`。
- 防 SSRF/凭据外泄：内部接口 `POST /api/storage-internal/files/changes` 由 `InternalSignatureInterceptor` 验签（24028）；`ContentDispositionFilenames` 清洗响应头文件名（去 `\r\n`、引号、分号、反斜杠，RFC 5987 编码）；错误文案只回显 endpoint 域名，AK/SK 永不入日志。
- 注意：`nebula.storage.content.minio.endpoint` 只校验非空（`MinioStorageProperties#validate`），租户在线配置的 endpoint 因此是**服务端可出网的目标**，等于一个受权限保护（`STORAGE_SETTINGS_UPDATE`）的 SSRF 面。

### 4.3 对照与取舍结论

**与主流一致的部分**

1. 元数据与内容分离、`provider + bucket + key` 三元组定位、租户前缀隔离——与对象存储的标准用法以及 OWASP 多租户建议的"tenant-aware key/bucket"取向一致[5]。
2. 直链短时有效 + 限定到单对象单操作 + 不落日志 + 频繁轮换解析——符合"预签名 URL 即 bearer token"的定位与最小权限建议[2][6][7]。
3. 临时态显式回收（保留期 + 调度任务）与 S3 建议用生命周期规则清理未完成 multipart 的思路同源[3]。
4. 上传侧白名单扩展名、不信 Content-Type、服务端生成对象键、大小上限——与 OWASP 的核心清单逐条对应[1]。
5. 两层配置 + "跟随启动配置"哨兵 + 凭据加密存储，是多租户 SaaS 的合理取舍（每租户自带 bucket/账号相当于"per-tenant 分区"的一种）[5]。

**差异与取舍（有意为之）**

1. **上传全部服务端中转，没有预签名直传上传。** 换取的是服务端能同步算 hash、做扩展名/大小/品牌图校验、分片幂等、以及"临时区恒本地文件系统"的简单性；代价是**上传带宽与连接全部压在应用进程**上，大文件并发时是容量瓶颈。行业直传方案（policy/STS 限权 + 事后扫描）[4][8] 在 NEBULA 中不存在。
2. **分片是自己实现的，不是厂商 multipart。** 好处是与 `filesystem`/`db` 后端同构、`partHash` 幂等与租户内去重都能落地；代价是要自己承担合并开销（`SequenceInputStream` 串行写一遍，无并行度）、没有分片级校验和与 `AbortIncompleteMultipartUpload` 这类存储侧保障[3]，合并期 CPU/磁盘 I/O 峰值高。
3. **没有病毒扫描 / CDR / 沙箱。** OWASP 把"过杀毒或沙箱、必要类型做 CDR"列为推荐项[1]，NEBULA 完全缺席；当前唯一的补偿是扩展名白名单与"下载恒经服务端"（可以在此挂扫描，但尚未挂）。
4. **MIME 只按扩展名推导，不做 magic bytes 校验。** OWASP 强调扩展名/Content-Type 都可绕过，应叠加签名校验[1]；NEBULA 只在"租户品牌图"这一条路径上做了真实内容校验。
5. **去重是"转正时复用"而非"上传前秒传"。** 与行业常见的 hash 预检秒传不同，这是有意的：临时区会过期，预检命中也省不掉转正。
6. **引用计数是删除时现算，不做冗余计数字段。** 避免了计数漂移，但每次释放多一次 `GROUP BY` 统计，且接受了一个并发的误删窗口（handler 注释已声明）。

**风险与待改进点**

1. **直传能力缺口**：大文件场景的带宽成本会随租户数线性放大；若要补，应走"policy/STS + 大小与类型条件 + 短有效期 + 事后扫描"，而不是简单签发 PUT URL[4][7]。
2. **endpoint 无出网白名单**（尤其 MinIO 允许 `http://` 与私有地址），租户级在线配置构成 SSRF 面；建议对 endpoint 加域名/协议校验或部署级 allowlist。
3. **去重键不含 `storage_provider` / `storage_bucket`**（`StorageFileDao#reusableWrapper` 只按 `file_hash + file_size`）。租户切换后端后，转正仍可能复用旧后端的 `storage_key`，随后读取失配、删除被 24026 拦下——虽然有兜底，但语义上是"不可用文件"。建议把 provider/bucket 纳入复用条件或纳入迁移前置校验。
4. **内容回收的并发窗口**（统计与删除之间被并发复用）会删掉刚写回的内容；概率低但后果是"文件内容凭空消失"，值得改成删除前二次确认或延迟回收。
5. **无孤儿对账任务**：只有 `foreignFileCount` 的"计数提示"和回收失败时的 warn 日志，没有"临时区/正式区对象 vs 元数据表"的定期比对清理。
6. **权限默认放行**：`DefaultStoragePermissionChecker` 永久 `true`，任何拿到 `fileId` 的同租户用户默认可读；租户隔离靠 SQL 插件，业务侧必须自觉覆盖 checker，否则等价于"同租户内全公开"。
7. **文档与代码存在漂移**（以代码为准）：
   - `docs/projects/nebula/storage/design-and-implementation.md` §4.6 写"`deleteStorageFile` 内按引用计数决定是否删内容"，实际已改为**发事件 + `StorageContentReleaseHandler` 异步回收**；
   - 同文件 §4.4 与 `overview.md` 仍描述"绑定上传任务"能力，实际公共 bind 端点已删除，只保留内部 `POST /api/storage-internal/files/changes`（`usage-guide.md:171` 已同步、前两者未同步）；
   - `docs/plan/tencent-cos-custom-download-domain.md` 2.1 表格仍引用 `POST /api/storage/upload-tasks/{id}/bind`，该端点已不存在；
   - `docs/spec/12-multitenancy.md:947` 仍列 `storage_file_variant` 表，该表已由 `docs/sql/unreleased/mysql/08-drop-storage-file-variant.sql` 删除；
   - `docs/projects/nebula/storage/ddl.md` 基于 H2 测试 schema，**缺 `tenant_id` 列**，与 `docs/sql/init/mysql/01-init-structure.sql` 的真实 MySQL 结构不一致。

### 4.4 引用

1. OWASP Cheat Sheet Series — File Upload Cheat Sheet. https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html
2. AWS Documentation — Download and upload objects with presigned URLs (Amazon S3 User Guide). https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html
3. AWS Documentation — Uploading and copying objects using multipart upload (Amazon S3 User Guide). https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpuoverview.html
4. AWS Documentation — Uploading objects with presigned URLs (Amazon S3 User Guide). https://docs.aws.amazon.com/AmazonS3/latest/userguide/PresignedUrlUploadObject.html
5. OWASP Cheat Sheet Series — Multi-Tenant Application Security Cheat Sheet（§6 File Storage & Blob Isolation）. https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html
6. AWS Prescriptive Guidance — Establishing guardrails and monitoring for presigned URLs: Foundational best practices. https://docs.aws.amazon.com/prescriptive-guidance/latest/presigned-url-best-practices/foundational-best-practices.html
7. AWS Prescriptive Guidance — Establishing guardrails and monitoring for presigned URLs: Additional guardrails (s3:signatureAge / s3:authType). https://docs.aws.amazon.com/prescriptive-guidance/latest/presigned-url-best-practices/additional-guardrails.html
8. AWS Documentation — Temporary security credentials in IAM (AWS STS). https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp.html

> 抓取失败/不可用来源（未引用其结论）：`help.aliyun.com`（返回非 HTML 内容）、`www.alibabacloud.com`（同上）、`min.io` / `docs.min.io`（跨域跳转被拦截）、Bing 英文检索（返回与关键词无关的本地化结果）。故阿里云 OSS / 腾讯云 COS / MinIO 的官方直传、预签名与自定义域名细节均标注为"未能从公开资料确认"。

## 5. 第三方登录

本文覆盖「社交登录 / OAuth2 授权登录 / 账号绑定」在 SaaS 多租户中台里的通行设计与 NEBULA 的实际实现。NEBULA 侧的结论全部来自仓库代码（`nebula-auth/*`）、可执行 DDL（`docs/sql/init/mysql/`）与业务文档（`docs/projects/nebula/auth/`）；两者冲突处以代码为准并在 §5.2.9 列出。

### 5.1 行业通行做法（Web 调研）

1. **只用授权码模式，不用隐式授权与密码模式**。RFC 9700（BCP 240）把 implicit grant 定为「SHOULD NOT 使用」，ROPC 为「MUST NOT 使用」，理由是 token 会落在 URL / 浏览器历史里且无法 sender-constrain[2]；OWASP 亦将 implicit 标注为 DEPRECATED，要求所有客户端（含 SPA、原生应用）使用 `response_type=code`[3]。
2. **PKCE 从「原生应用专用」升级为全客户端推荐**。RFC 7636 定义了 `code_verifier` / `code_challenge`，S256 为服务端 MTI，plain 仅为兼容保留[1]；RFC 9700 §2.1.1 明确「public client MUST、confidential client RECOMMENDED」并且「授权服务器 MUST 支持 PKCE」，同时要求 challenge 必须「transaction-specific 且与 client、user agent 绑定」[2]。OWASP 补充：challenge 方法不得在授权请求中暴露 verifier（即用 S256），服务端要防 PKCE 降级[3]。
3. **CSRF 防护靠一次性 `state`，且必须与用户代理绑定**。RFC 9700 §2.1 规定：只有确认 AS 支持 PKCE 时才可以只用 PKCE 做 CSRF；OIDC 用 `nonce`；否则「一次性 CSRF token 放在 state 中，并且 securely bound to the user agent」是 MUST[2]。§4.7.1 进一步说明 state 的内容若承载应用状态，必须防篡改/防替换（绑定浏览器会话或签名加密）[2]。
4. **回调地址必须精确匹配、且回调端点不能是开放重定向**。RFC 9700 §2.1 要求 AS 对预注册 redirect URI 做精确字符串匹配（仅 localhost 原生应用可放宽端口），§4.1.3 给出同样的工程建议；客户端侧「MUST NOT 暴露 open redirector」，§4.11 展开说明两者都会被用来外泄 code / token[2]。授权响应不得走明文 http[2]。
5. **多授权服务器的 mix-up 防护**。客户端能对接多个 AS 时，RFC 9700 §4.4 要求使用 `iss` 参数（RFC 9207）或 ID Token 的 `iss`；做不到时「MAY 用互相区分的 redirect URI 来识别不同 AS」[2]。
6. **授权码 / 令牌不进浏览器可见的位置**。RFC 9700 §4.3 专章讨论 code 与 access token 经浏览器历史泄漏，建议避免在 URL 中出现令牌[2]；业界因此普遍采用「后端持有令牌、前端用一次性凭据领取」的 BFF / 后置通道做法（本次未能取得 Browser-Based Apps BCP 正文，故只作方向性描述）。
7. **身份绑定模型（provider + 第三方唯一标识 → 本地账号）**。工程共识是把第三方身份单独建表，以 `(provider, provider 侧唯一标识)` 定位本地 user，一个 user 可挂多条绑定（多对一），并靠唯一约束兜底并发。**本次未能从可获取的权威规范中逐字确认具体表设计**（OpenID Connect Core 1.0 的 `sub` 语义页抓取被导航截断），此处仅作方向性陈述，不作为硬依据。
8. **微信的 openid / unionid 双标识**。微信开放平台文档区分两类标识：`openid` 是「应用内」唯一，`unionid` 用于同一开放平台账号下多应用识别同一用户（官方文档「授权后接口调用（UnionID）」[5]）。**该页正文在本次抓取中只返回导航栏，具体字段语义未能逐字核对**，请以官方页面为准。
9. **多租户场景下第三方应用凭证按租户隔离**。RFC 9700 §1 已经指出 OAuth 客户端会被用来「serve as a front end to a particular tenant in a multi-tenant environment」，因此 client 与 AS 的关系不再是部署期静态的[2]；配套要求是 client_secret 属机密、需强保护，并建议优先用非对称客户端认证以减少长期对称密钥库存[2][3]。租户级 appid/secret 各租户独立的做法属由此衍生的工程实践。

### 5.2 NEBULA 的设计与实现

NEBULA 的第三方登录是一个**可插拔 provider（SPI）+ 授权码流程编排 + 第三方身份绑定表 + 租户级渠道凭据**的组合，最终签发的仍是本地 JWT 会话。

#### 5.2.1 Provider SPI 与「新增一家」

- 契约在 `nebula-auth/nebula-auth-oauth2-provider/src/main/java/cn/cloudomni/nebula/auth/oauth2/OAuth2ProviderClient.java:11`，共 5 个方法：`getProviderId()`(:16)、`resolveIdentity(OAuth2LoginContext)`(:24)、`supportsBinding()`(:35，默认 true)、`buildAuthorizeUrl(String state)`(:48，默认 null)、`isChannelAvailable(String channel)`(:61，默认 true)。
- 注册器 `OAuth2ProviderRegistrar.java:28-46` 收集容器内所有 `OAuth2ProviderClient`，**按 providerId 建索引，重复直接抛 `OAUTH2_PROVIDER_ID_DUPLICATE`**（fail-fast，不静默覆盖）；未注册时 `getProvider` 抛 `OAUTH2_PROVIDER_NOT_REGISTERED`(:49-55)。
- 装配 `OAuth2ProviderAutoConfiguration.java:10-13`（`@AutoConfiguration` + `@ConditionalOnClass`），各 provider 模块自己写 `META-INF/spring/...AutoConfiguration.imports`，因此**「加一个 Maven 模块 + 实现 5 个方法 + 自动配置」即接入，编排层零改动**。
- 现有实现：`nebula-auth-oauth2-provider-github`（`GitHubOAuth2ProviderClient`，纯浏览器重定向）与 `nebula-auth-oauth2-provider-wechat`（`WechatOAuth2ProviderClient.java:50`，**一个 provider 覆盖 mini / web 两个渠道**，渠道由 `OAuth2LoginContext.params.channel` 分流，缺省 `mini`，见 :139-142）。
- **新增一家的隐性成本**：`docs/spec/12-multitenancy.md:773-784` 把「合法 Provider/渠道组合」写成白名单（当前只有 `github+WEB`、`wechat+WEB`、`wechat+MINI`），其他组合保存时返回 `19005`。SPI 是无侵入的，但租户配置校验矩阵必须同步扩表，否则新 provider 配不进库。

#### 5.2.2 授权码流程完整链路（GitHub 与微信扫码共用同一套 state 机制）

| 步骤 | 端点 / 代码 | 关键行为 |
|---|---|---|
| ① 准备 | `POST /api/auth/github/redirect/prepare`（`GitHubRedirectController.java:32`）、`POST /api/auth/wechat/web/redirect/prepare`（`WechatOAuth2Controller.java:125`） | `LoginServiceImpl.java:381-405` / `:464-476` 生成 `loginId` 与 `state`（均为去横线 UUID），写入登录状态缓存，返回 `authorizeUrl` |
| ② 跳授权页 | `provider.buildAuthorizeUrl(state)` | GitHub：`OAuth2AuthorizeUrlBuilder.java:12-22`；微信：`WechatOAuth2ProviderClient.java:114-128`（`connect/qrconnect` + `appid` + `redirect_uri` + `snsapi_login` + `state`） |
| ③ 回调 | `GET /api/auth/github/callback`（`GitHubOAuth2Controller.java:88-97`，302 到承接页）、`GET /api/auth/wechat/web/callback`（`WechatOAuth2Controller.java:144`） | 回调内**先查绑定会话缓存**，命中即转交前端绑定页不进入登录（`LoginServiceImpl.java:504-512`、`:635`） |
| ④ 领取 state | `OAuth2LoginStateCacheService.java:108-126`、`:168-190` | 原子领取：`WAITING`/`SCANNED` → `PROCESSING`；已是其它状态一律 `replayed_state`；未命中 → `invalid_state` / `expired_state`；并比对租户(:122-124、:177-180) |
| ⑤ 换 token + 拉身份 | `provider.resolveIdentity(context)` → `OAuth2LoginServiceImpl.java:83-85` | 微信 web 用 `sns/oauth2/access_token`（`WechatOAuth2ProviderClient.java:325-360`），mini 用 `jscode2session`(:171-209)；身份写入 `ExternalIdentityDto`，`providerUserId = unionid || openid`(:164、:318) |
| ⑥ 绑定 / 建号 | `OAuth2LoginServiceImpl.java:100-138` | 命中绑定 → 已绑定登录；未命中但有可信手机号 → 合并到既有账号(:105-108、:161-172)；否则按 `register-allowed` 自动建号并落绑定行 |
| ⑦ 签发本地会话 | `OAuth2LoginServiceImpl.java:200-212` | 多租户下先过 `PersonBindingService.challengeForLogin`（平台账号 `auth_person` 未绑定则返回 challenge），否则 `LoginSessionService.issueLoginSession(..., LOGIN_TYPE_OAUTH2)` |
| ⑧ 令牌交付 | `markSuccess` + `GET /api/auth/wechat/web/status`、`GET /api/auth/github/status` | 令牌**暂存在状态缓存**，前端轮询领取，`claimLoginResult`(:128-146) 领取即转 `CONSUMED` 并留 30s 墓碑 |

状态机（`OAuth2LoginStatus`：`WAITING/SCANNED/PROCESSING/SUCCESS/FAILED/EXPIRED/CONSUMED`）与 iframe + 轮询的时序见 `docs/projects/nebula/auth/wechat-web-binding.md` §2.1-2.3。

#### 5.2.3 核心表结构（`docs/sql/init/mysql/01-init-structure.sql`）

| 表 | 行号 | 关键字段 | 租户属性 |
|---|---|---|---|
| `auth_oauth2_provider` | :98-112 | `code`、`protocol`(OAUTH2/OIDC/WECHAT)、`supports_channels`、`tenant_configurable`、`allowed_endpoints`、`status`；`uk_oauth2_provider_code` | **全局表**（`TenantTableRegistry.java:24-32` 的 GLOBAL_TABLES 明列） |
| `auth_tenant_oauth2_provider` | :114-135 | `tenant_id`、`provider_id`、`channel`、`enabled`、`client_id`、`client_secret_cipher`、`redirect_uri`、`frontend_callback_uri`、`frontend_callback_allowlist`、`authorize_url`/`token_url`/`userinfo_url`、`scope`、`config_json`；`uk_tenant_oauth2_provider (tenant_id, provider_id, channel)`(:133) | 租户表 |
| `auth_oauth2_account` | :359-374 | `tenant_id`、`provider_config_id`、`user_id`、`provider_id`、`provider_user_id`、`provider_attributes`(JSON)、`linked_at`；**`uk_provider_user (tenant_id, provider_id, provider_user_id)`(:371)**、`idx_oauth2_account_user_id (tenant_id, user_id)` | 租户表 |

绑定表的租户隔离不是靠代码里手写条件：`OAuth2AccountDao.getByProviderIdAndProviderUserId`（`OAuth2AccountDao.java:41-46`）的 wrapper 只有 `provider_id + provider_user_id`，`tenant_id` 由 `NebulaTenantLineHandler.java:44-49` 自动追加（该表在 `TenantTableRegistry` 的 TENANT_TABLES 中），插入侧由 `TenantBaseEntity.tenantId` 的 `FieldFill.INSERT` 补齐。**所以绑定是「租户内多对一」：同一自然人在不同租户可各绑各的，同一租户内一个第三方身份只能绑一个本地账号。**

#### 5.2.4 租户级 OAuth 应用凭证：每租户独立 appid/secret，加密存库

- **权威来源是库、YAML 只是兜底**：`TenantOAuth2ProviderConfigResolver.java:36-69` 按 `(providerId, channel)` 读当前租户记录；命中即由记录接管凭据，**没有记录时**才回退 YAML（:48-51）。多租户下「无记录 = 该渠道不可用」，**绝不跨租户兜底**；单租户下「有记录但 `enabled=false`」也是彻底停用且不回退 YAML（`docs/projects/nebula/auth/configuration.md` §3.5、§3.6）。
- **加密**：写入 `cryptoService.encrypt(CryptoScope.of("auth_tenant_oauth2_provider","client_secret_cipher", tenantId + ":" + providerId + ":" + channel), plaintext)`（`TenantOAuth2ProviderServiceImpl.java:115`、作用域构造 :334-336），读取用同作用域解密（`TenantOAuth2ProviderConfigResolver.java:105-112`，且**用库中值重新归一化**而非查询入参，避免大小写/CHAR 补空格导致 AAD 不一致）。`NebulaCryptoService` 契约：作用域绑进 AAD、密文带 `enc:` 前缀、无前缀视为历史明文直通、**解不开必须抛异常而不是把密文当明文**（`nebula-base/nebula-base-crypto/.../NebulaCryptoService.java`）。
- **只写不读**：列注释即「Client Secret 密文（只写不读）」，列表接口只回「已配置」并额外给出 `credentialComplete` / `missingFields`（`docs/projects/nebula/auth/configuration.md` §3.7）。
- **小程序无租户上下文的解法**：`POST /api/auth/wechat/mini-login` 可带 `appId`，`OAuth2MiniTenantResolverImpl.java:29-51` 用 `appid` 反查启用中的租户记录，命中 0 条 → `OAUTH2_CLIENT_NOT_FOUND`，命中多条 → 拒绝登录（`TENANT_NOT_FOUND`）；单租户直接返回 `null` 走默认租户。

登录是否真正可用由**三层配置**共同决定（`docs/projects/nebula/auth/configuration.md` §3.6）：

| 层 | 载体 | 关键项 | 判定作用 |
|---|---|---|---|
| ① 系统参数 | `sys_param`（参数中心） | `login.oauth2.enabled`、`login.oauth2.provider.wechat.enabled`、`login.oauth2.allow-register`、`login.oauth2.default-role-id/-org-id` | 运行时总门，两开关同时为 true 才继续；建号默认角色/组织也在这里 |
| ② 企业配置 | `auth_tenant_oauth2_provider` | `enabled`、`client_id`、`client_secret_cipher`、各端点、`scope`、`frontend_callback_uri` | 命中记录即接管凭据（整渠道覆盖，唯一键 `tenant_id+provider_id+channel`） |
| ③ 应用配置 | `application.yml` `nebula.auth.oauth2.providers.*` | `mini/web` 的 app-id/app-secret、端点 URL、`enabled` | 仅②无记录时兜底；`enabled` 只做启动期自检，不影响运行时 |

`GET /api/frontend/init` 的 `loginConfig`（`LoginServiceImpl#getAuthConfig`）把三层收敛成 `oauth2Enabled` / `wechatMiniEnabled` / `wechatWebEnabled` 三个布尔值供登录页决定入口显隐；渠道级可用性由 `OAuth2ProviderClient.isChannelAvailable(channel)` 回答（`WechatOAuth2ProviderClient.java:98-107`），绑定入口显隐则由 `supportsBinding()` 回答。

#### 5.2.5 state / PKCE 的真实状况

- state 由服务端生成、存服务端缓存、**一次性原子领取**并可区分 `invalid_state` / `expired_state` / `replayed_state`（`OAuth2LoginStateCacheService.java:108-126、168-190`），TTL 默认 600s（:29）。绑定流程有独立缓存域 `OAuth2BindStateCacheService.java:32-52`（state → userId + providerId + tenantId，`matches` 三者全等才放行）。
- **PKCE 完全没有实现**：全仓库 grep `code_challenge` / `code_verifier` / `pkce` 零命中；`buildAuthorizeUrl` 只拼 `client_id / redirect_uri / state / scope`（`OAuth2AuthorizeUrlBuilder.java:12-22`、`WechatOAuth2ProviderClient.java:119-127`）。
- **state 未与 user agent 绑定**：`StateValue` 只有 `loginId/state/redirectAfterLogin/status/loginResult/tenantId`(:286-292)，没有 cookie、UA 或会话关联。实际把「持有凭证」转移到 `loginId`：它随 prepare 响应发给发起端浏览器，轮询 `/status` 必须带它，领取即 `CONSUMED`。这是「把 state 拆成 state + loginId 双因子」的变体，但不满足 RFC 9700 §4.7.1 的「securely bound to the user agent」字面要求[2]。
- **开放重定向防线是两条**：`redirectAfterLogin` 经 `OAuth2LoginReturnPathSanitizer.java:12-22` 强制站内相对路径（拒 `//`、`\`、带 scheme/host）；前端承接页由 `OAuth2FrontendCallbackUri` 统一裁决「必须以 `/` 开头且非 `//`」，保存期与运行时共用同一规则（`GitHubOAuth2Controller.java:134-151`、`docs/spec/12-multitenancy.md:816-820`）。

#### 5.2.6 绑定、解绑与冲突

- **发起绑定**：`POST /api/auth/profile/oauth2/bindings/prepare`（`ProfileController.java:143`）→ `OAuth2BindingServiceImpl.prepareOAuth2Bind`(:71-92)：校验 `isBindable(providerId)`、校验当前用户未绑过该 provider（`14006`），生成 state 写绑定缓存。
- **完成绑定**：`POST /api/auth/profile/oauth2/bindings`（`ProfileController.java:153`，**要求有效 JWT**）→ `bindOAuth2Account`(:100-203)：校验 state 三元组、校验请求 providerId 与解析结果一致(:131-136)、检查该第三方身份是否已被别人占用。
- **冲突 / 账号合并（takeover）**：已被他人绑定时默认返回「需要迁移确认」（:137-143），带 `takeover=true` 才把绑定记录从旧 user 迁到新 user（:145-152、`moveBindingToUser`）。**迁移只需「已登录 + 拿到该第三方 code + takeover=true」，没有二次强认证。**
- **并发兜底**：登录侧与绑定侧都在 `save` 上接 `DuplicateKeyException`，回退成「已绑定登录」或返回冲突错误（`OAuth2LoginServiceImpl.java:123-132`、`OAuth2BindingServiceImpl.java:178-203`），依赖 `uk_provider_user` 唯一约束。
- **手机号自动合并**：登录时若绑定未命中而身份带手机号（微信 `getPhoneNumber`，平台已验证），先按手机号找既有账号并**直接把第三方身份绑过去**（`OAuth2LoginServiceImpl.java:161-198`）；自动建号时手机号仅在未被占用时写入（`DefaultUserAutoProvisionService.java:67-84`，因为 `auth_user.phone` 无唯一约束）。
- **解绑**：`unbindOAuth2Account`（`OAuth2BindingServiceImpl.java:206-225`）只做删除；`supportsBinding()=false` 的渠道（仅配了 mini 的微信）在绑定列表里隐藏、接口直接拒绝（`WechatOAuth2ProviderClient.java:89-92`）。

#### 5.2.7 与本地账号密码登录、OAuth2 授权服务器（AS）的边界

- **本仓库没有 OAuth2 授权服务器**。全仓库无 `spring-security-oauth2-authorization-server` 依赖、无 `/oauth2/authorize`、`/oauth2/token`、`/oauth2/introspect` 端点；`nebula-auth` 的角色是**第三方 AS 的客户端（RP）**，对外只签发自己的 JWT 会话（JWT 存 `cacheKey`、用户上下文回查缓存，见 `docs/projects/nebula/auth/design-and-implementation.md` §4.1）。`nebula-auth-oauth2-provider-*` 里的 "provider" 指**外部身份提供方**，不是授权服务器实现。
- **与密码登录共用出口**：两条路径最终都走 `LoginSessionService.issueLoginSession` 并广播 `UserLoginEvent`（`LOGIN_TYPE_OAUTH2`，`OAuth2LoginServiceImpl.java:229-238`），门户权限、在线会话治理、登录记录因此完全统一。区别在于 OAuth2 自动建号会写入**随机密码**（`DefaultUserAutoProvisionService.java:51`），即该账号无法用密码登录，除非走找回密码流程。
- **`client_scope` 与 OAuth2 scope 无关**。它是「客户端接口面准入」：`ClientScopeInterceptor` 挂在 `/api/**`，在鉴权后按请求来源判定这类客户端能访问哪些路径，白名单之外默认拒绝（`docs/projects/nebula/auth/client-scope.md` §1-2，错误码 `CLIENT_SCOPE_DENIED`/`18003`）。真正的 OAuth scope 在租户配置的 `scope` 列，是发给第三方的（如微信 `snsapi_login`）。

#### 5.2.8 前端接入形态与错误码

- 登录页按 `loginConfig` 计算可用登录方式：`web/src/utils/auth/auth-methods.ts:19-30` 只在 `githubEnabled` / `wechatWebEnabled`（兼容旧 `wechatEnabled`）/ `wechatMiniEnabled` 为真时加入对应入口。
- 两种交互形态并存：GitHub 走**整页跳转**（`web/src/pages/login/oauth-redirect-panel.tsx`，点击 → `prepare` → `redirectToAuthorizeUrl`）；微信扫码走 **iframe 内嵌 + 轮询**（`web/src/pages/login/wechat-web-panel.tsx`），因此微信的回调 302 落在即将销毁的 iframe 里，用户无感（`wechat-web-binding.md` §2.2）。
- 错误码分层可辨：绑定类 `14006`（已绑定）、`OAUTH2_PROVIDER_NOT_SUPPORTED_FOR_BINDING`；租户配置类 `19005`（非法 Provider/渠道组合或端点）、`19107`/`19213`（GitHub/微信承接页非法）；微信开放平台 errcode 经 `WechatOAuth2ErrorCode.fromErrcode` 归一；小程序 appid 反查不到租户为 `15002`。

#### 5.2.9 文档与代码不一致（以代码为准）

1. `design-and-implementation.md` §2.1 列出的 `IOAuth2ClientService` / `IOAuth2AccountService` **在仓库中不存在**（`nebula-auth-api/.../service/` 下只有 `IOAuth2BindingService`、`OAuth2LoginService`、`TenantOAuth2ProviderService` 等）。
2. `design-and-implementation.md` §8.3、`wechat-web-binding.md` §3 均称绑定表按 `(provider_id, provider_user_id)` 唯一；实际 DDL 是 `uk_provider_user (tenant_id, provider_id, provider_user_id)`（`01-init-structure.sql:371`），**语义是租户内唯一**，多租户下同一微信用户可以分别绑到不同租户的不同账号。
3. `frontend_callback_allowlist` 列仍留在 DDL（`01-init-structure.sql:124`），但白名单机制已被移除、字段仅作历史列保留（`TenantOAuth2ProviderEntity.java:38-43` 注释、`GitHubOAuth2Controller.java:39-40`）。

### 5.3 对照与取舍结论

**与主流规范一致之处**

1. 全链路只用授权码模式，无 implicit、无 ROPC，与 RFC 9700 §2.1.2/§2.4 的禁止项一致[2][3]。依据：`buildAuthorizeUrl` 只拼 `response_type=code`（`WechatOAuth2ProviderClient.java:122`）。
2. state 一次性、短 TTL、服务端原子领取，重放可区分，符合 §4.7.1「one-time CSRF token」的形态[2]。依据：`claimCallbackState` + `replayed_state`（`OAuth2LoginStateCacheService.java:168-190`）。
3. 令牌不进 URL：成功结果暂存缓存、前端轮询领取、领取即失效（`claimLoginResult`，`:128-146`），符合 §4.3 关于浏览器历史泄漏的告诫[2]。
4. 每个 provider 用互不相同的回调路径（`/api/auth/github/callback` 与 `/api/auth/wechat/web/callback`），正是 §4.4.2 列的 mix-up 备选缓解措施[2]。但**没有使用 `iss` 参数**，属「退而求其次」。
5. 前端承接页只允许站内相对路径 + 返回路径 sanitize，符合「客户端不得成为开放重定向器」[2]。依据：`OAuth2FrontendCallbackUri`、`OAuth2LoginReturnPathSanitizer.java:12-22`。
6. 租户级凭据隔离 + 加密存库 + 只写不读，与多租户 SaaS 对 client_secret 的保护要求一致[2][3]；AAD 绑定作用域的做法比「裸 AES 加密一列」更严。

**差异与取舍**

1. **无 PKCE**（最大的规范差距）。理由可推断为「服务端 confidential client + 自建 state 缓存已足够」，对 confidential client 而言 RFC 9700 只是 RECOMMENDED 而非 MUST[2]，因此不算硬违规；但在多 provider、多回调暴露面下，PKCE 是防 code 注入最省成本的一层，缺失即少一层纵深。
2. **state 不与 user agent 绑定**，改用 `loginId` 作为持有凭证。取舍点是「支持 iframe + 轮询的扫码登录形态」——纯 cookie 绑定会与跨站 iframe 场景冲突。代价是 §4.7.1「securely bound to the user agent」未字面满足[2]。
3. **redirect_uri 无域名白名单**：租户可自由填任意 `http/https` 绝对地址，平台侧只校验「非空 + 绝对地址」（`docs/spec/12-multitenancy.md:800-814`）。Nebula 是客户端，真正把关的是第三方后台登记的授权回调域，所以风险被外部约束吸收；这与 RFC 9700 要求 AS 精确匹配[2]并不矛盾，但**平台侧缺少「只许本公司域名」的第二道校验**，租户填错会把 code 送去错误域名。
4. **多对一绑定 + 租户内唯一**：放弃「全局唯一第三方身份」，换取多租户数据隔离与「同一人可在不同租户有不同账号」。代价是同一自然人跨租户无法自动归一（`auth_person` 平台账号层承担了跨租户归一，`PersonBindingService.challengeForLogin`）。
5. **unionid 优先、openid 兜底**：`providerUserId = unionid || openid`（`WechatOAuth2ProviderClient.java:164、318`），一味追求「一码通」；代价是微信未绑开放平台时降级为 openid，两渠道账号不互通且用户无感知（文档已显式声明 `wechat-web-binding.md` §3）。

**安全风险与待改进点（逐条给依据）**

1. **PKCE 缺失**（全仓库无 `code_challenge`）→ 建议对 confidential client 也补 S256，成本仅是 prepare 时多存一个 verifier。
2. **state 无 UA 绑定**（`StateValue` 无会话字段，`OAuth2LoginStateCacheService.java:286-292`）→ 与 RFC 9700 §4.7.1 有差距[2]；建议至少把 prepare 与 status 轮询绑定到同一 `HttpOnly` cookie 或设备指纹。
3. **手机号自动合并是账号接管面**：合并发生在「登录即合并」，用户无二次确认；且前提「手机号唯一」靠 `auth_user.phone` 无唯一约束下的应用层守门（`DefaultUserAutoProvisionService.java:67-84`）。一旦手机号被回收/换绑，可导致跨人合并。建议合并前二次确认或至少落审计事件。
4. **takeover 迁移缺强认证**：`takeover=true` 即可把别人的绑定迁到自己名下（`OAuth2BindingServiceImpl.java:145-152`），建议要求重新输入密码/邮箱验证码。
5. **解绑不校验「最后一种登录方式」**：`unbindOAuth2Account` 仅删除记录（:206-225），若用户唯一凭据是第三方且密码是随机值，解绑后账号将无法登录。
6. **YAML 默认承接页不做强校验**：仓库默认值含 `http://localhost:5173/login/github-callback`（`configuration.md` §3.5），生产若沿用未改即构成开放重定向。
7. **微信 access_token 全局缓存**：多实例必须 Redis，否则实例间互相踢 token（`wechat-web-binding.md` §7 第 6 条）。
8. **provider/channel 大小写口径**历史上有缺陷（小程序 appid 反查在 PostgreSQL 下匹配失败返回 `15002`），已在 `OAuth2MiniTenantResolverImpl.java:29-32` 归一化修复；同类归一化要求对新增 provider 同样适用。

### 5.4 引用

1. RFC 7636 — Proof Key for Code Exchange by OAuth Public Clients（IETF，2015）https://www.rfc-editor.org/rfc/rfc7636.txt
2. RFC 9700 — Best Current Practice for OAuth 2.0 Security（BCP 240，IETF，2025）https://www.rfc-editor.org/rfc/rfc9700.txt
3. OWASP Cheat Sheet Series — OAuth 2.0 Protocol Cheatsheet https://cheatsheetseries.owasp.org/cheatsheets/OAuth2_Cheat_Sheet.html
4. 微信开放平台 — 网站应用微信登录开发指南 https://developers.weixin.qq.com/doc/oplatform/Website_App/WeChat_Login/Wechat_Login.html
5. 微信开放平台 — 授权后接口调用（UnionID） https://developers.weixin.qq.com/doc/oplatform/Website_App/WeChat_Login/Authorized_Interface_Calling_UnionID.html
6. GitHub Docs — Authorizing OAuth apps https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps
7. Auth0 Docs — User Account Linking https://auth0.com/docs/manage-users/user-accounts/user-account-linking

> 抓取说明：Bing 检索结果被无关内容污染，且 DuckDuckGo / Google / Brave / searx / mojeek 在本环境被拦截，因此改为直接取权威原文。[1][2][3] 取得全文正文；[4][5][6][7] 均返回 HTTP 200 但正文被站点导航截断，仅能确认页面存在与主题，本文对这些来源只做「机制存在」级别的引用（对应 §5.1 第 7/8 条已标注「未能逐字确认」）。

## 6. 横向对比：五项能力背后的同一套骨架

前面五节是分能力的纵向调研。这一节把五项能力横向切开，说明 NEBULA 实际上用一套统一的"中台公共能力模式"承载它们。

### 6.1 统一五段式分层（五项能力全部同构）

```text
<module>-api        稳定契约：Service 接口 / Command / Query / DTO / 事件 / 错误码 / 缓存名常量
<module>-core       实现：Entity / Dao / ServiceImpl / 缓存定义 / Hook 装配 / 租户供给 / DDL
<module>-local      REST：Controller + Req/Resp + 本端自动配置
<module>-remote     Feign：FeignClient + RemoteServiceImpl + RemoteProperties
<module>-service    独立启动组合根（自己的 application.yml、端口）
```

五项能力无一例外（`nebula-dict` / `nebula-param` / `nebula-scheduler` / `nebula-storage` / `nebula-auth` 都是这五段；存储与调度另有 SPI/引擎插件模块）。`nebula-app/nebula-app-starter` 只引 `-local`，即**单体默认内嵌、需要拆分时换成 `-remote` 依赖**。

这一点值得强调，因为它决定了后面所有取舍：**每一项能力的"部署形态"都不是硬编码的**，`local` 与 `remote` 提供完全相同的契约。但反过来，repository 里 `nebula.{module}.mode` 这类"按配置切换模式"的说法在多个模块文档里出现，实测**没有任何注解或代码按它门控**（`@ConditionalOnNebulaModuleMode` 全仓不存在），真正的切换靠 Maven 依赖。这是文档问题，不是设计问题，但会误导接入方。

### 6.2 多租户落地三件套（五项能力共用）

1. **表级**：业务表一律 `tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> '')`，所有唯一键与业务索引以 `tenant_id` 打头（`sys_dict_type.uk_dict_type_code(tenant_id, code)`、`sys_param.uk_sys_param_key(tenant_id, param_key)`、`scheduler_job.uk_scheduler_job_code(tenant_id, job_code)`、`storage_file.uk_storage_file_upload_task(tenant_id, upload_task_id)`、`auth_oauth2_account.uk_provider_user(tenant_id, provider_id, provider_user_id)`）。唯一例外是 `auth_oauth2_provider` 这类**全局目录表**，明列在 `TenantTableRegistry.GLOBAL_TABLES`。
2. **代码级**：`NebulaTenantLineHandler` + `TenantLineInnerInterceptor` 自动给 SQL 追加 `tenant_id = ?`，DAO 层不手写租户条件；`TenantBaseEntity.tenantId` 用 `@TableField(fill = INSERT)` 自动填充。
3. **缓存级**：`TenantAwareCache` / `TenantAwareDynamicTtlCache` 给物理键加 `tenantId::` 前缀，同一 Redis 内不同租户不会串值——这一条比多数开源实现更严谨。

**与业界对照**：这正是 Azure 多租户架构指南推荐、并明确把"每租户一张表"列为反模式的做法 [§1-5]。OWASP 多租户手册对对象存储的要求（tenant-aware key、前缀不构成授权边界、`..` 逃逸防护）在 `nebula-storage` 的 `RoutingStorageContentRepository#scoped`（键前缀 `t/<tenantId>/` + 拒绝 `..`/`\`/`\0`）里基本兑现。

### 6.3 三条横切基础能力

| 横切能力 | 位置 | 五项能力如何复用 |
|---|---|---|
| 缓存 | `nebula-base-cache`：`CacheDefinition` + `DynamicTtlCacheManager`（Redis 优先 / Caffeine 回退）+ `TenantAwareCache` | 字典 `dictItemTreeByType`、参数 `systemParamByKey`、存储租户后端解析缓存（5s）、认证 state 缓存、调度无（直接读库） |
| 加密 | `nebula-base-crypto`：AES-256-GCM + **AAD 绑定作用域**（表/列/业务键）+ `enc:` 前缀 + 无前缀视为历史明文 | 参数敏感值（`SysParamCryptoScope`）、租户 OAuth `client_secret_cipher`（AAD 绑 `tenantId:providerId:channel`）、存储 AK/SK（落 `sys_param` 必须 `is_encrypted=1`） |
| 扩展 | `nebula-event` + 各模块 `*OperationHook` | 字典/参数有同步 Hook + 领域事件；存储用事件做**异步内容回收**（`storage-files-released`）；认证广播 `UserLoginEvent` |

加密这条值得单独说：把"作用域绑进 AAD"意味着**同一密文换个列名或换个租户就解不开**，这比"整库一个密钥裸 AES 加密一列"强一档；再叠加"管理端只回传 `configured` 布尔、事件与审计剥离明文"，构成了比 Spring Cloud Config `{cipher}` 更保守的敏感配置处理 [§2-6]。

### 6.4 配置分层：三层约定（这是最容易踩坑的地方）

五项能力的所有"可配置项"都落在这三层里，接入时必须分清：

| 层 | 载体 | 生效时机 | 典型例子 |
|---|---|---|---|
| ① 部署配置 | `application.yml` / 环境变量 | 启动期只读 | `nebula.storage.content.minio.endpoint`、`nebula.scheduler.engine`、`nebula.auth.oauth2.providers.*` |
| ② 租户运行期配置 | **参数中心 `sys_param`** | 缓存 TTL 后生效（参数 300s / 存储 5s） | `storage.backend.*`、`storage.upload.*`、`login.oauth2.*` |
| ③ 模块业务表 | 模块自己的表 | 即时（业务写路径） | `auth_tenant_oauth2_provider`（租户级 appid/secret）、`scheduler_job`（Cron/启停） |

两个精巧但需要写进契约的细节：

- **哨兵值**：`storage.backend.type=application` 表示"跟随①"，避免在线配置的默认值静默覆盖启动配置。
- **③ 覆盖 ① 且不回退**：`auth_tenant_oauth2_provider` 一旦有记录就整渠道接管凭据，多租户下"无记录 = 该渠道不可用"，**绝不跨租户回退 yaml**。这是对的，但如果不是显式契约，运维很容易误判。

### 6.5 开户物化：有的做了，有的漏了

`TenantDataProvisioner` SPI 在开户流程里被 `TenantResourceProvisioner` 统一回调：

- `DictTenantDataProvisioner`：把系统租户的字典模板复制到新租户，**复制后切断回退**（运行时不再读系统租户）。
- `ParamTenantDataProvisioner`：把 `SystemParamDefinitions` 的 47 条内建定义物化为该租户的行。
- **`scheduler` 没有对应实现**：启动同步只在默认租户上下文跑（`SchedulerJobSyncRunner` 显式 `TenantContext.runAs(default-tenant-id)`），而 `scheduler_job` 是租户表 —— 也就是说**新租户在启动后没有任何任务定义行**。这是五项能力里唯一一处"租户模型想清楚了但供给链路没接上"的缺口。

### 6.6 与业界"中台公共能力"模型的对照

| 能力 | 业界基准 | NEBULA 覆盖度 | 缺口 |
|---|---|---|---|
| 字典 | type/item + value/label 分离 + cache-aside + 全局/局部选项分层 | 高（模型、缓存、多租户全对） | 系统-租户覆盖层、item_value 唯一性、label i18n |
| 参数 | 多级命名空间 + 发布快照 + 推送/长轮询 + 密文前缀 | 中（密文与脱敏强于业界，模型层次弱） | 层级覆盖、发布/回滚/灰度、跨节点失效广播 |
| 调度 | 控制面/执行面分离 + 路由 + 分片 + 阻塞/过期/超时/重试四策略 + 留痕 | 中高（概念齐、控制面齐） | 默认引擎无 HA；路由/分片/自动重试被关；run 表无保留策略 |
| 存储 | 直传或中转二选一 + multipart + 内容校验 + 租户分区 + 短时签名 | 中（下载侧强、上传侧保守） | 预签名直传、magic bytes、病毒扫描、endpoint 出网白名单 |
| 第三方登录 | 授权码 + PKCE + 一次性 state 绑 UA + 精确 redirect_uri + 绑定表 | 中高（链路完整、凭证加密到位） | PKCE、state-UA 绑定、takeover 强认证、解绑保护 |

### 6.7 文档漂移清单（按"会直接导致写错代码"排序）

| 严重度 | 模块 | 漂移点 |
|---|---|---|
| P0 | param | `overview/ddl/design-and-implementation/business-capabilities` 声称存在 `min_value/max_value/min_length/max_length/validator_regex/render_enabled/placeholder/display_order/sensitive_flag/editable_flag/visible_flag` —— 实体与真实 DDL 里**全都没有** |
| P0 | scheduler | `nebula.scheduler.xxl.sync-enabled` **不存在**；README §5.4/§5.5/§7/§8 四处描述失效 |
| P0 | scheduler | 该能力**没有独立文档目录**，设计语义全压在模块 README（违反 AGENTS.md"模块内只留构建与运行"） |
| P1 | dict | 文档里的 `status`/`default_flag`/`extra_json`/`uk(code)`/端口 `17779` 均不存在（实测 `is_enabled`、`(tenant_id, code)`、端口 `9901`） |
| P1 | storage | `design-and-implementation.md` §4.6 的"删除时按引用计数"已改为事件异步回收；§4.4 与 `overview.md` 仍写"公共 bind 端点"，实际只剩内部端点；`ddl.md` 缺 `tenant_id`；`docs/spec/12-multitenancy.md` 仍列已删除的 `storage_file_variant` |
| P1 | auth | 文档中的 `IOAuth2ClientService`/`IOAuth2AccountService` 不存在；绑定唯一键被写成 `(provider_id, provider_user_id)`，真实是 `(tenant_id, provider_id, provider_user_id)`；`frontend_callback_allowlist` 已是历史列 |
| P2 | 全部 | `nebula.{module}.mode` 在 dict/param 文档中被描述成门控开关，实际无代码读取 |

## 7. 风险与改进清单（跨能力汇总）

**P0（先修，成本低、影响大）**

1. 按代码重写 `param` 四份文档的字段与能力清单，删掉不存在的校验/可见性治理描述与两个死错误码（`21006`/`21008`）。
2. 为 `scheduler` 建 `docs/projects/nebula/scheduler/` 并在文档站侧边栏登记；把 README 里的状态机、租户语义、引擎取舍搬过去，README 只留构建与运行。
3. 修 `nebula.scheduler.xxl.sync-enabled` 这类"文档有、代码没有"的配置项：要么实现开关，要么删掉描述。
4. 修 `SystemParamFeignClient` 的 `path = "/api/param/system-params"` 与本地 `/api/param` 不一致（remote 部署 404 风险）。

**P1（设计层缺口，需要决策）**

5. 参数补"发布快照 + 回滚"或明确声明"以审计日志为唯一历史"；补跨节点缓存失效通道（事件已有载体，缺消费者），否则安全类开关（关闭注册、锁定策略）在 Caffeine 部署下有 300s 生效窗口。
6. 定时任务明确"新租户任务定义从哪里来"：开户物化 or 平台级模板 + 租户启用；给 `scheduler_job_run` 加保留策略（业界有按条数 K8s historyLimit 与按天数两种口径可抄）。
7. 存储若要支撑大文件并发，需补预签名直传（策略限定 key 前缀/大小/类型 + 短有效期 + 事后扫描），而不是无约束签发 PUT URL；同时给 `storage.backend.endpoint` 加协议/域名白名单，关掉 SSRF 面。
8. 第三方登录补 PKCE（S256）与 state 的 UA 绑定；`takeover` 迁移加二次强认证；解绑前校验"是否还有其它登录方式"。

**P2（一致性/健壮性）**

9. 字典补 `(tenant_id, dict_code, item_value)` 唯一约束；`dictItemByType` 缓存命名空间空转需清理；字典 label 接 i18n（`sys_i18n_message` 已在仓库里）。
10. 存储去重键补 `storage_provider`/`storage_bucket`；内容回收的并发误删窗口改为延迟回收或二次确认；补"元数据 vs 对象"孤儿对账任务。
11. 统一 `nebula.{module}.mode` 的表述：要么实现门控注解，要么在全部文档里改成"由 Maven 依赖决定"。

## 8. 主要参考来源（按主题归并）

**字典 / 数据模型**
- Data dictionary — https://en.wikipedia.org/wiki/Data_dictionary
- Microsoft Learn：Create a choice column — https://learn.microsoft.com/en-us/power-apps/maker/data-platform/custom-picklists
- Microsoft Learn：Global choice (option set) 概览 — https://learn.microsoft.com/en-us/power-apps/maker/data-platform/create-edit-global-option-sets
- RuoYi `DictUtils`（国内事实标准）— https://raw.githubusercontent.com/yangzongzhuan/RuoYi/master/ruoyi-common/src/main/java/com/ruoyi/common/utils/DictUtils.java

**缓存 / 多租户**
- Cache-Aside pattern — https://learn.microsoft.com/en-us/azure/architecture/patterns/cache-aside
- Azure 多租户存储与数据方案 — https://learn.microsoft.com/en-us/azure/architecture/guide/multitenant/approaches/storage-data
- OWASP 多租户安全 Cheat Sheet — https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html

**参数 / 配置中心**
- The Twelve-Factor App — III. Config — https://12factor.net/config
- Spring Cloud Config — Environment Repository — https://docs.spring.io/spring-cloud-config/reference/server/environment-repository.html
- Spring Cloud Config — Encryption and Decryption — https://docs.spring.io/spring-cloud-config/reference/server/encryption-and-decryption.html
- Apollo 设计文档 — https://raw.githubusercontent.com/apolloconfig/apollo/master/docs/zh/design/apollo-design.md
- Fowler：Feature Toggles — https://martinfowler.com/articles/feature-toggles.html
- Spring Boot — Externalized Configuration — https://docs.spring.io/spring-boot/reference/features/external-config.html

**调度**
- XXL-JOB 官方 README — https://github.com/xuxueli/xxl-job
- Quartz — JDBC JobStore Clustering — https://www.quartz-scheduler.org/documentation/quartz-2.3.0/configuration/ConfigJDBCJobStoreClustering.html
- Quartz — Cron Trigger Tutorial — https://www.quartz-scheduler.org/documentation/quartz-2.3.0/tutorials/crontrigger.html
- Kubernetes — CronJob — https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/
- Spring Framework — Task Execution and Scheduling — https://docs.spring.io/spring-framework/reference/integration/scheduling.html

**存储**
- OWASP — File Upload Cheat Sheet — https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html
- AWS — Presigned URLs（下载/上传）— https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html
- AWS — Uploading with presigned URLs — https://docs.aws.amazon.com/AmazonS3/latest/userguide/PresignedUrlUploadObject.html
- AWS — Multipart upload overview — https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpuoverview.html
- AWS Prescriptive Guidance — Presigned URL guardrails — https://docs.aws.amazon.com/prescriptive-guidance/latest/presigned-url-best-practices/foundational-best-practices.html
- AWS — Temporary security credentials (STS) — https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp.html

**第三方登录**
- RFC 7636 — PKCE — https://www.rfc-editor.org/rfc/rfc7636.txt
- RFC 9700 — OAuth 2.0 Security BCP — https://www.rfc-editor.org/rfc/rfc9700.txt
- OWASP — OAuth 2.0 Cheatsheet — https://cheatsheetseries.owasp.org/cheatsheets/OAuth2_Cheat_Sheet.html
- 微信开放平台 — 网站应用微信登录 — https://developers.weixin.qq.com/doc/oplatform/Website_App/WeChat_Login/Wechat_Login.html
- 微信开放平台 — UnionID 机制 — https://developers.weixin.qq.com/doc/oplatform/Website_App/WeChat_Login/Authorized_Interface_Calling_UnionID.html
- GitHub Docs — Authorizing OAuth apps — https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps
- Auth0 Docs — User Account Linking — https://auth0.com/docs/manage-users/user-accounts/user-account-linking

> 抓取不可用/正文被截断、因而未引用其结论的来源：`help.aliyun.com`、`www.alibabacloud.com`、`min.io`/`docs.min.io`、微信开放平台部分页面正文、OpenID Connect Core 正文。相关结论在正文中已标注「未能从公开资料确认」。
