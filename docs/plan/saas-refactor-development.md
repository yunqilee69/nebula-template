# NEBULA SaaS 重构开发说明（实施手册）

> 配套文档：总体设计见 `docs/plan/saas-refactor-design.md`；行业对照见 `docs/plan/saas-refactor-options.md`；身份专题见 `docs/plan/oauth2-identity-tenant-resolution.md`。
> 本文回答：**具体改哪些文件、按什么顺序改、每步怎么验收、怎么回滚**。
> 状态：**已实施**（2026-07，分支 `feat/saas-platform-refactor`）。下文保留为实施记录；与代码不一致时以代码为准。2026-12 起普通上传统一由服务端中转；旧直传字段由 `docs/sql/unreleased/27-storage-remove-direct-upload-columns.sql` 删除，配额 API 保留。其余未逐项改写的直传、配额预留与 quarantine 条目均属于早期实施记录，不代表当前实现。

---

## 0. 阅读顺序

1. 先读设计文档 §0–§1（三种租户语义、平台行模型、默认租户、开户模板），否则后面的代码改动会看不懂。
2. 再读本文 §2（里程碑）确认顺序与依赖。
3. 动手前读 §3（DDL）与 §4（实现规范）。
4. 每个 PR 对照 §7（测试）与 §10（DoD）自检。

---

## 1. 开发约定

### 1.1 硬约束

| 约束 | 说明 |
|---|---|
| 代码是真源 | 任何文档与代码冲突，以代码为准；本重构同时修正文档，不允许"文档先写、代码后补"造成二次漂移 |
| 规范优先 | `docs/spec/` 是硬约束；本重构会**修改** `docs/spec/12-multitenancy.md`（平台作用域、JobKey、模板表），修改后规范与代码必须一致 |
| 只走 `-local` | 本期单体默认内嵌，不实现 `-remote` 的新能力；`-remote` 只保持编译与契约同步 |
| 缓存默认 Redis | 所有新缓存必须同时支持 Redis/Caffeine，但默认 `nebula.cache.type=redis` |
| 平台行只能控制平面写 | 数据平面任何接口不得接受 `tenantId` 参数，也不得写 `tenant_id='0'` |
| 不做存量数据大迁移的借口 | 单→多切换不迁数据；但字典/参数的"等值复制行清理"与密文 AAD 迁移必须做 |

### 1.2 提交与分支

按 `AGENTS.md`：功能变更走独立分支并开 PR 审查，提交信息 `type(scope): subject`。本重构的提交拆分为：

```text
feat(base): 引入平台配置作用域与平台行读写入口
feat(dict): 支持平台字典与租户项级覆盖
feat(param): 支持平台参数与租户覆盖
feat(scheduler): 任务定义平台化与租户参数覆盖
feat(storage): 服务端上传与租户配额
feat(auth): 平台默认登录方式与外部身份命名空间
feat(auth): 租户开通模板与步骤表
docs(spec): 更新多租户规范中的平台作用域与 JobKey
```

### 1.3 禁止事项

- 禁止在业务代码里 `TenantContext.ignore()` 读配置表；
- 禁止把 `'0'` 写死在 SQL/字符串里，必须用 `TenantScopes.PLATFORM`；
- 禁止平台删除/改写租户行；
- 禁止用"业务表 count 是否大于 0"判断开通步骤是否完成；
- 禁止在日志、审计、事件里输出 `client_secret`、AK/SK、参数明文。

---

## 2. 里程碑与任务分解

### 2.1 依赖关系

```text
P0 平台作用域内核
 ├─ P1 字典 + 参数
 ├─ P2 定时任务
 ├─ P3 存储
 ├─ P4 登录/身份
 └─ P5 开户模板
        └─ P6 清理与文档
```

P1–P5 之间**没有强依赖**，可以并行；但都依赖 P0。P5 建议在 P1/P4 之后做，因为模板要引用新的平台配置行。

### 2.2 P0：平台作用域内核

| 任务 | 文件/位置 | 产出 |
|---|---|---|
| P0-1 常量 | `nebula-base-common/.../tenant/TenantScopes.java` | `PLATFORM="0"`、`isPlatform()`、`assertNotPlatform()` |
| P0-2 平台读写入口 | `nebula-base-common/.../tenant/PlatformConfigStore.java` | 接口 + `TenantContext.runAs` 实现 |
| P0-3 填充保护 | `nebula-base-mybatis/.../handler/BaseFieldHandler.java` | 平台作用域下 `tenant_id` 填 `'0'`；租户上下文禁止写入 `'0'` |
| P0-4 表登记 | `TenantTableRegistry.java` | 新表登记；删除 `storage_file_variant` |
| P0-5 缓存清理 | `nebula-base-cache/.../support/CachePrefixEvictor.java` | `SCAN` + `UNLINK`；按模块/租户前缀 |
| P0-6 变更事件 | `nebula-event` + 各模块 | `PlatformConfigChangedEvent(module, operatorId)` |
| P0-7 审计 | `nebula-audit` | 平台配置变更记 `tenant_id='0'`、`targetTenantId` |
| P0-8 启动校验 | `DefaultTenantValidator` | 默认租户存在、ACTIVE、有域名（多租户时）、`provision_status=ACTIVE` |
| P0-9 删除系统租户 | `TenantProperties` / `TenantContext` / `NebulaCommonAutoConfiguration` / `TenantResolver` | 删除 `systemTenantId`、`runAsSystem`、`configureSystemTenantId`、`SYSTEM_TENANT_ID` 分支；新增 `runAsPlatform` |

**验收**：单测证明"租户上下文读不到平台行"、"平台上下文只看到 `'0'` 行"、"租户不能写 `'0'`"。

### 2.3 P1：字典 + 参数

| 任务 | 文件/位置 | 产出 |
|---|---|---|
| P1-1 DDL | `docs/sql/init/mysql/01-init-structure.sql` + PG + `docs/sql/unreleased/**` | 见 §3 |
| P1-2 字典实体 | `DictTypeEntity` / `DictItemEntity` | 新字段映射 |
| P1-3 合并器 | `nebula-dict-core/.../support/DictMergeResolver.java` | 平台+租户合并（纯函数，可单测） |
| P1-4 写规则 | `DictServiceImpl` | 平台项不可改 value、不可删、覆盖行校验 |
| P1-5 平台接口 | `nebula-dict-local/.../PlatformDictController.java` | `/api/platform/dict/**` |
| P1-6 参数解析 | `SystemParamServiceImpl#getParamValueByKey` | 三级回退 |
| P1-7 参数历史 | `SystemParamHistoryDao` + `sys_param_history` | 写前快照、回滚接口 |
| P1-8 AAD 迁移 | `SysParamCryptoScope` + `ParamEncryptScopeMigrateJobHandler` | 双 AAD 读、新 AAD 写 |
| P1-9 平台接口 | `PlatformParamController` | `/api/platform/param/**` |
| P1-10 前端 | `web/src/pages/system/config/{dict,param}` | 来源列、恢复默认、平台项只读 |
| P1-11 控制台 | `control/src/pages/platform/{dict,param}` | 平台行维护 |

