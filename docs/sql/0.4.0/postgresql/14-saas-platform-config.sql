-- ============================================================================
-- SaaS 公共能力重构：平台作用域（tenant_id='0'）与租户覆盖模型（PostgreSQL）
-- 目标版本：0.4.0；一次性硬切，不保留旧模型兼容列/索引/分支。
-- ============================================================================

ALTER TABLE sys_dict_type
    ADD COLUMN IF NOT EXISTS platform_type_id CHAR(32),
    ADD COLUMN IF NOT EXISTS is_builtin BOOLEAN NOT NULL DEFAULT FALSE;
CREATE UNIQUE INDEX IF NOT EXISTS uk_dict_type_platform ON sys_dict_type (tenant_id, platform_type_id) WHERE platform_type_id IS NOT NULL;

ALTER TABLE sys_dict_item
    ADD COLUMN IF NOT EXISTS platform_item_id CHAR(32),
    ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN NOT NULL DEFAULT FALSE;
CREATE UNIQUE INDEX IF NOT EXISTS uk_dict_item_value ON sys_dict_item (tenant_id, dict_code, item_value);

CREATE TABLE IF NOT EXISTS sys_param_history (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL,
    param_key VARCHAR(150) NOT NULL,
    old_value TEXT,
    new_value TEXT,
    old_encrypted BOOLEAN NOT NULL DEFAULT FALSE,
    new_encrypted BOOLEAN NOT NULL DEFAULT FALSE,
    change_source VARCHAR(20) NOT NULL,
    operator_id CHAR(32),
    operator_name VARCHAR(128),
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_param_history_key ON sys_param_history (tenant_id, param_key, create_time);

CREATE TABLE IF NOT EXISTS scheduler_job_param (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    job_code VARCHAR(128) NOT NULL,
    param_json TEXT NOT NULL,
    param_version INT NOT NULL DEFAULT 1,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_job_param UNIQUE (tenant_id, job_code)
);
CREATE INDEX IF NOT EXISTS idx_job_param_job ON scheduler_job_param (job_code);

ALTER TABLE auth_tenant ADD COLUMN IF NOT EXISTS storage_limit_bytes BIGINT NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS storage_quota_usage (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    used_bytes BIGINT NOT NULL DEFAULT 0,
    reserved_bytes BIGINT NOT NULL DEFAULT 0,
    is_limited BOOLEAN NOT NULL DEFAULT TRUE,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_storage_quota_usage_tenant ON storage_quota_usage (tenant_id);

ALTER TABLE storage_upload_task
    ADD COLUMN IF NOT EXISTS upload_mode VARCHAR(16) NOT NULL DEFAULT 'SERVER_PROXY',
    ADD COLUMN IF NOT EXISTS object_key VARCHAR(500),
    ADD COLUMN IF NOT EXISTS expire_time TIMESTAMP;

ALTER TABLE auth_oauth2_account
    ADD COLUMN IF NOT EXISTS namespace_type VARCHAR(32),
    ADD COLUMN IF NOT EXISTS namespace_id VARCHAR(255),
    ADD COLUMN IF NOT EXISTS external_subject VARCHAR(255);

CREATE TABLE IF NOT EXISTS auth_external_identity (
    id CHAR(32) PRIMARY KEY,
    namespace_type VARCHAR(32) NOT NULL,
    namespace_id VARCHAR(255) NOT NULL,
    external_subject VARCHAR(255) NOT NULL,
    person_id CHAR(32),
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_external_identity UNIQUE (namespace_type, namespace_id, external_subject)
);

CREATE TABLE IF NOT EXISTS auth_tenant_template (
    id CHAR(32) PRIMARY KEY,
    code VARCHAR(64) NOT NULL,
    name VARCHAR(100) NOT NULL,
    version INT NOT NULL DEFAULT 1,
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    content_json TEXT NOT NULL,
    remark VARCHAR(255),
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_tenant_template UNIQUE (code, version)
);

CREATE TABLE IF NOT EXISTS auth_tenant_provision_step (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL,
    step_code VARCHAR(64) NOT NULL,
    status VARCHAR(20) NOT NULL,
    attempt INT NOT NULL DEFAULT 0,
    error_code VARCHAR(64),
    error_message VARCHAR(512),
    start_time TIMESTAMP,
    finish_time TIMESTAMP,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_provision_step UNIQUE (tenant_id, step_code)
);

CREATE TABLE IF NOT EXISTS auth_tenant_template_apply (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL,
    from_version INT,
    to_version INT NOT NULL,
    result VARCHAR(20) NOT NULL,
    detail_json TEXT,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_template_apply_tenant ON auth_tenant_template_apply (tenant_id, create_time);

ALTER TABLE auth_tenant
    ADD COLUMN IF NOT EXISTS template_code VARCHAR(64),
    ADD COLUMN IF NOT EXISTS template_version INT,
    ADD COLUMN IF NOT EXISTS provision_status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE';

ALTER TABLE sys_notify_category ADD COLUMN IF NOT EXISTS platform_category_id VARCHAR(64);
CREATE UNIQUE INDEX IF NOT EXISTS uk_notify_category_platform ON sys_notify_category (tenant_id, platform_category_id) WHERE platform_category_id IS NOT NULL;

ALTER TABLE sys_notify_template ADD COLUMN IF NOT EXISTS platform_template_id VARCHAR(64);
CREATE UNIQUE INDEX IF NOT EXISTS uk_notify_template_platform ON sys_notify_template (tenant_id, platform_template_id) WHERE platform_template_id IS NOT NULL;

ALTER TABLE sys_notify_template_field ADD COLUMN IF NOT EXISTS platform_field_id VARCHAR(64);
ALTER TABLE sys_notify_template_variant ADD COLUMN IF NOT EXISTS platform_variant_id VARCHAR(64);
