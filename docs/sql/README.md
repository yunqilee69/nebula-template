# SQL 脚本目录

本目录统一存放 nebula 的数据库脚本，分为**全量初始化**和**版本升级**两类。

两类脚本都按数据库方言分子目录（`mysql/`、`postgresql/`），文件名不再带方言后缀：部署时先进入所用数据库的方言目录，再整目录按文件名顺序执行即可，无需逐个甄别文件后缀。

版本升级目录以**目标版本**命名——`0.2.1/` 表示「升级到 `0.2.1` 要执行什么脚本」；尚未发版的脚本先放 `unreleased/`，发版时整体更名为新版本号。

## 目录结构

```text
docs/sql/
├── init/                  # 最新的全量初始化脚本（跟随当前版本，始终可用）
│   ├── mysql/             # MySQL 方言
│   └── postgresql/        # PostgreSQL 方言
├── unreleased/            # 尚未发版的增量脚本（发版时整体更名为新版本号）
│   ├── mysql/
│   └── postgresql/
├── <版本号>/               # 目标版本目录：升级到该版本所需的增量脚本
│   ├── mysql/
│   └── postgresql/
└── README.md
```

## init/ —— 全量初始化

`init/` 目录**永远是最新版本的全量初始化脚本**，与当前代码同步维护：每次新增或修改表结构，写 `unreleased/` 增量脚本的同一次改动里就要把 `init/` 改到最终态，不等到发版才刷新。新环境部署时，进入所用数据库的方言目录，按文件名顺序逐个执行即可得到与当前版本一致的完整库结构。

| 文件（`init/mysql/` 与 `init/postgresql/` 同名） | 说明 |
| --- | --- |
| `01-init-structure.sql` | 业务库全量建表 |
| `02-init-data.sql` | 初始化数据：种子用户、菜单、字典、参数等 |
| `03-init-structure-quartz.sql` | Quartz JDBC 持久化表结构（建在**当前库**，仅启用 JDBC 持久化时执行，见下文） |

执行顺序与文件名顺序一致：先建表（`01`），再灌数据（`02`），Quartz 表（`03`）按调度引擎选型决定是否执行。也可以整目录一次导入：

```bash
# 任一脚本失败时立即停止，避免后续脚本在部分初始化的库上继续执行
set -e

# PostgreSQL（默认方言）：按文件名顺序导入 init/postgresql/ 下全部脚本
for f in docs/sql/init/postgresql/*.sql; do psql -v ON_ERROR_STOP=1 -d nebula -f "$f"; done

# MySQL（可选方言）：Oracle MySQL 8.0.19+；按文件名顺序导入 init/mysql/ 下全部脚本
for f in docs/sql/init/mysql/*.sql; do mysql --default-character-set=utf8mb4 -u root -p nebula < "$f"; done
```

全量初始化种子脚本使用 `VALUES ... AS new_values ON DUPLICATE KEY UPDATE` 写法，最低要求为 **Oracle MySQL 8.0.19**。MariaDB 及其他兼容实现尚未受验；实际受验版本待 DB-01 真实演练记录。

> **字符集：导入中文时最容易踩的坑。** 脚本文件本身是 UTF-8，但写入是否乱码取决于**导入时的会话字符集**。若客户端以 `latin1`（cp1252）连接——命令行客户端的默认字符集可能跟随系统 locale，部分 GUI 客户端的「文件编码」默认也不是 UTF-8——中文菜单、字典、参数名会被双重编码成 `å…¶ä»–é€šçŸ¥` 这类乱码，且**不报任何错**。
>
> - MySQL 命令行显式加 `--default-character-set=utf8mb4`（见上面的导入命令）；
> - PostgreSQL 侧确认 `client_encoding` 为 `UTF8`（`psql` 内可用 `\encoding UTF8`）；
> - 用 GUI 客户端导入 `.sql` 文件时，把文件编码显式设为 UTF-8。
>
> 导入后建议复核一句，期望返回 `登录日志` 与 `通知类别`：
>
> ```sql
> SELECT code, name FROM auth_menu WHERE code IN ('system-monitor-login-log', 'NOTIFY_CATEGORY');
> ```