**验收**：见 §7.1 用例 `DICT-*`、`PARAM-*`。

### 2.4 P2：定时任务

| 任务 | 文件/位置 | 产出 |
|---|---|---|
| P2-1 DDL | `scheduler_job_param` | 见 §3 |
| P2-2 定义平台化 | `SchedulerJobSyncRunner` | 改为 `runAs(PLATFORM)` |
| P2-3 参数解析 | `JobParamResolver` + `SchedulerDispatchService` | 三级合并 + `paramClass` 校验 |
| P2-4 fanout | `SchedulerTenantFanoutService` | 分页查 ACTIVE 租户、分批、并发度可配 |
| P2-5 每租户 run | `SchedulerDispatchService#dispatchForTenant` | 独立 requestId/事务/异常隔离 |
| P2-6 保留策略 | `SchedulerJobRunCleanupJobHandler` | 按天清理，配置 `nebula.scheduler.run-retention-days` |
| P2-7 平台接口 | `PlatformSchedulerController` | 平台任务管理 |
| P2-8 租户接口 | `SchedulerController` | 只读 + 参数读写 |
| P2-9 前端 | `web/src/pages/system/monitor/scheduled-task` | 参数抽屉、只读任务 |
| P2-10 控制台 | `control/src/pages/platform/scheduler` | 任务管理、失败率 |

**验收**：`JOB-*` 用例。

### 2.5 P3：存储

| 任务 | 文件/位置 | 产出 |
|---|---|---|
| P3-1 DDL | `auth_tenant.storage_limit_bytes`、`storage_quota_usage`、`storage_upload_task` 扩展 | 见 §3 |
| P3-2 SPI | `StorageBinaryStore` | 服务端内容读写与 GET 下载直链 |
| P3-3 厂商实现 | `-provider-minio` / `-aliyun-oss` / `-tencent-cos` | 下载直链签名 |
| P3-4 配额 | `StorageQuotaService` | 原子预留/释放/转正 |
| P3-5 上传链路 | `StorageServiceImpl` | 整文件/分片服务端中转、业务绑定转正式区 |
| P3-6 清理 | `StorageUploadTaskCleanupJobHandler` | 过期任务及临时内容 |
| P3-7 安全 | `StorageSecurityValidator` | 魔数、endpoint 白名单、扫描钩子 |
| P3-8 前端 | `web/src/pages/system/storage` + 上传组件 | 服务端上传、分片、配额展示 |
| P3-9 控制台 | `control/src/pages/platform/storage` | 平台后端、租户配额 |

**验收**：`STORAGE-*` 用例。

### 2.6 P4：登录与身份

| 任务 | 文件/位置 | 产出 |
|---|---|---|
| P4-1 DDL | `auth_oauth2_account` 扩展、`auth_external_identity` | 见 §3 |
| P4-2 配置解析 | `TenantOAuth2ProviderConfigResolver` | 租户行 → 平台行 → 不可用 |
| P4-3 统一入口 | `OAuth2LoginController` | `/api/auth/oauth2/{provider}/prepare|callback` |
| P4-4 state | `OAuth2LoginStateCacheService` | `tenantId/providerConfigId/channel/nonce/PKCE` |
| P4-5 身份解析 | 各 `OAuth2ProviderClient` | 返回 `ExternalIdentity`（namespace + subject） |
| P4-6 绑定 | `OAuth2LoginServiceImpl` / `OAuth2BindingServiceImpl` | 新唯一键、冲突处理、takeover 强认证 |
| P4-7 小程序 | `OAuth2MiniTenantResolverImpl` | appId 唯一 + 显式租户一致性 |
| P4-8 平台接口 | `PlatformOAuth2ProviderController` | `tenant_id='0'` 配置 |
| P4-9 前端 | `web/src/pages/login` + 租户设置 | provider 来源、绑定 |
| P4-10 控制台 | `control/src/pages/platform/login` | 平台默认登录方式 |
| P4-11 移动端 | `mobile/src/screens/LoginScreen.tsx` | 本期只做租户码 + 账密 |

**验收**：`AUTH-*` 用例。

### 2.7 P5：开户模板

| 任务 | 文件/位置 | 产出 |
|---|---|---|
| P5-1 DDL | `auth_tenant_template`、`auth_tenant_provision_step`、`auth_tenant_template_apply`、`auth_tenant` 扩展 | 见 §3 |
| P5-2 代码模板 | `nebula-auth-core/src/main/resources/tenant-template/default.json` | 菜单/角色/权限骨架 |
| P5-3 模板服务 | `TenantTemplateService` | 读取/合并代码模板与库模板 |
| P5-4 步骤编排 | `TenantProvisioningService` | 12 步、状态机、重试 |
| P5-5 改造开户 | `PlatformTenantServiceImpl#create` | 调用 P5-4，模板来自代码/`auth_tenant_template`，**不再读 `__system__`** |
| P5-6 模板升级 | `TenantTemplateApplyService` | diff、dry-run、只做加法 |
| P5-7 控制台 | `control/src/pages/platform/tenant-templates` | 模板编辑、发布、升级 |
| P5-8 存量回填 | 迁移脚本 | `template_code='default'`、`template_version=1` |
| P5-9 删除系统租户 | 迁移脚本 + `TenantResourceProvisioner` / `DictTenantDataProvisioner` / `ParamTenantDataProvisioner` / `NotifyTenantDataProvisioner` | 导出模板后物理删除 `__system__` 全部行；删除四个 Provisioner 与 SPI |

**验收**：`PROV-*` 用例。

### 2.8 P6：清理与文档

- 删除 `DictTenantDataProvisioner` / `ParamTenantDataProvisioner` / `NotifyTenantDataProvisioner` 及其测试；
- 删除 `TenantResourceProvisioner` 与 `TenantDataProvisioner` SPI；
- 通知类别/模板/字段/变体切换为 `tenant_id='0'` 平台行 + 租户覆盖（`NotifyTemplateMergeResolver`）；
- 删除 `notify` 模块中"从系统租户复制"的逻辑与测试；
- 删除 `dictItemByType` 空转缓存；
- 更新 `docs/projects/nebula/{dict,param,storage,auth}/**`；
- 新建 `docs/projects/nebula/scheduler/**` 并登记侧边栏；
- 更新 `docs/spec/12-multitenancy.md`、`docs/spec/04-database.md`（新表命名）、`docs/spec/09-security.md`（直传与配额）；
- 更新 `docs/projects/nebula/release/changelog.md` 的 `[Unreleased]`。

