-- ============================================================================
-- SaaS 公共能力重构：平台作用域（tenant_id='0'）与租户覆盖模型
-- 目标版本：0.4.0
-- 说明：一次性硬切，不保留旧模型兼容列/索引/分支。
-- ============================================================================

-- ---------- 字典 ----------
ALTER TABLE sys_dict_type
    ADD COLUMN platform_type_id CHAR(32) DEFAULT NULL COMMENT '平台字典类型ID；租户覆盖行填写',
    ADD COLUMN is_builtin TINYINT(1) NOT NULL DEFAULT 0 COMMENT '平台内建，租户不可删除',
    ADD UNIQUE KEY uk_dict_type_platform (tenant_id, platform_type_id);

ALTER TABLE sys_dict_item
    ADD COLUMN platform_item_id CHAR(32) DEFAULT NULL COMMENT '平台字典项ID；租户覆盖行填写',
    ADD COLUMN is_hidden TINYINT(1) NOT NULL DEFAULT 0 COMMENT '租户是否隐藏平台项（仅租户行有效）',
    ADD UNIQUE KEY uk_dict_item_value (tenant_id, dict_code, item_value);

-- ---------- 参数历史 ----------
CREATE TABLE IF NOT EXISTS sys_param_history (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID；0 表示平台行',
    param_key VARCHAR(150) NOT NULL COMMENT '参数键',
    old_value TEXT COMMENT '旧值（脱敏/密文，禁止明文）',
    new_value TEXT COMMENT '新值（脱敏/密文，禁止明文）',
    old_encrypted TINYINT(1) NOT NULL DEFAULT 0 COMMENT '旧值是否加密',
    new_encrypted TINYINT(1) NOT NULL DEFAULT 0 COMMENT '新值是否加密',
    change_source VARCHAR(20) NOT NULL COMMENT '变更来源：CONTROL/TENANT/SYSTEM',
    operator_id CHAR(32) DEFAULT NULL COMMENT '操作人ID',
    operator_name VARCHAR(128) DEFAULT NULL COMMENT '操作人名称',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '变更时间',
    PRIMARY KEY (id),
    KEY idx_param_history_key (tenant_id, param_key, create_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='参数变更历史';

-- ---------- 任务参数覆盖 ----------
CREATE TABLE IF NOT EXISTS scheduler_job_param (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> '') COMMENT '租户ID；0 表示平台默认',
    job_code VARCHAR(128) NOT NULL COMMENT '任务编码',
    param_json LONGTEXT NOT NULL COMMENT '该租户的任务参数 JSON',
    param_version INT NOT NULL DEFAULT 1 COMMENT '参数版本，每次保存 +1',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_job_param (tenant_id, job_code),
    KEY idx_job_param_job (job_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='租户级任务参数覆盖';

-- ---------- 存储配额 ----------
ALTER TABLE auth_tenant
    ADD COLUMN storage_limit_bytes BIGINT NOT NULL DEFAULT 0 COMMENT '存储配额上限，0=不限制';

CREATE TABLE IF NOT EXISTS storage_quota_usage (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> '') COMMENT '租户ID',
    used_bytes BIGINT NOT NULL DEFAULT 0 COMMENT '正式文件占用',
    reserved_bytes BIGINT NOT NULL DEFAULT 0 COMMENT '预留字节（临时上传不预留，固定为 0）',
    is_limited TINYINT(1) NOT NULL DEFAULT 1 COMMENT '是否启用配额上限校验',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_storage_quota_usage_tenant (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='租户存储用量';

ALTER TABLE storage_upload_task
    ADD COLUMN upload_mode VARCHAR(16) NOT NULL DEFAULT 'SERVER_PROXY' COMMENT '上传模式：SERVER_PROXY/DIRECT',
    ADD COLUMN object_key VARCHAR(500) DEFAULT NULL COMMENT '直传对象键（quarantine 前缀）',
    ADD COLUMN expire_time DATETIME DEFAULT NULL COMMENT '凭证/任务过期时间';

-- ---------- 登录身份 ----------
ALTER TABLE auth_oauth2_account
    ADD COLUMN namespace_type VARCHAR(32) NULL COMMENT 'WECHAT_APP/WECHAT_OPEN_PLATFORM/OIDC_ISSUER/GITHUB',
    ADD COLUMN namespace_id VARCHAR(255) NULL COMMENT 'appId/开放平台账号/issuer',
    ADD COLUMN external_subject VARCHAR(255) NULL COMMENT 'openid/unionid/sub/GitHub user id';

CREATE TABLE IF NOT EXISTS auth_external_identity (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    namespace_type VARCHAR(32) NOT NULL COMMENT '命名空间类型',
    namespace_id VARCHAR(255) NOT NULL COMMENT '命名空间标识',
    external_subject VARCHAR(255) NOT NULL COMMENT '外部主体',
    person_id CHAR(32) DEFAULT NULL COMMENT '关联平台账号',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_external_identity (namespace_type, namespace_id, external_subject)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='全局外部身份';

-- ---------- 开户模板 ----------
CREATE TABLE IF NOT EXISTS auth_tenant_template (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    code VARCHAR(64) NOT NULL COMMENT '模板编码，当前固定 default',
    name VARCHAR(100) NOT NULL COMMENT '模板名称',
    version INT NOT NULL DEFAULT 1 COMMENT '版本号',
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT/PUBLISHED/ARCHIVED',
    content_json LONGTEXT NOT NULL COMMENT '角色、菜单编码、授权、限额、默认值',
    remark VARCHAR(255) DEFAULT NULL COMMENT '备注',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_tenant_template (code, version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='租户开通模板';

CREATE TABLE IF NOT EXISTS auth_tenant_provision_step (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID',
    step_code VARCHAR(64) NOT NULL COMMENT '步骤编码',
    status VARCHAR(20) NOT NULL COMMENT 'PENDING/RUNNING/SUCCESS/FAILED/SKIPPED',
    attempt INT NOT NULL DEFAULT 0 COMMENT '尝试次数',
    error_code VARCHAR(64) DEFAULT NULL COMMENT '错误码',
    error_message VARCHAR(512) DEFAULT NULL COMMENT '错误信息',
    start_time DATETIME DEFAULT NULL COMMENT '开始时间',
    finish_time DATETIME DEFAULT NULL COMMENT '完成时间',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_provision_step (tenant_id, step_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='租户开通步骤';

CREATE TABLE IF NOT EXISTS auth_tenant_template_apply (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID',
    from_version INT DEFAULT NULL COMMENT '原版本',
    to_version INT NOT NULL COMMENT '目标版本',
    result VARCHAR(20) NOT NULL COMMENT 'SUCCESS/FAILED/SKIPPED',
    detail_json LONGTEXT DEFAULT NULL COMMENT '变更明细',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    PRIMARY KEY (id),
    KEY idx_template_apply_tenant (tenant_id, create_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='租户模板升级记录';

ALTER TABLE auth_tenant
    ADD COLUMN template_code VARCHAR(64) DEFAULT NULL COMMENT '创建时使用的模板编码',
    ADD COLUMN template_version INT DEFAULT NULL COMMENT '创建时使用的模板版本',
    ADD COLUMN provision_status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' COMMENT '开通状态：REQUESTED/PROVISIONING/VERIFYING/ACTIVE/FAILED';

-- ---------- 通知平台行 ----------
ALTER TABLE sys_notify_category
    ADD COLUMN platform_category_id VARCHAR(64) DEFAULT NULL COMMENT '平台类别ID；租户覆盖行填写',
    ADD UNIQUE KEY uk_notify_category_platform (tenant_id, platform_category_id);

ALTER TABLE sys_notify_template
    ADD COLUMN platform_template_id VARCHAR(64) DEFAULT NULL COMMENT '平台模板ID；租户覆盖行填写',
    ADD UNIQUE KEY uk_notify_template_platform (tenant_id, platform_template_id);

ALTER TABLE sys_notify_template_field
    ADD COLUMN platform_field_id VARCHAR(64) DEFAULT NULL COMMENT '平台字段ID；租户覆盖行填写';

ALTER TABLE sys_notify_template_variant
    ADD COLUMN platform_variant_id VARCHAR(64) DEFAULT NULL COMMENT '平台渠道变体ID；租户覆盖行填写';