版本升级**不要**重复执行 `init/` 下的脚本——那是给全新环境用的。

> **租户字段契约（0.2.5 起，0.4.0 起平台层改为 `'0'`）**：所有租户表的 `tenant_id` 为 `CHAR(32) NOT NULL CHECK (tenant_id <> '')`，**数据库不提供 DEFAULT**。初始化与升级脚本里的每条 `INSERT` 都必须显式写入 `tenant_id`：默认租户数据用 `@default_tenant_id`（MySQL）或 `current_setting('nebula.default_tenant_id')`（PostgreSQL），平台默认配置用 `'0'`（`TenantScopes.PLATFORM`）。`__system__` 已删除，新脚本不要再写它。否则约束会直接拒绝写入。

## 调度引擎脚本 —— Quartz 与 XXL-JOB 二选一

`nebula.scheduler.engine` 决定调度引擎（`quartz` 为默认，`xxl` 为备选），两者**互斥**，按选型只执行对应一方的脚本：

| | Quartz（默认） | XXL-JOB |
| --- | --- | --- |
| 表所在库 | 与调度器数据源同库：单体应用即业务库（`03-init-structure-quartz.sql` 建在当前连接的库）；调度器独立部署时为其自身数据源所在库 | **独立部署的 XXL Admin 数据库**（不在 nebula 主库，`init/` 中无对应脚本） |
| 初始化脚本 | 本仓库 `init/mysql/03-init-structure-quartz.sql` / `init/postgresql/03-init-structure-quartz.sql` | 官方 [`tables_xxl_job.sql`](https://github.com/xuxueli/xxl-job/blob/master/doc/db/tables_xxl_job.sql)，随 XXL Admin 部署执行 |
| 数据库支持 | 本仓库提供 MySQL / PostgreSQL 双方言脚本 | 官方仅提供 MySQL 脚本 |
| 默认存储 | 默认 RAMJobStore（进程内单节点，**无需建表**）；启用 JDBC 持久化（`org.quartz.jobStore.class=JobStoreTX`）时才需执行建表脚本 | XXL Admin 自管 |

选型速查：

- 默认 **Quartz + RAM 存储**（`nebula.scheduler.engine` 缺省即生效）：无需执行任何引擎脚本，无需额外部署
- 选 **Quartz + JDBC 持久化**：按数据库类型对**调度器数据源所在库**执行 `init/mysql/03-init-structure-quartz.sql` 或 `init/postgresql/03-init-structure-quartz.sql`（单体应用即业务库，docker-compose 已随业务库初始化自动执行）
- 选 **XXL-JOB**：不执行 `init/` 中的 Quartz 脚本；单独部署 XXL Admin 并用官方脚本初始化其 MySQL 库

## 版本目录 —— 增量升级

版本目录（如 `0.2.1/`）以**目标版本**命名，存放**升级到该版本**需要执行的增量脚本，同样按方言分子目录。它与 [变更记录](../projects/nebula/release/changelog.md) 的版本段落对应：某个版本目录里的内容，应当是发版时该版 CHANGELOG 段落中需要落库的部分，两者一起整理。

开发中的脚本放在 `unreleased/` 目录，**发版时**再整体更名为新版本号——与 CHANGELOG 中 `[Unreleased]` 段落改写为 `[X.Y.Z] - 日期` 是同一时机、同一动作。这两件事已由发版脚本一并完成，不要手工分开做（漏做会让本版增量 SQL 滞留在 `unreleased/` 而漏发）：

**写 `unreleased/` 增量脚本时，必须在同一次改动里把 `init/` 的全量建表脚本同步改到最终态**（`init/` 与任意提交点的代码一一对应）；发版只做更名与固化，不再回头补 `init/`。

```bash
# 发布 X.Y.Z 时执行（unreleased/ 为空则跳过，并重建空的 unreleased/；
# 同时把本行「当前版本为」与 CHANGELOG 的 [Unreleased] 一起收口）
scripts/set-version.sh X.Y.Z --release
```

脚本只做机械动作，**各版本目录的脚本说明（下方「当前状态」里的条目）仍需人工补写**。

升级规则：**从当前版本之后的下一个版本目录开始，按版本号升序逐个执行，直到目标版本目录为止（含目标版本自身）。**

以从 `0.1.0` 升级到 `0.2.1` 为例（假设使用 PostgreSQL，默认方言）：

1. 目标版本是 `0.2.1`，区间内只有 `0.2.1/` 一个目录（`0.1.0`、`0.2.0` 没有需要落库的变更，故不存在这两个目录）
2. 进入 `docs/sql/0.2.1/postgresql/`，按文件名顺序逐个执行（`01-xxx.sql`、`02-xxx.sql`……）
3. 执行完毕即到达 `0.2.1`；若之后还有 `0.3.0/`、`0.4.0/` 等目录，继续按版本号升序执行到目标版本为止

`unreleased/` 是不带版本号的例外：其中的脚本尚未随任何版本发布，**升级时不要执行**，仅用于在开发/预发环境上提前验证。

> **分发边界**：模板仓（`nebula-template`）只同步 `init/` 与已发布的 `<版本号>/` 目录，`unreleased/` 不会同步。升级脚本以仓库中对应版本目录为准；文档站只提供版本索引与说明，不承载可执行 SQL 的唯一来源，避免“拿最新版脚本去升旧库”。

约定：

- 目录名即目标版本；`unreleased/` 是唯一不以版本号命名的目录
- 每个版本目录内先选方言子目录，再按文件名前缀（`01-`、`02-`……）排序执行，先后依赖由前缀保证
- 两个方言子目录内的脚本同名成对（`NN-描述.sql`），按所用数据库进入对应目录执行
- 同一版本内不同变更合并进同一目录，序号在目录内唯一即可（不同版本目录之间可以重名）
- 每个脚本应可重复执行或自带存在性判断（`IF NOT EXISTS` / `ON CONFLICT` 等），避免中断后重跑失败

## 当前状态

当前版本为 `0.4.0`。

- `0.4.0/`：升级到 `0.4.0` 所需的增量脚本，含 SaaS 平台配置与数据迁移（`14`、`14a`、`15`、`99`；**破坏性变更，执行前必须物理备份并先阅读脚本注释**）、通知投递目标/模板、身份字段、渠道基础能力、存储策略与权限、国际化及其余升级脚本。MySQL 与 PostgreSQL 按各自目录文件名顺序执行；`14` 至 `15` 的 SaaS 迁移必须按顺序执行，`99` 用于迁移后校验。
- `0.2.1/`：升级到 `0.2.1` 所需的增量脚本（`auth_login_record` 端类型列；移除失效的 `spring.servlet.multipart.*` 参数、新增 `storage.upload.*` 上传策略参数）；版本低于 `0.2.1` 的环境执行本目录脚本即可对齐。
- `0.2.2/`：升级到 `0.2.2` 所需的增量脚本（新增微信登录提供商开关参数 `login.oauth2.provider.wechat.enabled`，默认关闭；该开关覆盖网站应用扫码与小程序两个渠道）。
- `0.2.4/`：升级到 `0.2.4` 所需的增量脚本。**`0.2.3` 打标签时漏了更名**，其增量脚本滞留在 `unreleased/`，故一并归入本目录——`0.2.4/` 的集合等于「`0.2.3` + `0.2.4`」的落库变更，从任何低于 `0.2.4` 的版本升级都按本目录顺序执行一遍（已在 `0.2.3` 上跑过部分脚本的环境重跑即可，各脚本幂等）：
  - `01-notify-category-preference.sql`：通知类别可管理化与订阅偏好（新增 `sys_notify_category` 并写入 5 条内置类别、`category_code` 列、用户偏好表；**删除**免打扰表 `sys_notify_user_setting`；新增「通知类别」菜单与按钮权限）；
  - `02-app-release.sql`：应用版本发布记录表 `frontend_app_release`；
  - `03-notify-push-device.sql`：移动推送设备注册表与逐设备投递明细表；
  - `04-storage-file-variant.sql`：存储派生版本表 `storage_file_variant`；
  - `05-default-role-org-param.sql`：恢复「自助注册自动建号」的默认角色 / 默认组织两个登录参数（`login.oauth2.default-role-id` / `login.oauth2.default-org-id`，键名保留历史前缀，作用域见脚本头注释；用 `INSERT IGNORE` / `ON CONFLICT DO NOTHING`，**不覆盖**运维已配的值）。
- `0.2.5/`：升级到 `0.2.5` 所需的增量脚本，按文件名顺序执行：
  - `01-api-permission.sql`：接口权限 `auth_api` 表（新增 `API` 资源类型）；新增「接口管理」「接口权限」两个菜单与 `AUTH_API_CREATE` / `AUTH_API_EDIT` / `AUTH_API_DELETE` 三个按钮，4 行内置接口权限码，并为 `ADMIN` 补授权；同时把 4 个纯接口权限码（`AUDIT_RECORD_VIEW` / `PARAM_GENERAL_CONFIG_QUERY` / `FRONTEND_APP_RELEASE_QUERY` / `STORAGE_FILE_QUERY`）已授出的 `BUTTON` 授权**迁移**为 `API` 授权并删除旧 `auth_button` 行（按 `code` 关联重指，已授权主体不丢权限）；
  - `02-button-permission-backfill.sql`：补登记 12 个此前只在代码里声明、未落 `auth_button` 的内置按钮权限码（`param` / `scheduler` / `frontend` 及通知模块新增项），并为 `ADMIN` 补齐授权；无归属菜单的 8 个码不在范围内；
  - `03-notify-channel-dict.sql`：`NOTIFY_CHANNEL_TYPE` 字典补「移动推送」（`PUSH`，排序 6）项，修复模板 PUSH 变体页签与 PUSH 发送记录的渠道标签空白。

- `0.3.0/`：升级到 `0.3.0` 所需的增量脚本，按文件名顺序执行（**含破坏性变更**，升级前先备份并阅读脚本头注释）：
  - `01-site-message-category.sql`：`sys_site_message` 增加通知类别冗余列 `category_code`（`NOT NULL DEFAULT 'DEFAULT'`），按 `record_id` 从 `sys_notify_record` 回填，并新增 `(receiver_user_id, category_code)` 索引，支撑站内信列表的类别标签与筛选；
  - `02-menu-type-not-null.sql`：`auth_menu.type` 先把历史空值回填为 `MENU`，再改为 `NOT NULL DEFAULT 'MENU'`，避免类型为空的菜单把整段子树渲染成不可达；
  - `03-sys-param-encrypted-flag.sql`：`sys_param` 增加「加密存储」标记列 `is_encrypted`，并标记存量机密参数行（`nebula-base-crypto` 同批次，密钥配置见该模块 README）；
  - `04-exposure-hardening.sql`：暴露面治理——登记动态缓存查询接口权限码 `FRONTEND_CACHE_QUERY` 并补 `ADMIN` 授权；删除密码重置模板的 `defaultPassword` 字段行并把正文里的密码占位符换成「向管理员索取 / 忘记密码」文案；
  - `05-notify-template-thymeleaf-html.sql`：通知模板切换到 Thymeleaf 语法并支持 HTML 正文——新增 `html_content_template` 列、把存量模板中的 `${key}` 改写为 `[(${key})]`、复核字段编码。**`${key}` 裸占位符不再被解释**，未完成迁移的模板会把占位符原样发出。

`unreleased/` 存放下一个版本尚未发版的增量脚本（`mysql/`、`postgresql/` 两个方言子目录各一套，按文件名成对、按文件名顺序执行；某一方言无需变更时保留同名空操作脚本）：

  - `01-boolean-column-types.sql`：布尔列类型修正。PostgreSQL 侧把实体为 `Boolean`、建表却为 `SMALLINT` / `VARCHAR(1)` 的列统一改为 `BOOLEAN`——`auth_login_record.is_success`、`scheduler_job` 的 3 个开关、Quartz 的 8 个布尔列；不改会导致 MyBatis / Quartz 用 `setBoolean` 写入时报类型不匹配。MySQL 侧对应列本来就是 `TINYINT(1)` / `VARCHAR(1)`，驱动会转成 1/0，脚本为空操作。
  - `02-quartz-indexes.sql`：Quartz 索引对齐官方 DDL。两个方言都补 `QRTZ_JOB_DETAILS(SCHED_NAME, JOB_GROUP)` 的 `IDX_QRTZ_J_GRP`；PostgreSQL 侧另外把 `idx_qrtz_t_jg` 从误用的 `trigger_group` 修正为 `job_group`。脚本幂等，可重复执行。
  - `03-notify-record-delete-button.sql`：登记通知记录批量删除按钮权限码 `NOTIFY_RECORD_DELETE`（归属菜单「通知记录」），并为 `ADMIN` 补授权（并行开发的通知记录批量删除功能，与加宽/密钥两脚本无先后依赖）。不执行则管理端按钮权限页看不到该码、授不出去，非管理员角色的「批量删除」会被后端拒绝。方言差异仅为写法：按 `code` upsert（MySQL `ON DUPLICATE KEY UPDATE` / PostgreSQL `ON CONFLICT (tenant_id, code) DO UPDATE`），默认租户 ID 分别取 `@default_tenant_id` 变量与 `current_setting('nebula.default_tenant_id')`；无 DDL 变更。
  - `04-notify-record-channel-type-width.sql`：`sys_notify_record.channel_type` 由 `VARCHAR(20)` 加宽到 `VARCHAR(32)`。钉钉渠道类型 `DINGTALK_GROUP_WEBHOOK` 有 22 个字符，而发送流程是「先落记录再发请求」，20 位宽会让钉钉发送在**落库阶段**就失败（MySQL 严格模式 `1406 Data too long` / PostgreSQL `22001 value too long`），钉钉请求根本发不出去；加宽后与 `sys_notify_template_variant.channel_type`、`sys_notify_channel_target.channel_type` 的既有 32 位宽对齐，避免下个渠道名再超一字符就复发。方言差异：MySQL 用 `MODIFY COLUMN`（整体重写列定义，脚本里显式保留 `NOT NULL` 与列注释），PostgreSQL 用 `ALTER COLUMN ... TYPE`（varchar 之间只放宽长度，不需 `USING`、不重写数据）。幂等：两条语句重复执行结果一致、不报错。**回滚前置条件**：把列改回 `VARCHAR(20)` 前必须先确认存量值均 ≤ 20 字符（`SELECT id, channel_type FROM sys_notify_record WHERE CHAR_LENGTH(channel_type) > 20;`，PostgreSQL 用 `length(...)`），否则缩窄会失败或截断数据；加宽本身对旧代码无影响，只回滚代码不必回滚本脚本。
  - `05-notify-channel-target-sign-secret.sql`：`sys_notify_channel_target` 新增钉钉加签密钥密文列 `sign_secret_cipher VARCHAR(1024) NULL`（列注释「加签密钥密文（enc: 前缀）」，PostgreSQL 侧用 `COMMENT ON COLUMN` 补注释）。密钥必须能读回才能加签，而存进既有 `config_json` 会被接口原样返回、无加密无校验，等于明文泄露（webhook 地址本身就是凭据），因此单独建密文列：值由 `nebula-base-crypto` 以「表 + 列 + 行 id + 租户」为作用域加密，落库形态带 `enc:` 前缀，密文搬到别的行解不开。接口侧只写入 `signSecret`、只读出 `hasSignSecret`，任何响应都不回显本列。方言差异与幂等策略：MySQL 的 `ADD COLUMN` 不支持 `IF NOT EXISTS`，脚本先查 `information_schema.columns` 再 `PREPARE` 动态执行，列已存在时执行 `SELECT 1` 空操作；PostgreSQL 直接用 `ADD COLUMN IF NOT EXISTS`，重复执行为空操作。回滚时可保留该列（不生效），确认不再需要加签能力后再删列；**删列会永久丢失已配置的密钥，回滚前先让运维把各机器人密钥另行存档**。

  - `14a-storage-quota-usage-base-entity.sql`：把 `storage_quota_usage` 从 `tenant_id` 主键升级为 `BaseEntity` 结构（`id` 主键、`tenant_id` 唯一索引，并补 `is_limited` / `create_time` / `update_time`）。兼容已执行旧版 `14-saas-platform-config.sql` 的环境，脚本幂等；`15-saas-platform-data-migration.sql` 的存储用量聚合与 `init/` 全量脚本均已同步新结构，默认租户用量行 `is_limited = false`（不限制上限，但仍记录用量）。
  - `16-auth-person-contact-identifiers.sql`：为全局 `auth_person` 增加可空的规范化手机号、邮箱及验证时间列，并为非空个人联系方式建立全局唯一索引；不从租户用户联系方式回填。执行前分别运行 MySQL/PostgreSQL 脚本注释中的 `(person_id, tenant_id)` 重复关联预检，人工解决重复并复查至无结果；避免预检与建唯一索引之间继续写入冲突关联。初始化 DDL 已同步该结构。
  - `22-tenant-provisioning-columns.sql`：给 `auth_tenant` 补 `provision_attempt`、`provision_input_json`，给 `auth_tenant_template` 补 `snapshot_json`；初始化 DDL 已同步该结构，存量库执行本脚本补齐后可正常支持租户开通与模板升级。
  - `23-auth-person-column-names.sql`：把 `auth_person` 的 `password_hash` → `password`、`email_normalized` → `email`、`phone_normalized` → `phone`，并同步重命名唯一索引；列内数据语义不变（`password` 仍为 BCrypt 单向哈希，`email` / `phone` 仍为规范化值）。可重复执行，兼容已执行过旧版 `16-auth-person-contact-identifiers.sql` 的环境。
  - `24-storage-quota-formal-files.sql`：存储配额口径切换为只统计正式文件——按 `storage_file` 记录汇总重算各租户 `used_bytes`，将 `reserved_bytes` 清零，并删除废弃的 `storage_upload_task.reserve_bytes` 列。修复历史配额统计与正式文件记录不一致造成的偏差；可重复执行，PostgreSQL 用 `DROP COLUMN IF EXISTS`，MySQL 用 `information_schema.columns` 动态判断。
  - `27-storage-remove-direct-upload-columns.sql`：删除 `storage_upload_task.upload_mode`、`object_key`、`expire_time` 三个已废弃字段；PostgreSQL 使用 `DROP COLUMN IF EXISTS`，MySQL 逐列检查 `information_schema.columns` 后用 `PREPARE` 动态删除，可重复执行。执行前须盘点并按存储服务商流程清理历史 quarantine 前缀下的遗留对象；本 SQL 只删数据库列，不会删除对象存储对象。历史迁移中给未完成任务设置 `expire_time` 的更新逻辑不需单独运行，删除该列已覆盖其用途。

`0.1.0`、`0.2.0` 没有版本目录：这两个版本没有需要落库的变更，全新环境直接执行 `init/` 即可。

从 `0.2.0` 升级到 `0.2.1` 时，除执行 `0.2.1/` 下的脚本外，还需确认应用 `application.yml` 的静态传输口径不小于业务上限：

```yaml
spring.servlet.multipart.max-file-size: 110MB    # >= storage.upload.max-file-size（默认 100MB）
spring.servlet.multipart.max-request-size: 120MB  # >= max-file-size + 文本字段开销
server.tomcat.max-part-header-size: 10KB          # 长文件名场景，默认 512B 容易触发上传失败
```

`nebula-storage` 启动时会自检该口径，静态口径小于业务上限将直接启动失败。

新增或修改表结构时，**同一次改动**内既写 `unreleased/` 增量脚本（含 `mysql/`、`postgresql/` 两个方言子目录），也直接同步 `init/` 的全量建表脚本，保证任意提交点的代码与 `init/` 建出来的库结构都对得上；`init/` 不是发版时才刷新的。发版只是固化和交付：`scripts/set-version.sh X.Y.Z --release` 把 `unreleased/` 整体更名为版本号目录，并把 CHANGELOG 的 `[Unreleased]` 段落收口为版本段落。