---

## 3. 数据库变更

### 3.1 变更清单

| 阶段 | 表 | 变更 |
|---|---|---|
| P0 | — | 无 DDL |
| P1 | `sys_dict_type` | `platform_type_id`、`is_builtin`；唯一键 `(tenant_id, platform_type_id)` |
| P1 | `sys_dict_item` | `platform_item_id`、`is_hidden`；唯一键 `(tenant_id, dict_code, item_value)` |
| P1 | `sys_param_history` | 新建 |
| P2 | `scheduler_job_param` | 新建 |
| P3 | `auth_tenant` | `storage_limit_bytes`（配额上限） |
| P3 | `storage_quota_usage` | 新建（用量/预留） |
| P3 | `storage_upload_task` | 本阶段历史字段 `upload_mode`、`reserve_bytes`、`object_key`、`expire_time`（后续迁移已删除） |
| P4 | `auth_oauth2_account` | `provider_config_id`、`namespace_type`、`namespace_id`、`external_subject`；重建唯一键 |
| P4 | `auth_external_identity` | 新建（可选） |
| P5 | `auth_tenant_template`、`auth_tenant_provision_step`、`auth_tenant_template_apply` | 新建 |
| P5 | `auth_tenant` | `template_code`、`template_version`、`provision_status` |
| P6 | `sys_notify_category` | `platform_category_id` |
| P6 | `sys_notify_template` | `platform_template_id`、唯一键 `(tenant_id, platform_template_id)` |
| P6 | `sys_notify_template_field` | `platform_field_id` |
| P6 | `sys_notify_template_variant` | `platform_variant_id` |

### 3.2 MySQL DDL

```sql
-- ============ P1 字典 ============
ALTER TABLE sys_dict_type
    ADD COLUMN platform_type_id CHAR(32) NULL COMMENT '平台字典类型ID；租户继承行填写',
    ADD COLUMN is_builtin TINYINT(1) NOT NULL DEFAULT 0 COMMENT '平台内建，租户不可删除',
    ADD UNIQUE KEY uk_dict_type_platform (tenant_id, platform_type_id);

ALTER TABLE sys_dict_item
    ADD COLUMN platform_item_id CHAR(32) NULL COMMENT '平台字典项ID；租户覆盖行填写',
    ADD COLUMN is_hidden TINYINT(1) NOT NULL DEFAULT 0 COMMENT '租户隐藏平台项',
    ADD UNIQUE KEY uk_dict_item_value (tenant_id, dict_code, item_value);

-- ============ P1 参数历史 ============
CREATE TABLE sys_param_history (
    id CHAR(32) NOT NULL,
    tenant_id CHAR(32) NOT NULL COMMENT '0=平台行',
    param_key VARCHAR(150) NOT NULL,
    old_value TEXT NULL COMMENT '脱敏值或密文，禁止明文',
    new_value TEXT NULL,
    old_encrypted TINYINT(1) NOT NULL DEFAULT 0,
    new_encrypted TINYINT(1) NOT NULL DEFAULT 0,
    change_source VARCHAR(20) NOT NULL COMMENT 'CONTROL/TENANT/SYSTEM',
    operator_id CHAR(32) NULL,
    operator_name VARCHAR(128) NULL,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_param_history_key (tenant_id, param_key, create_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='参数变更历史';

-- ============ P2 任务参数 ============
CREATE TABLE scheduler_job_param (
    id CHAR(32) NOT NULL,
    tenant_id CHAR(32) NOT NULL COMMENT '0=平台默认',
    job_code VARCHAR(128) NOT NULL,
    param_json LONGTEXT NOT NULL,
    param_version INT NOT NULL DEFAULT 1,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_job_param (tenant_id, job_code),
    KEY idx_job_param_job (job_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='租户级任务参数覆盖';

-- ============ P3 存储 ============
-- 配额上限放租户表（控制平面维护）
ALTER TABLE auth_tenant
    ADD COLUMN storage_limit_bytes BIGINT NOT NULL DEFAULT 0 COMMENT '存储配额上限，0=不限制';

-- 用量与预留放存储模块自有表（高频原子更新，避免与租户资料争锁）
CREATE TABLE storage_quota_usage (
    tenant_id CHAR(32) NOT NULL,
    used_bytes BIGINT NOT NULL DEFAULT 0 COMMENT '正式文件占用',
    reserved_bytes BIGINT NOT NULL DEFAULT 0 COMMENT '未完成任务的预留',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='租户存储用量';

-- 以下为重构阶段的历史草案；当前字段已由未发布迁移脚本删除。
ALTER TABLE storage_upload_task
    ADD COLUMN upload_mode VARCHAR(16) NOT NULL DEFAULT 'SERVER_PROXY' COMMENT 'SERVER_PROXY/DIRECT',
    ADD COLUMN reserve_bytes BIGINT NOT NULL DEFAULT 0 COMMENT '配额预留',
    ADD COLUMN object_key VARCHAR(500) NULL COMMENT '直传对象键',
    ADD COLUMN expire_time DATETIME NULL COMMENT '凭证/任务过期时间';

-- ============ P4 身份 ============
ALTER TABLE auth_oauth2_account
    ADD COLUMN provider_config_id CHAR(32) NULL COMMENT '平台或租户配置ID',
    ADD COLUMN namespace_type VARCHAR(32) NULL COMMENT 'WECHAT_APP/WECHAT_OPEN_PLATFORM/OIDC_ISSUER/GITHUB',
    ADD COLUMN namespace_id VARCHAR(255) NULL COMMENT 'appId/开放平台账号/issuer',
    ADD COLUMN external_subject VARCHAR(255) NULL COMMENT 'openid/unionid/sub/user id';

-- 回填完成后再重建唯一键（顺序不能反）
-- ALTER TABLE auth_oauth2_account DROP INDEX uk_provider_user;
-- ALTER TABLE auth_oauth2_account
--     ADD UNIQUE KEY uk_oauth2_external (tenant_id, provider_config_id, namespace_type, namespace_id, external_subject);

CREATE TABLE auth_external_identity (
    id CHAR(32) NOT NULL,
    namespace_type VARCHAR(32) NOT NULL,
    namespace_id VARCHAR(255) NOT NULL,
    external_subject VARCHAR(255) NOT NULL,
    person_id CHAR(32) NULL,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_external_identity (namespace_type, namespace_id, external_subject)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='全局外部身份（可选）';

-- ============ P5 开户模板 ============
CREATE TABLE auth_tenant_template (
    id CHAR(32) NOT NULL,
    code VARCHAR(64) NOT NULL,
    name VARCHAR(100) NOT NULL,
    version INT NOT NULL DEFAULT 1,
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT/PUBLISHED/ARCHIVED',
    content_json LONGTEXT NOT NULL,
    remark VARCHAR(255) NULL,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_tenant_template (code, version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='租户开通模板';

CREATE TABLE auth_tenant_provision_step (
    id CHAR(32) NOT NULL,
    tenant_id CHAR(32) NOT NULL,
    step_code VARCHAR(64) NOT NULL,
    status VARCHAR(20) NOT NULL COMMENT 'PENDING/RUNNING/SUCCESS/FAILED/SKIPPED',
    attempt INT NOT NULL DEFAULT 0,
    error_code VARCHAR(64) NULL,
    error_message VARCHAR(512) NULL,
    start_time DATETIME NULL,
    finish_time DATETIME NULL,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_provision_step (tenant_id, step_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='租户开通步骤';

CREATE TABLE auth_tenant_template_apply (
    id CHAR(32) NOT NULL,
    tenant_id CHAR(32) NOT NULL,
    from_version INT NULL,
    to_version INT NOT NULL,
    result VARCHAR(20) NOT NULL,
    detail_json LONGTEXT NULL,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_template_apply_tenant (tenant_id, create_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='租户模板升级记录';

ALTER TABLE auth_tenant
    ADD COLUMN template_code VARCHAR(64) NULL,
    ADD COLUMN template_version INT NULL,
    ADD COLUMN provision_status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
        COMMENT 'REQUESTED/PROVISIONING/VERIFYING/ACTIVE/FAILED';
-- storage_limit_bytes 已在 P3 添加；若 P5 先于 P3，可按阶段拆脚本

-- ============ P6 通知模板平台行 ============
ALTER TABLE sys_notify_category
    ADD COLUMN platform_category_id VARCHAR(64) NULL COMMENT '平台类别ID；租户覆盖行填写',
    ADD UNIQUE KEY uk_notify_category_platform (tenant_id, platform_category_id);

ALTER TABLE sys_notify_template
    ADD COLUMN platform_template_id VARCHAR(64) NULL COMMENT '平台模板ID；租户覆盖行填写',
    ADD UNIQUE KEY uk_notify_template_platform (tenant_id, platform_template_id);

ALTER TABLE sys_notify_template_field
    ADD COLUMN platform_field_id VARCHAR(64) NULL COMMENT '平台字段ID；租户覆盖行填写';

ALTER TABLE sys_notify_template_variant
    ADD COLUMN platform_variant_id VARCHAR(64) NULL COMMENT '平台渠道变体ID；租户覆盖行填写';
```

### 3.3 PostgreSQL 差异

- `TINYINT(1)` → `BOOLEAN`；`DATETIME` → `TIMESTAMP`；
- 唯一索引用 `CREATE UNIQUE INDEX`（部分可空列加 `WHERE ... IS NOT NULL`）；
- `ON DUPLICATE KEY UPDATE` → `ON CONFLICT (...) DO UPDATE`；
- `AUTO_INCREMENT` 不存在（本项目主键为 `CHAR(32)`，无影响）。

### 3.4 初始化数据

1. 平台行 `tenant_id='0'` 的字典/参数（由 `__system__` 模板导出，导出后删除源行）；
2. `auth_tenant_template` 的 `default@1`；
3. `auth_tenant.storage_limit_bytes` 的默认值（可选：0 表示不限制）；
4. `scheduler_job_param` 不需要初始化（平台默认参数仍在 `scheduler_job.default_param_json`）；
5. `sys_notify_category` / `sys_notify_template` / `sys_notify_template_field` / `sys_notify_template_variant` 的 `tenant_id='0'` 平台行（由 `__system__` 导出）。

### 3.5 迁移顺序（每个版本目录一份脚本）

```text
1. 建表/加列（可空）
2. 回填平台行（tenant_id='0'）
3. 清理与平台等值的租户行（字典/参数）
4. 回填 auth_oauth2_account 命名空间字段
5. 重建唯一键
6. 回填 auth_tenant.template_code/version/provision_status
7. 回填通知平台行并清理与平台等值的租户通知行
8. 删除 __system__ 的 auth_* 行与租户行（先备份）
9. 校验脚本（行数、空值、重复值、__system__ 零残留、通知平台行完整）
```

**回滚**：每个脚本配 `*-rollback.sql`；唯一键重建前先备份 `auth_oauth2_account`；AAD 迁移保留旧密文副本 7 天。

---

## 4. 后端实现规范

### 4.1 平台作用域

```java
public final class TenantScopes {
    public static final String PLATFORM = "0";
    public static boolean isPlatform(String tenantId) { return PLATFORM.equals(tenantId); }
    public static void assertTenant(String tenantId) {
        if (!StringUtils.hasText(tenantId) || isPlatform(tenantId)) {
            throw new BusinessException(CommonErrorInfo.INVALID_TENANT_SCOPE);
        }
    }
}
```

```java
@Component
@RequiredArgsConstructor
public class PlatformConfigStore {
    public <T> T read(Supplier<T> action) {
        return TenantContext.runAs(TenantScopes.PLATFORM, action);
    }
    public <T> T write(Supplier<T> action) {
        return TenantContext.runAs(TenantScopes.PLATFORM, action);
    }
}
```

- 平台写接口必须加 `@PlatformAdminOnly`（或现有 `PlatformAdminGuard` 拦截）；
- `BaseFieldHandler` 在 `TenantContext` 为 `'0'` 时填 `'0'`；在其他租户上下文时，如果实体 `tenantId` 被显式设为 `'0'`，直接抛异常。

### 4.2 字典合并

```java
public final class DictMergeResolver {
    public DictTypeView resolveType(String tenantId, String code) { ... }
    public List<DictItemView> resolveItems(String tenantId, String code, boolean onlyEnabled) { ... }
}
```

规则见设计文档 §2.3。实现注意：

- 合并结果是**只读视图**，不落库；
- 树构建只在内存，`path` 不持久化；
- 排序稳定：`sort asc, create_time asc, id asc`；
- 平台项被租户隐藏时，子节点挂到最近可见祖先（与现有 `buildTree` 行为一致）。

### 4.3 参数解析

```java
public Optional<String> getParamValueByKey(String key) {
    String tenantId = TenantContext.requireTenantId();
    return paramDao.findByKey(tenantId, key)
        .or(() -> platformConfigStore.read(() -> paramDao.findByKey(TenantScopes.PLATFORM, key)))
        .map(SystemParamEntity::getParamValue)
        .or(() -> definitions.defaultValue(key));
}
```

- 平台行读取必须经过 `PlatformConfigStore`；
- 加密参数：`enc:` 前缀判定，AAD 带 `tenantId`（见设计 §3.5）；
- 历史表写入在事务内，失败不影响主流程（best-effort）但必须打日志。

### 4.4 任务参数与 fanout

```java
public Map<String, Object> resolveParams(String tenantId, SchedulerJobEntity job, Map<String, Object> trigger) {
    Map<String, Object> merged = new LinkedHashMap<>(toMap(job.getDefaultParamJson()));
    jobParamDao.find(tenantId, job.getJobCode()).ifPresent(p -> merged.putAll(toMap(p.getParamJson())));
    if (trigger != null && Boolean.TRUE.equals(job.getParamOverrideEnabled())) merged.putAll(trigger);
    validate(job.getParamClass(), merged);
    return merged;
}
```

fanout：

- 租户列表分页（默认 200/页），执行分批（默认 50）；
- 并发度用独立线程池，默认 4，可由控制平面参数 `scheduler.fanout.concurrency` 调整，不占用 Web 线程池；
- 每租户 `runAs(tenantId)` + 独立事务；
- 任一租户失败只记该租户 `FAILED`，批次继续；
- 批次结束发 `SchedulerFanoutCompletedEvent`（含成功/失败计数）。

### 4.5 服务端上传与配额

- 整文件及分片上传均由服务端写入临时区；
- 业务保存时绑定上传任务，由后端转入正式区并更新正式文件配额；
- 临时任务由清理作业清除，清理不得删除已绑定的正式文件；
- `/api/storage/quota` 与平台租户配额管理 API 保留。

### 4.6 登录

- `prepare`：解析租户 → 选配置 → 写 state（含 `tenantId/providerConfigId/channel/nonce/PKCE verifier/redirectUri`）；
- `callback`：原子消费 state → `runAs(tenantId)` → 用该配置换 token → 解析身份；
- 身份：`ExternalIdentity(namespaceType, namespaceId, subject, unionid?)`；
- 绑定：唯一键 `(tenant_id, provider_config_id, namespace_type, namespace_id, external_subject)`；
- `takeover` 必须二次认证（密码/验证码），否则拒绝。

### 4.7 开户模板

```java
public interface TenantProvisionStep {
    String code();
    void execute(TenantProvisionContext ctx) throws Exception;
    boolean idempotent();
}
```

- 步骤注册为 Spring Bean，按 `@Order` 排序；
- `TenantProvisioningService.provision(tenantId)` 读取 step 表，跳过 `SUCCESS`；
- 每步执行前后更新 `status/attempt/error`；
- `verify` 失败则整体 `FAILED`，不允许 `activate`；
- 模板升级只做加法，删除/覆盖一律跳过并记录 `detail_json`；
- 模板来源：`tenant-template/default.json`（代码骨架）+ `auth_tenant_template`（可运营部分），**不读任何租户**；
- `__system__` 不参与开通，且在同一版本内删除。

### 4.8 缓存清理

```java
public void evictModule(String module) {
    // Redis: SCAN MATCH module:* COUNT 500 + UNLINK
    // Local: cacheManager.getCacheNames().stream().filter(n -> n.startsWith(module)).forEach(clear)
    // 广播: eventPublisher.publish(new PlatformConfigChangedEvent(module))
}
```

- 禁止 `KEYS`；单次 `UNLINK` 不超过 500 个 key；
- 清理失败只告警，不回滚业务事务（下次 TTL 兜底）。

### 4.9 审计与事件

| 动作 | 审计字段 |
|---|---|
| 平台字典/参数/任务/登录配置变更 | `tenantId='0'`、`operatorId`、`before/after`（脱敏） |
| 租户覆盖变更 | `tenantId`、`operatorId`、`before/after` |
| 模板发布/升级 | `tenantId`（升级时）、`templateCode/version`、`result` |
| 配额调整 | `tenantId`、`oldLimit/newLimit` |
| 通知模板覆盖 | `tenantId`、`templateCode`、`channel`、`before/after`（只记变更字段） |

### 4.10 通知模板合并

```java
public interface NotifyTemplateMergeResolver {
    MergedCategory resolveCategory(String tenantId, String code);
    MergedTemplate resolveTemplate(String tenantId, String templateCode);
    List<MergedVariant> resolveVariants(String tenantId, String templateCode);
}
```

规则见设计文档 §1.7.12，实现注意：

- 合并按 `platform_*_id` 关联，不按名称/编码模糊匹配；
- 平台字段 `field_code`、`is_required` 只读，租户只能改名称/默认值/示例；
- 渠道变体按 `channel_type` 合并，租户未覆盖的渠道回退平台变体；
- 渲染前必须校验"模板必需字段是否齐全"，缺字段直接失败并告警，不允许发出半截通知；
- 发送记录保存 `template_code` + `variant_channel` + `template_source`（PLATFORM/TENANT/OVERRIDDEN），便于排查"这条通知用的是谁的模板"。

---

## 5. API 契约

### 5.1 平台接口（`control/` 调用）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET/POST/PUT/DELETE | `/api/platform/dict/types`、`/api/platform/dict/items` | 平台字典维护 |
| GET | `/api/platform/dict/items/{id}/references` | 被多少租户覆盖（删除前校验） |
| GET/POST/PUT/DELETE | `/api/platform/param` | 平台参数维护 |
| GET | `/api/platform/param/{key}/references` | 覆盖租户数 |
| GET/POST/PUT | `/api/platform/scheduler/jobs/{code}` | 平台任务维护（Cron/默认参数/启停） |
| GET/PUT | `/api/platform/scheduler/fanout-config` | fanout 并发度/批次大小 |
| GET/PUT | `/api/platform/storage/backend` | 平台默认存储后端 |
| GET/PUT | `/api/platform/storage/quota/{tenantId}` | 租户配额 |
| GET | `/api/platform/storage/quota` | 配额与用量列表 |
| GET/POST/PUT | `/api/platform/oauth2/providers` | provider 目录与平台默认配置 |
| GET/POST/PUT/DELETE | `/api/platform/notify/categories` | 平台通知类别 |
| GET/POST/PUT/DELETE | `/api/platform/notify/templates` | 平台通知模板（含字段） |
| GET/PUT | `/api/platform/notify/templates/{code}/variants` | 平台渠道变体 |
| GET | `/api/platform/notify/templates/{code}/references` | 覆盖租户数 |
| GET/POST/PUT | `/api/platform/tenant-templates` | 模板管理 |
| POST | `/api/platform/tenant-templates/{code}/apply?dryRun=true` | 模板升级预演/执行 |
| GET | `/api/platform/tenants/{id}/provision-steps` | 开通步骤 |
| POST | `/api/platform/tenants/{id}/provision-steps/{step}/retry` | 重试 |
| GET | `/api/platform/tenants/{id}/config-overrides` | 该租户的配置覆盖清单 |
| GET | `/api/platform/config-audit` | 平台配置变更审计 |

### 5.2 租户接口（`web/` 调用）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/dict/items/dict/{code}` | 合并视图（新增 source 字段） |
| POST | `/api/dict/items/{id}/reset` | 撤销覆盖 |
| GET/PUT | `/api/scheduler/jobs/{code}/param` | 租户任务参数 |
| GET | `/api/storage/quota` | 配额与用量 |
| GET/PUT | `/api/auth/tenant/oauth2-providers` | 租户登录配置 |
| GET | `/api/tenant/profile` | 品牌与模板信息（只读） |

### 5.3 错误码规划（新增，需登记到各 `*ErrorInfo`）

| 模块 | 码段 | 示例 |
|---|---|---|
| dict | 200xx | `DICT_ITEM_VALUE_IMMUTABLE`、`DICT_PLATFORM_ITEM_REFERENCED` |
| param | 210xx | `PARAM_PLATFORM_ROW_READONLY`、`PARAM_HISTORY_NOT_FOUND` |
| scheduler | 270xx | `JOB_PARAM_INVALID`、`JOB_PARAM_NOT_OVERRIDABLE` |
| storage | 240xx | `STORAGE_QUOTA_EXCEEDED`、`STORAGE_CONTENT_CLEANUP_PENDING` |
| auth | 19xxx | `OAUTH2_PROVIDER_CONFIG_MISSING`、`OAUTH2_NAMESPACE_CONFLICT` |
| tenant | 19xxx | `TENANT_PROVISION_INCOMPLETE`、`TENANT_TEMPLATE_VERSION_CONFLICT` |

### 5.4 DTO 约定

- 平台接口 DTO 不出现 `tenantId` 字段（服务端固定 `'0'`）；
- 租户接口 DTO 的 `source` 字段枚举：`PLATFORM` / `TENANT` / `OVERRIDDEN`；
- 所有 `*Resp` 增加 `editable`、`deletable`、`resetable` 布尔，前端据此渲染。

---

## 6. 前端与移动端

### 6.1 `web/`（数据平面）

| 页面/模块 | 改动 |
|---|---|
| `pages/system/config/dict` | 来源列、隐藏/恢复、平台项只读、恢复默认 |
| `pages/system/config/param` | 继承标识、只读平台项、覆盖提示 |
| `pages/system/monitor/scheduled-task` | 任务列表只读、参数抽屉、执行记录 |
| `pages/system/storage` | 直传开关、配额条、后端能力提示 |
| `pages/system/config/general/tenant-settings/oauth-providers` | 平台默认只读 + 租户覆盖 |
| `stores/dict-cache-store.ts` | 平台变更事件后清空 |
| `services/*` | 新增 `reset`、`quota`、`jobParam` 接口 |

### 6.2 `control/`（控制平面）

现状只有 `control/src/pages/{dashboard,tenants,persons,login}`，**平台配置页面全部是新增**。建议目录：

```text
control/src/pages/platform/
├── dict/            平台字典
├── param/           系统参数
├── scheduler/       定时任务
├── storage/         附件存储
├── oauth2/          登录方式
├── notify/          通知模板
├── tenant-templates/ 开户模板
└── audit/           配置审计
control/src/api/platform/
├── dict.ts param.ts scheduler.ts storage.ts oauth2.ts notify.ts templates.ts audit.ts
```

| 页面 | 路由 | 主要组件 | 调用的 API | 关键测试 |
|---|---|---|---|---|
| 平台字典 | `/platform/dict` | 类型表格 + 项表格（左右分栏）、覆盖数徽标、停用/删除确认框 | `GET/POST/PUT /api/platform/dict/**` | 被覆盖项删除按钮禁用；停用后租户侧仍可见覆盖值 |
| 系统参数 | `/platform/param` | 模块分组 Tab、参数表格、敏感值"已配置"、覆盖数 | `GET/POST/PUT /api/platform/param` | 加密参数不显示明文；`scope=TENANT` 不出现 |
| 定时任务 | `/platform/scheduler` | 任务表格、Cron 编辑器、JSON Schema 表单、执行总览、并发度设置 | `GET/PUT /api/platform/scheduler/jobs/**`、`GET /api/platform/scheduler/fanout-config` | 非法 Cron/JSON 被拦；停用提示影响所有租户 |
| 附件存储 | `/platform/storage` | 后端配置表单、能力矩阵表、租户配额表格、用量排行 | `GET/PUT /api/platform/storage/backend`、`GET/PUT /api/platform/storage/quota/**` | endpoint 不在 allowlist 时保存失败；AK/SK 不回显 |
| 登录方式 | `/platform/oauth2` | provider 目录表、平台默认配置抽屉、回调地址、endpoint 白名单 | `GET/POST/PUT /api/platform/oauth2/**` | secret 只写不读；改 client_id 二次确认 |
| 通知模板 | `/platform/notify` | 类别/模板树、字段表、渠道变体 Tab、模板预览、覆盖数 | `GET/POST/PUT /api/platform/notify/**` | 必需字段缺失不能发布；被覆盖模板不能删 |
| 开户模板 | `/platform/tenant-templates` | 版本列表、JSON 编辑器、diff 视图、发布/归档、批量升级 dry-run 弹窗 | `GET/POST/PUT /api/platform/tenant-templates/**` | dry-run 结果正确；升级只做加法 |
| 配置审计 | `/platform/audit` | 时间/模块/操作人筛选、before/after 对比 | `GET /api/platform/config-audit` | secret 字段被脱敏 |

**租户详情抽屉新增两个 Tab**（`control/src/pages/tenants/tenant-detail-drawer.tsx`）：

- **开通步骤**：步骤列表 + 状态 + 失败原因 + 重试按钮，调 `GET /api/platform/tenants/{id}/provision-steps`、`POST .../retry`；
- **配置覆盖**：字典/参数/通知/provider 四类覆盖清单（只读），用于排障。

**统一实现要求**：

- 新增 `control/src/components/platform/`：`SourceTag`、`DangerConfirm`、`SecretField`、`ReferenceCount`、`DryRunDialog`、`AuditLink`；
- 所有列表页用现有 `control/src/lib/http.ts` 的 `request`，不引入第二套请求封装；
- 路由在 `control/src/app.tsx` 的 `ProtectedLayout` 下新增，菜单在 `control-layout.tsx` 新增「平台配置」分组；
- 页面级权限只做"隐藏入口"，真正的边界仍是后端 `PlatformAdminGuard`；
- 每个页面必须有：空态、加载态、错误态（错误码 + requestId）、只读态（无权限时不渲染操作按钮）。

### 6.3 `mobile/`（本期）

| 模块 | 改动 |
|---|---|
| `screens/LoginScreen.tsx` | 租户码必填/可选逻辑、错误提示 |
| `auth/login-service.ts` | 租户码校验、不带 `tenantCode` 时不回退默认租户 |
| `screens/TenantSwitchScreen.tsx` | 切换后清缓存 |
| `storage/AuthenticatedImage.tsx` | 保持中转下载（直传后续接） |
| `dict/dict-service.ts`、`param/param-service.ts` | 只读缓存，随平台变更清理 |

---

## 7. 测试

### 7.1 单元测试用例

| ID | 用例 |
|---|---|
| DICT-01 | 平台项 + 租户覆盖 label → 合并返回租户 label |
| DICT-02 | 租户隐藏平台项 → 合并结果不包含 |
| DICT-03 | 租户新增项 → 合并结果包含且排序正确 |
| DICT-04 | 修改平台项 value → 抛 `DICT_ITEM_VALUE_IMMUTABLE` |
| DICT-05 | 删除被覆盖的平台项 → 抛 `DICT_PLATFORM_ITEM_REFERENCED` |
| PARAM-01 | 租户行存在 → 返回租户值 |
| PARAM-02 | 租户行缺失 → 返回平台值 |
| PARAM-03 | 都缺失 → 返回代码默认值 |
| PARAM-04 | 平台行写接口在租户上下文调用 → 拒绝 |
| JOB-01 | 平台默认 + 租户覆盖 + 手动参数 → 合并正确 |
| JOB-02 | 参数不符合 `paramClass` → 拒绝 |
| JOB-03 | fanout 3 租户，1 个失败 → 其余 2 个成功 |
| STORAGE-01 | 配额不足 → 创建任务失败 |
| STORAGE-02 | 预留后取消 → 预留释放 |
| STORAGE-03 | 直传后端不支持 → 降级中转 |
| STORAGE-04 | `auth_tenant.storage_limit_bytes=100MB`，上传 101MB → 拒绝 |
| STORAGE-05 | 预留后任务过期 → 定时清理释放 `reserved_bytes` |
| AUTH-01 | 租户行存在 → 用租户配置 |
| AUTH-02 | 租户行缺失 → 用平台行 |
| AUTH-03 | 租户行 `enabled=false` → 不回退平台 |
| AUTH-04 | 同一第三方身份跨租户 → 各自绑定，不合并 |
| PROV-01 | 步骤 3 失败 → 重试从 3 开始 |
| PROV-02 | 重复执行成功步骤 → 不产生重复行 |
| PROV-03 | `provision_status != ACTIVE` → 登录被拒 |
| PROV-04 | 删除 `__system__` 后新开租户 → 模板仍完整、可登录 |
| PROV-05 | 模板升级新增菜单 → ADMIN 自动获得授权，其他角色不自动 |
| NOTIFY-01 | 平台模板 + 租户覆盖渠道文案 → 合并后发送租户文案 |
| NOTIFY-02 | 租户停用某渠道变体 → 该渠道回退平台或跳过（按规则） |
| NOTIFY-03 | 平台模板被租户覆盖 → 平台删除被拒，只能停用 |
| NOTIFY-04 | 模板必需字段缺失 → 渲染失败并告警，不发送 |

### 7.2 集成测试

- H2/Testcontainers：平台行隔离、租户插件、缓存清理；
- Redis：`SCAN`+`UNLINK` 前缀清理；
- 对象存储：MinIO 容器验证直传（可选，CI 默认跳过）；
- 多租户：两个租户 + 平台行，交叉读写。

### 7.3 端到端

1. 单租户启动 → 建数据 → 打开多租户 → 默认租户仍可登录、数据仍在；
2. 平台改字典 → 未覆盖租户立即生效 → 覆盖租户不受影响；
3. 平台改参数 → 同上；
4. 新建租户 → 12 步全成功 → 管理员可登录；
5. 任务触发 → 所有 ACTIVE 租户各一条 run；
6. 大文件直传 → 配额扣减 → 超限拒绝；
7. 微信 Web 登录 → 绑定 → 小程序登录 → 同一 `person`（同开放平台账号时）；
8. 控制台建平台字典项 → 租户覆盖 → 控制台看到覆盖数并禁止删除 → 停用 → 租户仍保留覆盖值；
9. 控制台改平台参数 → 未覆盖租户生效、覆盖租户不变；
10. 控制台发布通知模板新版本 → 租户侧预览使用合并结果；
11. 控制台批量升级开户模板 dry-run → 影响租户数与新增条目正确。

### 7.4 安全测试

- 伪造 `tenantId` 调用平台接口 → 403；
- 租户 A 的 `fileId` 在租户 B 下载 → 404；
- 预签名 URL 越权改 key → 签名失败；
- state 重放 → `replayed_state`；
- 平台项被租户覆盖后平台删除 → 拒绝。

### 7.5 控制台页面测试

| ID | 用例 |
|---|---|
| CONTROL-01 | 非 `platformAdmin` 登录控制台 → 看不到「平台配置」菜单，直接访问路由被拒 |
| CONTROL-02 | 平台字典项被 1 个租户覆盖 → 删除按钮禁用并显示引用数 |
| CONTROL-03 | 敏感参数/secret/AK-SK 在列表与详情中只显示"已配置" |
| CONTROL-04 | 模板批量升级 dry-run → 显示影响租户数与新增条目，确认前不写库 |
| CONTROL-05 | 配置审计页 → before/after 中 secret 字段被脱敏，可按模块筛选 |
| CONTROL-06 | 租户详情「开通步骤」→ 失败步骤可重试，成功后状态变 SUCCESS |

### 7.6 性能基线

| 场景 | 目标 |
|---|---|
| 字典合并 1000 项 | P99 < 50ms（缓存命中 < 5ms） |
| 参数读取 | P99 < 10ms（缓存命中 < 2ms） |
| 1000 租户 fanout | 单任务 < 5min，失败隔离 |
| 配额预留 100 QPS | 无超卖 |

---

## 8. 发布与回滚

### 8.1 开关

| 配置 | 作用 | 默认 |
|---|---|---|
| `nebula.dict.override.enabled` | 字典覆盖 | true |
| `nebula.param.platform-row.enabled` | 参数平台行 | true |
| `nebula.scheduler.fanout.enabled` | 任务 fanout | true |
| `nebula.scheduler.fanout.concurrency` | 任务 fanout 并发度 | 4（控制平面可改） |
| `nebula.storage.direct-upload.enabled` | 直传 | true（对象存储后端） |
| `nebula.storage.quota.enabled` | 配额校验 | true |

> **没有"回退旧逻辑"的总开关**：`__system__` 与旧 Provisioner 在同一版本删除，不保留双路径。灰度只按**部署顺序**（预发 → 生产租户批次）控制，不靠运行时开关切换两套代码。

### 8.2 灰度顺序

1. 开发库：全量脚本 + 全量测试；
2. 预发：打开平台行开关，读路径先灰度（写仍走旧逻辑）；
3. 预发：打开写路径，观察一周；
4. 生产：按租户灰度（先内部租户，再外部）；
5. 全量后关闭旧逻辑开关。

### 8.3 回滚

- DDL 均为可空列/新表，回滚只需关闭开关 + 保留新列；
- 唯一键重建前备份，回滚时恢复旧索引；
- AAD 迁移保留旧密文 7 天，回滚可切回旧 AAD 读；
- 模板升级失败不回滚已成功租户，只停止后续批次。

---

## 9. 文档更新清单

| 文档 | 更新内容 |
|---|---|
| `docs/spec/12-multitenancy.md` | 平台作用域 `'0'`、**删除 `__system__` 章节**、默认租户可改 code、模板表、JobKey 改 `0:jobCode`、表分类 |
| `docs/spec/04-database.md` | 新表命名（`auth_tenant_template` 等）、平台行约定 |
| `docs/spec/09-security.md` | 直传、配额、平台行权限、AAD 作用域 |
| `docs/projects/nebula/dict/**` | 覆盖模型、API、配置 |
| `docs/projects/nebula/param/**` | 平台行、历史、AAD 迁移 |
| `docs/projects/nebula/storage/**` | 直传、配额、能力矩阵 |
| `docs/projects/nebula/auth/**` | 平台默认登录、身份命名空间、小程序多租户 |
| `docs/projects/nebula/notify/**` | 通知类别/模板/字段/变体改为平台行 + 租户覆盖 |
| `docs/projects/nebula/scheduler/**` | 新建（overview/business-capabilities/design/usage/configuration/ddl） |
| `docs/projects/nebula/tenant/**` | 开户模板、步骤表、默认租户 |
| `docs/projects/nebula/release/changelog.md` | `[Unreleased]` 记录 |
| `docs/publish/cludix-doc/sidebars/projects/nebula.ts` | 新增 scheduler 页面登记 |

---

## 10. 验收标准（每阶段 DoD）

- [ ] 代码：实现 + 单测覆盖核心分支（行覆盖率 ≥ 70%）；
- [ ] 数据库：MySQL/PG 双脚本 + 迁移 + 回滚；
- [ ] 接口：OpenAPI 注解完整，错误码登记；
- [ ] 前端：页面可用，空态/错误态/权限态齐全；
- [ ] 文档：模块文档 + 规范 + changelog 同步；
- [ ] 测试：单测 + 集成 + 至少一条 E2E；
- [ ] 观测：关键路径有日志（不含敏感值）与指标；
- [ ] 安全：平台接口越权测试通过，租户隔离测试通过。

---

## 11. 任务看板（可直接拆 issue）

| ID | 任务 | 阶段 | 依赖 |
|---|---|---|---|
| T-001 | `TenantScopes` + `PlatformConfigStore` | P0 | — |
| T-002 | `BaseFieldHandler` 平台作用域填充 | P0 | T-001 |
| T-003 | 缓存前缀清理 + 广播 | P0 | T-001 |
| T-004 | 平台配置审计 | P0 | T-001 |
| T-005 | 字典表 DDL + 实体 | P1 | T-001 |
| T-006 | 字典合并器 + 单测 | P1 | T-005 |
| T-007 | 字典平台/租户 API | P1 | T-006 |
| T-008 | 参数平台行 + 历史表 | P1 | T-001 |
| T-009 | 参数 AAD 迁移作业 | P1 | T-008 |
| T-010 | 字典/参数前端 | P1 | T-007/T-008 |
| T-011 | `scheduler_job_param` + 解析 | P2 | T-001 |
| T-012 | fanout + 每租户 run | P2 | T-011 |
| T-013 | 任务前端 + 控制台 | P2 | T-012 |
| T-014 | 存储 SPI 直传 | P3 | T-001 |
| T-015 | 配额服务 + 清理 | P3 | T-014 |
| T-016 | 存储前端 + 控制台 | P3 | T-015 |
| T-017 | 平台 provider 配置 | P4 | T-001 |
| T-018 | 统一 prepare/callback + 身份 | P4 | T-017 |
| T-019 | 登录前端 + 控制台 | P4 | T-018 |
| T-020 | 开户模板表 + 步骤编排 | P5 | T-001 |
| T-021 | 模板升级 + dry-run | P5 | T-020 |
| T-022 | 控制台模板页 | P5 | T-021 |
| T-023 | 清理旧 Provisioner + 文档 | P6 | 全部 |
| T-024 | 删除 `__system__`（导出模板 + 物理删除 + 校验） | P5 | T-020 |
| T-025 | 通知模板切平台行（连带） | P6 | T-024 |
| T-026 | `NotifyTemplateMergeResolver` + 发送链路改造 | P6 | T-025 |
| T-027 | 控制台「平台通知模板」页 | P6 | T-026 |
| T-028 | 控制台导航与「平台配置」分组 | P0 | T-001 |
| T-029 | 控制台平台字典页 | P1 | T-007/T-028 |
| T-030 | 控制台平台参数页 | P1 | T-008/T-028 |
| T-031 | 控制台平台任务页 | P2 | T-012/T-028 |
| T-032 | 控制台平台存储/配额页 | P3 | T-015/T-028 |
| T-033 | 控制台平台登录方式页 | P4 | T-017/T-028 |
| T-034 | 控制台开户模板页 | P5 | T-021/T-028 |
| T-035 | 控制台配置审计页 | P6 | T-004/T-028 |
| T-036 | 租户详情「开通步骤 / 配置覆盖」Tab | P5 | T-020/T-028 |
