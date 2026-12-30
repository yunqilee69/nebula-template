-- ============================================================================
-- Nebula - Database Structure Initialization Script
-- File: 01-init-structure.sql
-- Purpose: Initialize all module table structures (MySQL)
-- Usage: mysql -u root -p nebula < 01-init-structure.sql
-- Notes:
--   1. Target database: MySQL 8.0.19+ (see also 02-init-data.sql).
--   2. Execute this script before 02-init-data.sql.
--   3. SQL sections are grouped by module for easier future maintenance.
--   4. This script assumes the target database already exists.
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ============================================================================
-- Module: auth
-- Source: auth/01-auth-schema-mysql.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- auth-core / user

-- ----------------------------------------------------------------------------
-- auth-core / tenant & platform account
-- Tables: auth_tenant, auth_tenant_domain, auth_person, auth_person_user,
--         auth_oauth2_provider, auth_tenant_oauth2_provider, auth_tenant_invitation
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auth_tenant (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    code VARCHAR(64) NOT NULL COMMENT '租户编码，公开且不可变',
    name VARCHAR(100) NOT NULL COMMENT '租户名称',
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' COMMENT '状态：ACTIVE/SUSPENDED/EXPIRED/DELETED',
    logo VARCHAR(500) COMMENT 'Logo URL',
    contact_email VARCHAR(100) COMMENT '对外联系邮箱',
    short_name VARCHAR(64) COMMENT '租户简称',
    contact_phone VARCHAR(32) COMMENT '对外联系电话',
    website VARCHAR(200) COMMENT '官网地址',
    address VARCHAR(255) COMMENT '联系地址',
    industry VARCHAR(100) COMMENT '所属行业',
    description VARCHAR(1000) COMMENT '租户简介',
    locale VARCHAR(16) COMMENT '默认语言',
    timezone VARCHAR(64) COMMENT '默认时区',
    branding_json TEXT COMMENT '登录页品牌配置 JSON',
    settings_json TEXT COMMENT '租户设置 JSON',
    template_code VARCHAR(64) DEFAULT NULL COMMENT '创建时使用的模板编码',
    template_version INT DEFAULT NULL COMMENT '创建时使用的模板版本',
    provision_attempt INT NOT NULL DEFAULT 0 COMMENT '开通尝试次数',
    provision_input_json LONGTEXT COMMENT '开通输入快照 JSON',
    provision_status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' COMMENT '开通状态：REQUESTED/PROVISIONING/VERIFYING/ACTIVE/FAILED',
    storage_limit_bytes BIGINT NOT NULL DEFAULT 0 COMMENT '存储配额上限，0=不限制',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_tenant_code (code),
    KEY idx_tenant_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='租户表';

CREATE TABLE IF NOT EXISTS auth_tenant_domain (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    domain VARCHAR(255) NOT NULL COMMENT '租户子域名（小写）',
    primary_domain TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否主域名',
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' COMMENT '状态：ACTIVE/DISABLED',
    verified_at DATETIME COMMENT '验证时间',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_tenant_domain (domain),
    KEY idx_tenant_domain_tenant (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='租户域名表';

CREATE TABLE IF NOT EXISTS auth_person (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    username VARCHAR(64) NOT NULL COMMENT '全局唯一用户名（小写）',
    display_name VARCHAR(100) COMMENT '展示名',
    email VARCHAR(254) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL COMMENT '全局邮箱规范化值（trim + lowercase）',
    phone VARCHAR(16) DEFAULT NULL COMMENT '全局手机号规范化值（E.164）',
    email_verified_at DATETIME DEFAULT NULL COMMENT '邮箱验证时间',
    phone_verified_at DATETIME DEFAULT NULL COMMENT '手机号验证时间',
    password VARCHAR(100) COMMENT '密码（BCrypt 单向哈希）',
    credentials_activated TINYINT(1) NOT NULL DEFAULT 0 COMMENT '全局凭证是否已激活，独立于账号状态',
    credentials_version BIGINT NOT NULL DEFAULT 0 COMMENT '全局凭证版本，用于判定会话是否仍有效',
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' COMMENT '状态：ACTIVE/DISABLED/LOCKED',
    platform_admin TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否平台管理员',
    last_login_time DATETIME COMMENT '最后登录时间',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_person_username (username),
    UNIQUE KEY uk_person_email (email),
    UNIQUE KEY uk_person_phone (phone)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='平台账号表';

CREATE TABLE IF NOT EXISTS auth_person_user (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    person_id CHAR(32) NOT NULL COMMENT '平台账号ID',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    user_id CHAR(32) NOT NULL COMMENT '租户用户ID',
    link_status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' COMMENT '关联状态：PENDING/ACTIVE/REVOKED',
    link_source VARCHAR(20) NOT NULL COMMENT '关联来源：INVITE/FIRST_LOGIN/BIND_EXISTING/ADMIN/OAUTH2/CLAIM/TENANT_BOOTSTRAP',
    bootstrap_invitation_id CHAR(32) NULL COMMENT '受控租户首管邀请 ID',
    verified_at DATETIME COMMENT '确认时间',
    revoked_at DATETIME COMMENT '撤销时间',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_person_tenant (person_id, tenant_id),
    UNIQUE KEY uk_person_user_tenant_user (tenant_id, user_id),
    KEY idx_person_user_person (person_id),
    KEY idx_person_user_tenant_status (tenant_id, link_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='平台账号-租户账号关联表';

CREATE TABLE IF NOT EXISTS auth_oauth2_provider (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    code VARCHAR(50) NOT NULL COMMENT '提供商编码',
    name VARCHAR(100) NOT NULL COMMENT '提供商名称',
    protocol VARCHAR(20) NOT NULL COMMENT '协议：OAUTH2/OIDC/WECHAT',
    supports_channels VARCHAR(100) COMMENT '支持的渠道，逗号分隔',
    tenant_configurable TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否允许租户配置',
    allowed_endpoints TEXT COMMENT '允许的端点 JSON',
    icon_url VARCHAR(500) COMMENT '图标地址',
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' COMMENT '状态：ACTIVE/DISABLED',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_oauth2_provider_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='OAuth2提供商全局目录';

CREATE TABLE IF NOT EXISTS auth_tenant_oauth2_provider (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    provider_id CHAR(32) NOT NULL COMMENT '提供商ID',
    channel VARCHAR(20) NOT NULL COMMENT '渠道：WEB/MINI/APP',
    enabled TINYINT(1) NOT NULL DEFAULT 1 COMMENT '是否启用',
    self_registration_allowed TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否允许企业 OAuth2 自助注册',
    client_id VARCHAR(200) COMMENT 'Client ID',
    client_secret_cipher TEXT COMMENT 'Client Secret 密文（只写不读）',
    redirect_uri VARCHAR(500) COMMENT '回调地址',
    frontend_callback_uri VARCHAR(500) COMMENT '前端回调地址',
    frontend_callback_allowlist TEXT COMMENT '前端回调白名单 JSON',
    authorize_url VARCHAR(500) COMMENT '授权端点',
    token_url VARCHAR(500) COMMENT '令牌端点',
    userinfo_url VARCHAR(500) COMMENT '用户信息端点',
    scope VARCHAR(500) COMMENT 'Scope',
    config_json TEXT COMMENT '扩展配置 JSON',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_tenant_oauth2_provider (tenant_id, provider_id, channel),
    KEY idx_tenant_oauth2_tenant (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='租户OAuth2提供商配置';

CREATE TABLE IF NOT EXISTS auth_tenant_invitation (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    email VARCHAR(100) COMMENT '受邀邮箱',
    phone VARCHAR(32) COMMENT '受邀手机号',
    role_id CHAR(32) COMMENT '预分配角色ID',
    org_id CHAR(32) COMMENT '预分配组织ID',
    token_hash VARCHAR(128) NOT NULL COMMENT '邀请令牌哈希',
    code_hash VARCHAR(128) COMMENT '8位邀请码SHA-256',
    bootstrap_invitation TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否受控租户首管引导邀请',
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING' COMMENT '状态：PENDING/ACCEPTED/REVOKED/EXPIRED',
    expires_at DATETIME NOT NULL COMMENT '过期时间',
    max_uses INT NOT NULL DEFAULT 1 COMMENT '成功加入次数上限',
    used_count INT NOT NULL DEFAULT 0 COMMENT '成功加入次数',
    accepted_at DATETIME COMMENT '接受时间',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_tenant_invitation_token (token_hash),
    UNIQUE KEY uk_tenant_invitation_code_hash (code_hash),
    KEY idx_tenant_invitation_tenant (tenant_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='租户邀请表';

CREATE TABLE IF NOT EXISTS auth_tenant_template (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    code VARCHAR(64) NOT NULL COMMENT '模板编码，当前固定 default',
    name VARCHAR(100) NOT NULL COMMENT '模板名称',
    version INT NOT NULL DEFAULT 1 COMMENT '版本号',
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT/PUBLISHED/ARCHIVED',
    content_json LONGTEXT NOT NULL COMMENT '角色、菜单编码、授权、限额、默认值',
    snapshot_json LONGTEXT COMMENT '发布时冻结的资源快照 JSON',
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

CREATE TABLE IF NOT EXISTS auth_external_identity (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    namespace_type VARCHAR(32) COLLATE utf8mb4_0900_bin NOT NULL COMMENT '命名空间类型' CHECK (namespace_type <> ''),
    namespace_id VARCHAR(255) COLLATE utf8mb4_0900_bin NOT NULL COMMENT '命名空间标识' CHECK (namespace_id <> ''),
    external_subject VARCHAR(255) COLLATE utf8mb4_0900_bin NOT NULL COMMENT '外部主体' CHECK (external_subject <> ''),
    person_id CHAR(32) NOT NULL COMMENT '关联全局账号',
    revoked_at DATETIME DEFAULT NULL COMMENT '撤销时间；撤销时保留身份键和关联账号',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_external_identity (namespace_type, namespace_id, external_subject)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='全局外部身份';


-- Tables: auth_user
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auth_user (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    employee_no VARCHAR(50) COMMENT '工号，租户内唯一',
    nickname VARCHAR(50) COMMENT '昵称',
    avatar VARCHAR(500) COMMENT '头像URL',
    email VARCHAR(50) COMMENT '邮箱',
    phone VARCHAR(50) COMMENT '手机号',
    status SMALLINT NOT NULL DEFAULT 1 COMMENT '状态：0禁用 1启用',
    permission_updated_at BIGINT COMMENT '权限更新时间戳(epoch毫秒), 用于判断权限新鲜度',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_user_phone (tenant_id, phone),
    UNIQUE KEY uk_user_email (tenant_id, email),
    UNIQUE KEY uk_user_employee_no (tenant_id, employee_no),
    KEY idx_user_status (tenant_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户表';

-- ----------------------------------------------------------------------------
-- auth-core / role
-- Tables: auth_role
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auth_role (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    code VARCHAR(50) NOT NULL COMMENT '角色编码，唯一',
    name VARCHAR(50) NOT NULL COMMENT '角色名称',
    description VARCHAR(200) COMMENT '描述',
    status SMALLINT NOT NULL DEFAULT 1 COMMENT '状态：0禁用 1启用',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_role_code (tenant_id, code),
    KEY idx_role_status (tenant_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='角色表';

-- ----------------------------------------------------------------------------
-- auth-core / organization
-- Tables: auth_org, auth_user_org
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auth_org (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    name VARCHAR(100) NOT NULL COMMENT '组织名称',
    parent_id CHAR(32) COMMENT '父组织ID，NULL为根节点',
    path VARCHAR(500) COMMENT '层级路径',
    sort INT NOT NULL DEFAULT 0 COMMENT '排序，越大越靠前',
    code VARCHAR(50) NOT NULL COMMENT '组织编码，唯一',
    type VARCHAR(32) NOT NULL COMMENT '类型：COMPANY公司 DEPARTMENT部门 TEAM小组',
    status SMALLINT NOT NULL DEFAULT 1 COMMENT '状态：0禁用 1启用',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_org_code (tenant_id, code),
    KEY idx_org_status (tenant_id, status),
    KEY idx_org_parent_id (tenant_id, parent_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='组织表';

CREATE TABLE IF NOT EXISTS auth_user_org (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    user_id CHAR(32) NOT NULL COMMENT '用户ID',
    org_id CHAR(32) NOT NULL COMMENT '组织ID',
    is_main_org TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否主组织：0否 1是',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_user_org (tenant_id, user_id, org_id),
    KEY idx_user_org_user_id (tenant_id, user_id),
    KEY idx_user_org_org_id (tenant_id, org_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户-组织关联表';

-- ----------------------------------------------------------------------------
-- auth-core / user-role relation
-- Tables: auth_user_role
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auth_user_role (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    user_id CHAR(32) NOT NULL COMMENT '用户ID',
    role_id CHAR(32) NOT NULL COMMENT '角色ID',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_user_role (tenant_id, user_id, role_id),
    KEY idx_user_role_user_id (tenant_id, user_id),
    KEY idx_user_role_role_id (tenant_id, role_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户-角色关联表';

CREATE TABLE IF NOT EXISTS auth_recipient_scheme (
    id CHAR(32) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    scheme_name VARCHAR(100) NOT NULL COMMENT '选人方案名称',
    remark VARCHAR(255) COMMENT '备注',
    is_enabled TINYINT(1) NOT NULL DEFAULT 1 COMMENT '是否启用',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_recipient_scheme_name (tenant_id, scheme_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='选人方案表';

CREATE TABLE IF NOT EXISTS auth_recipient_scheme_rule (
    id CHAR(32) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    scheme_id CHAR(32) NOT NULL COMMENT '选人方案ID',
    rule_type VARCHAR(16) NOT NULL COMMENT '规则类型：USER/ROLE/ORG',
    rule_id CHAR(32) NOT NULL COMMENT '规则对象ID',
    is_include_descendants TINYINT(1) COMMENT '组织规则是否包含所有下级组织',
    sort INT NOT NULL DEFAULT 0 COMMENT '排序号，值越小越靠前',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    KEY idx_recipient_scheme_rule_scheme (tenant_id, scheme_id, sort, id),
    KEY idx_recipient_scheme_rule_source (tenant_id, rule_type, rule_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='选人方案规则表';

-- ----------------------------------------------------------------------------
-- auth-core / resource
-- Tables: auth_menu, auth_button
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auth_menu (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    name VARCHAR(100) NOT NULL COMMENT '菜单名称',
    i18n_key VARCHAR(150) COMMENT '前端词条 key，如 layout.menu.userManagement；为空时前端用 name 渲染',
    parent_id CHAR(32) COMMENT '父菜单ID，NULL为根节点',
    path VARCHAR(200) COMMENT '路由路径',
    sort INT NOT NULL DEFAULT 0 COMMENT '排序号',
    code VARCHAR(100) NOT NULL COMMENT '菜单编码，租户内唯一',
    icon VARCHAR(50) COMMENT '图标',
    component VARCHAR(200) COMMENT '前端组件路径',
    type VARCHAR(100) NOT NULL DEFAULT 'MENU' COMMENT '类型：目录、菜单、内嵌、外链',
    status SMALLINT NOT NULL DEFAULT 1 COMMENT '状态：0禁用 1启用',
    hidden TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否隐藏：0否 1是',
    external_url VARCHAR(500) COMMENT '外链地址',
    visible_in_breadcrumb TINYINT(1) NOT NULL DEFAULT 1 COMMENT '是否显示在面包屑：0否 1是',
    visible_in_tab TINYINT(1) NOT NULL DEFAULT 1 COMMENT '是否显示在标签页：0否 1是',
    active_menu_path VARCHAR(200) COMMENT '激活菜单路径',
    remark VARCHAR(500) COMMENT '备注',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_menu_code (tenant_id, code),
    KEY idx_menu_status (tenant_id, status),
    KEY idx_menu_parent_id (tenant_id, parent_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='菜单表';

CREATE TABLE IF NOT EXISTS auth_button (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    menu_id CHAR(32) NOT NULL COMMENT '所属菜单ID',
    code VARCHAR(100) NOT NULL COMMENT '按钮编码，租户内唯一',
    name VARCHAR(100) NOT NULL COMMENT '按钮名称',
    i18n_key VARCHAR(150) COMMENT '前端词条 key，如 layout.menu.userAdd；为空时前端用 name 渲染',
    type VARCHAR(20) COMMENT '按钮类型：add/edit/delete/export等',
    sort INT NOT NULL DEFAULT 0 COMMENT '排序号',
    status SMALLINT NOT NULL DEFAULT 1 COMMENT '状态：0禁用 1启用',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_button_code (tenant_id, code),
    KEY idx_button_status (tenant_id, status),
    KEY idx_button_menu_id (tenant_id, menu_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='按钮表';

CREATE TABLE IF NOT EXISTS auth_api (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    code VARCHAR(100) NOT NULL COMMENT '接口权限编码，租户内唯一',
    name VARCHAR(100) NOT NULL COMMENT '接口权限名称',
    module VARCHAR(50) COMMENT '所属模块编码，取值来自字典 param_module',
    sort INT NOT NULL DEFAULT 0 COMMENT '排序号',
    remark VARCHAR(500) COMMENT '备注：用途、影响范围',
    status SMALLINT NOT NULL DEFAULT 1 COMMENT '状态：0禁用 1启用',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_api_code (tenant_id, code),
    KEY idx_api_module (tenant_id, module),
    KEY idx_api_status (tenant_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='接口权限表';

-- ----------------------------------------------------------------------------
-- auth-core / permission
-- Tables: auth_permission
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auth_permission (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    subject_type VARCHAR(20) NOT NULL COMMENT '主体类型：USER/ROLE/ORG',
    subject_id CHAR(32) NOT NULL COMMENT '主体ID',
    resource_type VARCHAR(20) NOT NULL COMMENT '资源类型：MENU/BUTTON/API',
    resource_id CHAR(32) NOT NULL COMMENT '资源ID',
    effect VARCHAR(100) NOT NULL DEFAULT 'Allow' COMMENT '效果：Allow（授权）或 Deny（拒绝）',
    scope VARCHAR(100) NOT NULL DEFAULT 'ALL' COMMENT '权限范围，默认ALL',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_permission (tenant_id, subject_type, subject_id, resource_type, resource_id),
    KEY idx_permission_subject (tenant_id, subject_type, subject_id),
    KEY idx_permission_resource (tenant_id, resource_type, resource_id),
    KEY idx_permission_effect (tenant_id, effect)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='权限表';

CREATE TABLE IF NOT EXISTS auth_data_scope (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    subject_type VARCHAR(20) NOT NULL COMMENT '主体类型：USER/ROLE/ORG',
    subject_id CHAR(32) NOT NULL COMMENT '主体ID',
    resource_type VARCHAR(50) NOT NULL COMMENT '业务资源类型：ORDER/CUSTOMER/CONTRACT等',
    data_scope VARCHAR(50) NOT NULL DEFAULT 'SELF' COMMENT '数据范围：SELF/DEPT/DEPT_AND_CHILDREN/ALL/CUSTOM_DEPT，默认SELF',
    scope_value TEXT COMMENT '数据范围扩展值，CUSTOM_DEPT 时存储英文逗号分隔的组织ID列表',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_data_scope_subject_resource (tenant_id, subject_type, subject_id, resource_type),
    KEY idx_data_scope_subject (tenant_id, subject_type, subject_id),
    KEY idx_data_scope_resource (tenant_id, resource_type),
    KEY idx_data_scope_value (tenant_id, data_scope)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='数据范围表';

-- ----------------------------------------------------------------------------
-- auth-core / oauth2
-- Tables: auth_oauth2_account
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auth_oauth2_account (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    provider_config_id CHAR(32) NOT NULL COMMENT '租户 OAuth2 配置 ID' CHECK (provider_config_id <> ''),
    namespace_type VARCHAR(32) COLLATE utf8mb4_0900_bin NOT NULL COMMENT '外部身份命名空间类型' CHECK (namespace_type <> ''),
    namespace_id VARCHAR(255) COLLATE utf8mb4_0900_bin NOT NULL COMMENT 'appId/issuer/可信来源' CHECK (namespace_id <> ''),
    external_subject VARCHAR(255) COLLATE utf8mb4_0900_bin NOT NULL COMMENT 'openid/sub/GitHub user id，按原值精确比较' CHECK (external_subject <> ''),
    user_id CHAR(32) NOT NULL COMMENT '用户ID',
    provider_id VARCHAR(50) NOT NULL COMMENT '提供商ID',
    provider_user_id VARCHAR(100) COMMENT '旧版提供商用户ID，新绑定仅写 external_subject',
    provider_attributes TEXT COMMENT '提供商返回的用户属性(JSON)',
    linked_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '绑定时间',
    revoked_at DATETIME DEFAULT NULL COMMENT '撤销时间；撤销时保留身份键和关联用户',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_oauth2_external (tenant_id, provider_config_id, namespace_type, namespace_id, external_subject),
    KEY idx_oauth2_account_user_id (tenant_id, user_id),
    KEY idx_oauth2_account_provider_config (provider_config_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='OAuth2账户表';

-- ============================================================================
-- Module: dict
-- Source: dict/01-dict-schema-mysql.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS sys_dict_type (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    code VARCHAR(100) NOT NULL COMMENT '字典编码，唯一',
    name VARCHAR(100) NOT NULL COMMENT '字典名称',
    remark VARCHAR(255) COMMENT '备注',
    platform_type_id CHAR(32) DEFAULT NULL COMMENT '平台字典类型ID；租户覆盖行填写',
    is_builtin TINYINT(1) NOT NULL DEFAULT 0 COMMENT '平台内建，租户不可删除',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_dict_type_code (tenant_id, code),
    UNIQUE KEY uk_dict_type_platform (tenant_id, platform_type_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='字典类型表';

CREATE TABLE IF NOT EXISTS sys_dict_item (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    dict_code VARCHAR(100) NOT NULL COMMENT '所属字典编码',
    name VARCHAR(100) NOT NULL COMMENT '字典项名称',
    parent_id CHAR(32) COMMENT '父级字典项ID',
    path VARCHAR(500) COMMENT '树路径',
    item_value VARCHAR(255) NOT NULL COMMENT '字典项值',
    sort INT NOT NULL DEFAULT 0 COMMENT '排序号',
    is_enabled TINYINT(1) NOT NULL DEFAULT 1 COMMENT '是否启用',
    tag_color VARCHAR(50) COMMENT '标签颜色',
    remark VARCHAR(255) COMMENT '备注',
    platform_item_id CHAR(32) DEFAULT NULL COMMENT '平台字典项ID；租户覆盖行填写',
    is_hidden TINYINT(1) NOT NULL DEFAULT 0 COMMENT '租户是否隐藏平台项（仅租户行有效）',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_dict_item_value (tenant_id, dict_code, item_value),
    KEY idx_dict_item_dict_code (tenant_id, dict_code),
    KEY idx_dict_item_is_enabled (tenant_id, is_enabled),
    KEY idx_dict_item_sort (tenant_id, dict_code, sort),
    KEY idx_dict_item_parent_id (tenant_id, parent_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='字典项表';

-- ============================================================================
-- Module: frontend
-- Source: frontend/01-frontend-schema-mysql.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS frontend_user_preference (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    user_id CHAR(32) NOT NULL COMMENT '用户ID',
    locale_tag VARCHAR(32) COMMENT '语言标签',
    theme_code VARCHAR(64) COMMENT '预设主题编码',
    navigation_layout_code VARCHAR(64) COMMENT '预设导航布局编码',
    sidebar_layout_code VARCHAR(64) COMMENT '预设侧边菜单布局编码',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_frontend_preference_user (tenant_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='前端用户偏好表';

CREATE TABLE IF NOT EXISTS frontend_app_release (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    platform VARCHAR(16) NOT NULL COMMENT '平台：IOS/ANDROID/OHOS/H5',
    channel VARCHAR(32) NOT NULL COMMENT '分发渠道，如 APP_STORE/HUAWEI/APP_GALLERY/INTERNAL/WEB；客户端未传时取平台默认渠道',
    version_code INT NOT NULL COMMENT '整数构建号，比较用；不要用字符串版本号比较',
    version_name VARCHAR(64) NOT NULL COMMENT '展示用版本号，如 1.4.1',
    min_supported_version_code INT DEFAULT NULL COMMENT '最低可接受构建号，低于此值的客户端必须强制升级',
    download_url VARCHAR(1000) DEFAULT NULL COMMENT '下载地址；声明了最低支持版本时必须提供',
    release_notes VARCHAR(2000) DEFAULT NULL COMMENT '更新说明',
    release_status VARCHAR(16) NOT NULL DEFAULT 'DRAFT' COMMENT '发布状态：DRAFT/PUBLISHED/WITHDRAWN，仅 PUBLISHED 参与"最新版本"计算',
    published_at DATETIME DEFAULT NULL COMMENT '发布时间',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_app_release (platform, channel, version_code),
    KEY idx_app_release_latest (platform, channel, release_status, version_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='应用版本发布记录表';

-- 国际化消息覆写表：只存"差异"，基线词条随 jar 走；scope 分流前端界面文案与后端错误消息两条通道。
CREATE TABLE IF NOT EXISTS sys_i18n_message (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    scope VARCHAR(20) NOT NULL COMMENT '作用域：FRONTEND-前端界面文案 / BACKEND-后端错误消息',
    message_key VARCHAR(150) NOT NULL COMMENT '消息Key：BACKEND 如 auth.10004；FRONTEND 如 layout.headerUser.logout',
    locale VARCHAR(20) NOT NULL COMMENT '语言标签，如 zh-CN',
    content TEXT NOT NULL COMMENT '覆写文案；BACKEND 支持 {0} 占位符',
    module_code VARCHAR(50) COMMENT '所属模块：BACKEND 为后端模块名；FRONTEND 为前端 namespace',
    is_builtin TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否内建：0-否，1-是',
    remark VARCHAR(500) COMMENT '备注/变更说明',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_i18n_message_scope_key_locale (tenant_id, scope, message_key, locale),
    KEY idx_i18n_message_scope_module (tenant_id, scope, module_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='国际化消息覆写表';

-- ============================================================================
-- Module: notify
-- Source: notify/01-notify-schema-mysql.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS sys_notify_template (
    id VARCHAR(64) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    template_code VARCHAR(100) NOT NULL COMMENT '模板编码',
    template_name VARCHAR(100) NOT NULL COMMENT '模板名称',
    remark VARCHAR(500) COMMENT '备注',
    category_code VARCHAR(32) DEFAULT NULL COMMENT '通知类别 code：SECURITY/TODO/BUSINESS/ANNOUNCEMENT/DEFAULT，空值归入 DEFAULT',
    platform_template_id VARCHAR(64) DEFAULT NULL COMMENT '平台模板ID；租户覆盖行填写',
    delivery_target_id VARCHAR(64) DEFAULT NULL COMMENT '投递目标ID',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_notify_template_code (tenant_id, template_code),
    UNIQUE KEY uk_notify_template_platform (tenant_id, platform_template_id),
    KEY idx_notify_template_category (tenant_id, category_code),
    KEY idx_notify_template_delivery_target (tenant_id, delivery_target_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='通知模板表';

CREATE TABLE IF NOT EXISTS sys_notify_template_field (
    id VARCHAR(64) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    template_id VARCHAR(64) NOT NULL COMMENT '通知模板ID',
    field_code VARCHAR(100) NOT NULL COMMENT '字段编码',
    field_name VARCHAR(100) NOT NULL COMMENT '字段名称',
    is_required TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否必填',
    default_value VARCHAR(500) COMMENT '默认值',
    example_value VARCHAR(500) COMMENT '示例值',
    remark VARCHAR(500) COMMENT '备注',
    platform_field_id VARCHAR(64) DEFAULT NULL COMMENT '平台字段ID；租户覆盖行填写',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_notify_template_field_code (tenant_id, template_id, field_code),
    KEY idx_notify_template_field_template (tenant_id, template_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='通知模板自定义字段表';

CREATE TABLE IF NOT EXISTS sys_notify_template_variant (
    id VARCHAR(64) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    template_id VARCHAR(64) NOT NULL COMMENT '通知模板ID',
    channel_type VARCHAR(32) NOT NULL COMMENT '渠道类型',
    subject_template VARCHAR(255) COMMENT '标题模板',
    content_template TEXT NULL COMMENT '内容模板；旧 TEXT v1 模板使用此列',
    message_type VARCHAR(32) DEFAULT NULL COMMENT '标准消息类型；空值兼容旧 TEXT v1',
    schema_version INT NOT NULL DEFAULT 1 COMMENT '标准消息 schema 版本',
    payload_template TEXT COMMENT '平台中立结构化 payload 模板',
    html_content_template TEXT COMMENT 'HTML 内容模板（仅邮件渠道）',
    is_enabled TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否启用',
    remark VARCHAR(500) COMMENT '备注',
    platform_variant_id VARCHAR(64) DEFAULT NULL COMMENT '平台渠道变体ID；租户覆盖行填写',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_notify_template_variant_channel (tenant_id, template_id, channel_type),
    KEY idx_notify_template_variant_template (tenant_id, template_id),
    KEY idx_notify_template_variant_channel (tenant_id, channel_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='通知模板渠道变体表';

CREATE TABLE IF NOT EXISTS sys_notify_channel_target (
    id VARCHAR(64) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    target_name VARCHAR(100) NOT NULL COMMENT '目标名称',
    channel_type VARCHAR(32) NOT NULL COMMENT '渠道类型',
    endpoint_url VARCHAR(1000) NOT NULL COMMENT '投递端点地址',
    config_json TEXT COMMENT '渠道扩展配置',
    remark VARCHAR(500) COMMENT '备注',
    sign_secret_cipher VARCHAR(1024) NULL COMMENT '加签密钥密文（enc: 前缀）',
    channel_integration_id CHAR(32) DEFAULT NULL COMMENT '内部 Channel 集成映射ID',
    channel_endpoint_id CHAR(32) DEFAULT NULL COMMENT '内部 Channel 端点映射ID',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    KEY idx_notify_channel_target_channel (tenant_id, channel_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='通知渠道目标表';

CREATE TABLE IF NOT EXISTS sys_notify_delivery_target (
    id VARCHAR(64) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    target_name VARCHAR(128) NOT NULL COMMENT '通知投递目标名称',
    remark VARCHAR(500) COMMENT '备注',
    recipient_scheme_id VARCHAR(64) COMMENT '选人方案ID',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_notify_delivery_target_tenant_id (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='通知投递目标表';

CREATE TABLE IF NOT EXISTS sys_notify_delivery_target_item (
    id VARCHAR(64) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    delivery_target_id VARCHAR(64) NOT NULL COMMENT '通知投递目标ID',
    item_type VARCHAR(32) NOT NULL COMMENT 'USER_CHANNEL/ADDITIONAL_EMAIL/WEBHOOK_TARGET',
    item_value VARCHAR(255) NOT NULL COMMENT '目标值',
    sort_order INT NOT NULL DEFAULT 0 COMMENT '排序号',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    KEY idx_notify_delivery_target_item_parent (tenant_id, delivery_target_id, sort_order, id),
    KEY idx_notify_delivery_target_item_value (tenant_id, item_type, item_value),
    CONSTRAINT fk_notify_delivery_target_item_parent FOREIGN KEY (tenant_id, delivery_target_id)
        REFERENCES sys_notify_delivery_target (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='通知投递目标明细表';

CREATE TABLE IF NOT EXISTS sys_notify_dispatch (
    id CHAR(32) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    template_code VARCHAR(100) COMMENT '模板编码',
    record_count INT NOT NULL COMMENT '本批次通知记录总数',
    success_count INT NOT NULL DEFAULT 0 COMMENT '成功投递数',
    failed_count INT NOT NULL DEFAULT 0 COMMENT '投递失败数',
    suppressed_count INT NOT NULL DEFAULT 0 COMMENT '被用户偏好抑制数',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    KEY idx_notify_dispatch_create_time (tenant_id, create_time, id),
    KEY idx_notify_dispatch_template_time (tenant_id, template_code, create_time, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='通知投递批次表';

CREATE TABLE IF NOT EXISTS sys_notify_record (
    id VARCHAR(64) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    dispatch_id CHAR(32) DEFAULT NULL COMMENT '投递批次ID；历史记录可为空',
    channel_type VARCHAR(32) NOT NULL COMMENT '渠道类型',
    template_code VARCHAR(100) COMMENT '模板编码',
    template_variant_id VARCHAR(64) COMMENT '模板渠道变体ID',
    target_id VARCHAR(64) COMMENT '渠道目标ID',
    receiver_user_id VARCHAR(64) COMMENT '接收用户ID',
    category_code VARCHAR(32) DEFAULT NULL COMMENT '通知类别 code，历史记录为空',
    subject_text VARCHAR(255) COMMENT '标题文本',
    content_text TEXT NOT NULL COMMENT '内容文本',
    message_type VARCHAR(32) DEFAULT NULL COMMENT '标准消息类型',
    schema_version INT DEFAULT NULL COMMENT '标准消息 schema 版本',
    payload_snapshot_json TEXT COMMENT '平台中立结构化 payload 快照',
    receiver VARCHAR(255) NOT NULL COMMENT '接收人',
    send_status VARCHAR(20) COMMENT '发送状态：SUCCESS/FAILED/SUPPRESSED（SUPPRESSED=被用户偏好抑制未投递）',
    fail_reason VARCHAR(500) COMMENT '失败原因',
    send_time DATETIME COMMENT '发送时间',
    ext_json TEXT COMMENT '扩展信息',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    KEY idx_notify_record_channel (tenant_id, channel_type),
    KEY idx_notify_record_template (tenant_id, template_code),
    KEY idx_notify_record_variant (tenant_id, template_variant_id),
    KEY idx_notify_record_target (tenant_id, target_id),
    KEY idx_notify_record_receiver_user (tenant_id, receiver_user_id),
    KEY idx_notify_record_status (tenant_id, send_status),
    KEY idx_notify_record_receiver (tenant_id, receiver),
    KEY idx_notify_record_create_time (tenant_id, create_time),
    KEY idx_notify_record_dispatch (tenant_id, dispatch_id, create_time, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='通知发送记录表';

-- 通知类别：模板的归类维度，用于按类控制用户是否接收（消息设置页的开关分组）。
-- code 是模板、发送记录与用户偏好共同引用的键，创建后不可修改；is_builtin=1 的内置类别不可删除。
CREATE TABLE IF NOT EXISTS sys_notify_category (
    id VARCHAR(64) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    code VARCHAR(32) NOT NULL COMMENT '类别编码，唯一且创建后不可修改',
    name VARCHAR(50) NOT NULL COMMENT '类别名称',
    description VARCHAR(200) DEFAULT NULL COMMENT '类别说明，用于设置页展示',
    is_mandatory TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否强制类别：忽略用户偏好，始终放行',
    is_default_enabled TINYINT(1) NOT NULL DEFAULT 1 COMMENT '用户无偏好记录时的默认开关',
    sort INT NOT NULL DEFAULT 100 COMMENT '设置页排序号，值越小越靠前',
    allowed_channels VARCHAR(255) NOT NULL COMMENT '允许使用的渠道，逗号分隔，如 SITE,PUSH',
    is_builtin TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否内置类别：不可删、编码不可改',
    is_enabled TINYINT(1) NOT NULL DEFAULT 1 COMMENT '是否启用；停用后不出现在设置页、不可被新模板选中',
    remark VARCHAR(500) DEFAULT NULL COMMENT '备注',
    platform_category_id VARCHAR(64) DEFAULT NULL COMMENT '平台类别ID；租户覆盖行填写',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_notify_category_code (tenant_id, code),
    UNIQUE KEY uk_notify_category_platform (tenant_id, platform_category_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='通知类别表';

CREATE TABLE IF NOT EXISTS sys_site_message (
    id VARCHAR(64) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    record_id VARCHAR(64) NOT NULL COMMENT '通知记录ID',
    category_code VARCHAR(32) NOT NULL DEFAULT 'DEFAULT' COMMENT '通知类别 code，随发送记录冗余',
    receiver_user_id VARCHAR(64) NOT NULL COMMENT '接收用户ID',
    title VARCHAR(255) COMMENT '标题',
    content TEXT NOT NULL COMMENT '内容',
    read_status TINYINT(1) NOT NULL DEFAULT 0 COMMENT '已读状态',
    read_time DATETIME COMMENT '已读时间',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    KEY idx_site_message_receiver (tenant_id, receiver_user_id),
    KEY idx_site_message_read (tenant_id, read_status),
    KEY idx_site_message_record (tenant_id, record_id),
    KEY idx_site_message_receiver_read_time (tenant_id, receiver_user_id, read_status, create_time),
    KEY idx_site_message_receiver_category (tenant_id, receiver_user_id, category_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='站内信表';

CREATE TABLE IF NOT EXISTS sys_announcement (
    id VARCHAR(64) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    title VARCHAR(255) NOT NULL COMMENT '标题',
    content TEXT NOT NULL COMMENT '内容',
    status TINYINT(1) NOT NULL DEFAULT 0 COMMENT '状态',
    publish_time DATETIME NOT NULL COMMENT '发布时间',
    expire_time DATETIME COMMENT '过期时间',
    is_pinned TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否置顶',
    sort_num INT NOT NULL DEFAULT 0 COMMENT '排序号',
    is_popup TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否弹窗',
    target_type VARCHAR(20) NOT NULL COMMENT '目标类型',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    KEY idx_announcement_status (tenant_id, status),
    KEY idx_announcement_publish_time (tenant_id, publish_time),
    KEY idx_announcement_target_type (tenant_id, target_type),
    KEY idx_announcement_is_popup (tenant_id, is_popup),
    KEY idx_announcement_is_pinned (tenant_id, is_pinned)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='公告主表';

CREATE TABLE IF NOT EXISTS sys_announcement_target (
    id VARCHAR(64) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    announcement_id VARCHAR(64) NOT NULL COMMENT '公告ID',
    target_type VARCHAR(20) NOT NULL COMMENT '目标类型',
    target_value VARCHAR(64) NOT NULL COMMENT '目标值',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    KEY idx_announcement_target_announcement (tenant_id, announcement_id),
    KEY idx_announcement_target_lookup (tenant_id, target_type, target_value)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='公告定向配置表';

CREATE TABLE IF NOT EXISTS sys_announcement_read_record (
    id VARCHAR(64) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    announcement_id VARCHAR(64) NOT NULL COMMENT '公告ID',
    user_id VARCHAR(64) NOT NULL COMMENT '用户ID',
    read_time DATETIME NOT NULL COMMENT '已读时间',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_announcement_read_user (tenant_id, announcement_id, user_id),
    KEY idx_announcement_read_user (tenant_id, user_id),
    KEY idx_announcement_read_time (tenant_id, read_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='公告已读记录表';

CREATE TABLE IF NOT EXISTS sys_notify_user_preference (
    id VARCHAR(64) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    user_id VARCHAR(64) NOT NULL COMMENT '用户ID',
    category_code VARCHAR(32) NOT NULL COMMENT '通知类别 code',
    channel VARCHAR(32) NOT NULL COMMENT '渠道：SITE/EMAIL/PUSH',
    is_enabled TINYINT(1) NOT NULL DEFAULT 1 COMMENT '是否接收',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_notify_user_preference (tenant_id, user_id, category_code, channel),
    KEY idx_notify_user_preference_user (tenant_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户通知订阅偏好表';

-- 移动推送设备注册表。
-- device_id 全局唯一：一台设备同时只归属一个用户；换人登录同一台设备走**重归属**而不是新增行，
-- 否则已登出的用户仍会收到该设备的推送（串号泄露）。
-- push_token 是可定位到设备的个人数据：注销时清空，日志中不得完整打印。
CREATE TABLE IF NOT EXISTS sys_notify_push_device (
    id VARCHAR(64) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    user_id VARCHAR(64) NOT NULL COMMENT '所属用户ID，来自登录态，不接受客户端传入',
    device_id VARCHAR(128) NOT NULL COMMENT '客户端生成的稳定设备标识，全局唯一',
    platform VARCHAR(16) NOT NULL COMMENT '平台：IOS/ANDROID/OHOS',
    vendor VARCHAR(32) NOT NULL COMMENT '推送厂商通道：APNS/HMS/XIAOMI/OPPO/VIVO/HONOR/AGGREGATOR',
    push_token VARCHAR(512) DEFAULT NULL COMMENT '厂商推送token，个人数据；注销时清空',
    is_notification_enabled TINYINT(1) NOT NULL DEFAULT 0 COMMENT '用户是否已授予通知权限；拒绝授权也注册并置0',
    device_status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' COMMENT '设备状态：ACTIVE/INVALID/UNREGISTERED，仅 ACTIVE 参与扇出',
    app_version VARCHAR(64) DEFAULT NULL COMMENT '客户端版本号',
    app_build INT DEFAULT NULL COMMENT '客户端构建号',
    os_version VARCHAR(64) DEFAULT NULL COMMENT '系统版本',
    device_model VARCHAR(128) DEFAULT NULL COMMENT '设备型号',
    last_active_time DATETIME DEFAULT NULL COMMENT '最后活跃时间，用于老化清理失效设备（卸载不会调用注销）',
    invalid_reason VARCHAR(255) DEFAULT NULL COMMENT '失效原因，由厂商反馈回填',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_notify_push_device (tenant_id, device_id),
    KEY idx_notify_push_device_user_status (tenant_id, user_id, device_status),
    KEY idx_notify_push_device_token (tenant_id, push_token)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='移动推送设备注册表';

-- 逐设备推送投递明细。一次 PUSH 发送会扇出到多台设备，sys_notify_record 上只有一个汇总答案，
-- 排障要能回答"是哪台设备、哪个厂商、什么原因失败的"。刻意不落 push_token。
CREATE TABLE IF NOT EXISTS sys_notify_push_record_detail (
    id VARCHAR(64) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    record_id VARCHAR(64) NOT NULL COMMENT '关联 sys_notify_record.id（channel_type=PUSH）',
    device_id VARCHAR(128) NOT NULL COMMENT '设备标识',
    user_id VARCHAR(64) DEFAULT NULL COMMENT '设备所属用户ID',
    vendor VARCHAR(32) DEFAULT NULL COMMENT '推送厂商通道',
    send_status VARCHAR(20) NOT NULL COMMENT '投递结果：SUCCESS/FAILED/SUPPRESSED',
    fail_reason VARCHAR(500) DEFAULT NULL COMMENT '失败或跳过原因（见 NotifyPushReasons）',
    message_id VARCHAR(128) DEFAULT NULL COMMENT '厂商返回的消息ID，用于排障对账',
    send_time DATETIME DEFAULT NULL COMMENT '投递时间；未实际投递（跳过）时为空',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    KEY idx_notify_push_detail_record (tenant_id, record_id),
    KEY idx_notify_push_detail_device (tenant_id, device_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='逐设备推送投递明细表';

-- ============================================================================
-- Module: param
-- Source: param/01-param-schema-mysql.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS sys_param (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    param_key VARCHAR(150) NOT NULL COMMENT '参数键，唯一',
    param_name VARCHAR(100) NOT NULL COMMENT '参数名称',
    description VARCHAR(500) COMMENT '参数描述',
    param_value TEXT COMMENT '参数值',
    is_encrypted TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否加密存储：0-否，1-是；值是否真的是密文以 enc: 前缀为准',
    data_type VARCHAR(20) NOT NULL DEFAULT 'STRING' COMMENT '数据类型：STRING/INT/DOUBLE/BOOLEAN/SINGLE/MULTIPLE',
    option_code VARCHAR(50) COMMENT '选项编码，关联数据字典',
    module_code VARCHAR(50) COMMENT '所属模块编码',
    is_builtin TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否内建：0-否，1-是',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    is_deleted TINYINT(1) NOT NULL DEFAULT 0 COMMENT '软删除标记：0-正常，1-已删除',
    PRIMARY KEY (id),
    UNIQUE KEY uk_sys_param_key (tenant_id, param_key),
    KEY idx_sys_param_module_code (tenant_id, module_code),
    KEY idx_sys_param_data_type (tenant_id, data_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='系统参数表';

-- 参数变更历史（tenant_id='0' 表示平台行）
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

-- ============================================================================
-- Module: scheduler
-- Source: scheduler/02-scheduler-schema-mysql.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS scheduler_job (
    id VARCHAR(64) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    job_code VARCHAR(128) NOT NULL COMMENT '任务编码，唯一',
    job_name VARCHAR(128) NOT NULL COMMENT '任务名称',
    description VARCHAR(512) COMMENT '任务描述',
    handler_bean_name VARCHAR(128) COMMENT '处理器Bean名称',
    param_class_name VARCHAR(256) COMMENT '参数类全限定名',
    cron_expr VARCHAR(128) COMMENT 'Cron表达式，非空表示需同步到底层调度引擎',
    enabled TINYINT(1) COMMENT '是否启用',
    execution_target VARCHAR(128) COMMENT '执行目标编码，映射到底层调度引擎执行器或队列',
    engine_job_ref VARCHAR(64) COMMENT '底层调度引擎任务引用',
    manual_trigger_enabled TINYINT(1) COMMENT '是否允许手动触发',
    param_override_enabled TINYINT(1) COMMENT '是否允许运行期参数覆盖',
    default_param_json LONGTEXT COMMENT '默认参数JSON',
    timeout_ms INT COMMENT '超时时间(毫秒)',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_scheduler_job_code (tenant_id, job_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='调度任务定义表';

-- 租户级任务参数覆盖（任务定义在 scheduler_job 的 tenant_id='0' 行）
CREATE TABLE IF NOT EXISTS scheduler_job_param (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID；0 表示平台默认' CHECK (tenant_id <> ''),
    job_code VARCHAR(128) NOT NULL COMMENT '任务编码',
    param_json LONGTEXT NOT NULL COMMENT '该租户的任务参数 JSON',
    param_version INT NOT NULL DEFAULT 1 COMMENT '参数版本，每次保存 +1',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_job_param (tenant_id, job_code),
    KEY idx_job_param_job (job_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='租户级任务参数覆盖';

CREATE TABLE IF NOT EXISTS scheduler_job_run (
    id VARCHAR(64) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    request_id VARCHAR(64) NOT NULL COMMENT '运行请求唯一标识，唯一',
    job_code VARCHAR(128) NOT NULL COMMENT '任务编码',
    trigger_source VARCHAR(32) COMMENT '触发来源：SCHEDULED/MANUAL/RETRY',
    run_status VARCHAR(32) COMMENT '运行状态：PENDING/RUNNING/SUCCESS/FAILED/TERMINATING/TERMINATED',
    engine_execution_ref VARCHAR(255) COMMENT '底层调度引擎执行引用',
    final_param_json LONGTEXT COMMENT '最终执行参数JSON',
    manual_reason VARCHAR(255) COMMENT '手动触发原因',
    operator_id VARCHAR(64) COMMENT '操作人ID',
    operator_name VARCHAR(128) COMMENT '操作人名称',
    retry_index INT COMMENT '重试序号',
    result_message LONGTEXT COMMENT '执行结果消息',
    result_json LONGTEXT COMMENT '执行结果JSON',
    terminate_reason VARCHAR(255) COMMENT '终止原因',
    terminated_by VARCHAR(64) COMMENT '终止人ID',
    timeout_ms INT COMMENT '超时时间(毫秒)',
    duration_ms BIGINT COMMENT '运行耗时(毫秒)',
    trigger_time DATETIME COMMENT '触发时间',
    start_time DATETIME COMMENT '开始执行时间',
    finish_time DATETIME COMMENT '完成时间',
    terminated_at DATETIME COMMENT '终止时间',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_scheduler_job_run_request_id (tenant_id, request_id),
    KEY idx_scheduler_job_run_job_code (tenant_id, job_code),
    KEY idx_scheduler_job_run_run_status (tenant_id, run_status),
    KEY idx_scheduler_job_run_create_time (tenant_id, create_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='调度任务运行记录表';

-- ============================================================================
-- Module: auth / login-record
-- Source: auth/02-auth-login-record-schema-mysql.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS auth_login_record (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    person_id CHAR(32) DEFAULT NULL COMMENT '平台账号ID（平台侧登录时记录）',
    user_id CHAR(32) DEFAULT NULL COMMENT '用户ID；登录账号不存在等场景为空',
    login_account VARCHAR(100) NOT NULL COMMENT '登录账号（用户名/手机/邮箱/OAuth2标识）',
    login_type VARCHAR(20) NOT NULL COMMENT '登录类型：PASSWORD/PHONE/EMAIL/OAUTH2',
    login_result VARCHAR(20) NOT NULL COMMENT '登录结果：SUCCESS/FAILED',
    is_success TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否成功：0失败 1成功',
    login_ip VARCHAR(50) DEFAULT NULL COMMENT '登录IP地址',
    user_agent VARCHAR(500) DEFAULT NULL COMMENT '原始User-Agent字符串',
    client_type VARCHAR(20) DEFAULT NULL COMMENT '客户端端类型：WEB/H5/MP_WEIXIN/MP_ALIPAY/APP/API/UNKNOWN',
    client_type_source VARCHAR(20) DEFAULT NULL COMMENT '端类型判定来源：HEADER/USER_AGENT/DEFAULT',
    device_info VARCHAR(500) DEFAULT NULL COMMENT '设备信息（解析后的浏览器/操作系统）',
    oauth_provider VARCHAR(50) DEFAULT NULL COMMENT 'OAuth2提供商ID（仅OAuth2登录）',
    fail_reason VARCHAR(200) DEFAULT NULL COMMENT '失败原因（仅失败记录）',
    login_time DATETIME NOT NULL COMMENT '登录时间',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    KEY idx_login_record_user_id (tenant_id, user_id),
    KEY idx_login_record_login_time (tenant_id, login_time),
    KEY idx_login_record_client_type (tenant_id, client_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户登录记录表';

-- ============================================================================
-- Module: audit
-- Source: audit/01-audit-schema-mysql.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS audit_record (
    id VARCHAR(64) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    operator_id VARCHAR(64) DEFAULT NULL COMMENT '操作人ID',
    operator_name VARCHAR(128) DEFAULT NULL COMMENT '操作人名称',
    person_id CHAR(32) DEFAULT NULL COMMENT '平台账号ID',
    operator_tenant_id CHAR(32) DEFAULT NULL COMMENT '操作人所属租户ID',
    target_tenant_id CHAR(32) DEFAULT NULL COMMENT '目标租户ID',
    module VARCHAR(64) DEFAULT NULL COMMENT '业务模块',
    action VARCHAR(128) DEFAULT NULL COMMENT '操作动作',
    resource_type VARCHAR(128) DEFAULT NULL COMMENT '资源类型',
    resource_id VARCHAR(64) DEFAULT NULL COMMENT '资源ID',
    resource_name VARCHAR(256) DEFAULT NULL COMMENT '资源名称',
    request_params LONGTEXT COMMENT '请求参数',
    response_data LONGTEXT COMMENT '响应数据',
    request_ip VARCHAR(64) DEFAULT NULL COMMENT '请求IP',
    result_status VARCHAR(32) DEFAULT NULL COMMENT '结果状态',
    result_message VARCHAR(1024) DEFAULT NULL COMMENT '结果消息',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    KEY idx_audit_record_create_time (tenant_id, create_time),
    KEY idx_audit_record_operator_create_time (tenant_id, operator_id, create_time),
    KEY idx_audit_record_module_action_create_time (tenant_id, module, action, create_time),
    KEY idx_audit_record_resource_create_time (tenant_id, resource_type, resource_id, create_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='审计记录表';

-- ============================================================================
-- Module: event
-- Source: event remote MyBatis entities
-- ============================================================================
CREATE TABLE IF NOT EXISTS event_outbox (
    id CHAR(32) NOT NULL COMMENT 'Outbox行主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    event_id VARCHAR(64) NOT NULL COMMENT '事件实例唯一标识',
    event_type VARCHAR(128) NOT NULL COMMENT '业务事件类型',
    module VARCHAR(64) NOT NULL COMMENT '事件所属模块编码',
    code VARCHAR(64) NOT NULL COMMENT '模块内事件编码',
    name VARCHAR(128) COMMENT '事件名称',
    description VARCHAR(500) COMMENT '事件描述',
    aggregate_id VARCHAR(128) COMMENT '业务聚合ID',
    occurred_at BIGINT NOT NULL COMMENT '事件发生时间戳(epoch毫秒)',
    trace_id VARCHAR(128) COMMENT '链路标识',
    ordering_key VARCHAR(128) COMMENT '顺序键',
    idempotency_key VARCHAR(128) COMMENT '幂等键',
    payload_json LONGTEXT COMMENT '事件载荷JSON',
    status VARCHAR(32) NOT NULL DEFAULT 'NEW' COMMENT 'Relay状态',
    retry_count INT NOT NULL DEFAULT 0 COMMENT 'Relay重试次数',
    next_retry_time DATETIME COMMENT '下次重试时间',
    lease_expire_time DATETIME COMMENT '租约过期时间',
    published_time DATETIME COMMENT '发布成功时间',
    last_error_message TEXT COMMENT '最近一次错误信息',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_event_outbox_event_id (tenant_id, event_id),
    KEY idx_event_outbox_status_next_retry (tenant_id, status, next_retry_time),
    KEY idx_event_outbox_lease_expire_time (tenant_id, lease_expire_time),
    KEY idx_event_outbox_event_type (tenant_id, event_type),
    KEY idx_event_outbox_aggregate_id (tenant_id, aggregate_id),
    KEY idx_event_outbox_create_time (tenant_id, create_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='事件Outbox表';

CREATE TABLE IF NOT EXISTS event_consume_record (
    id CHAR(32) NOT NULL COMMENT '消费记录主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    consumer_name VARCHAR(128) NOT NULL COMMENT '消费者名称',
    event_id VARCHAR(64) NOT NULL COMMENT '事件ID',
    idempotency_key VARCHAR(128) NOT NULL COMMENT '消费幂等键',
    status VARCHAR(32) NOT NULL COMMENT '消费状态',
    error_message TEXT COMMENT '错误信息',
    consume_time DATETIME COMMENT '消费成功时间',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_event_consume_record_idempotency (tenant_id, consumer_name, idempotency_key),
    KEY idx_event_consume_record_event_id (tenant_id, event_id),
    KEY idx_event_consume_record_status (tenant_id, status),
    KEY idx_event_consume_record_create_time (tenant_id, create_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='事件消费幂等记录表';

-- ============================================================================
-- Module: storage
-- Source: storage test schema and runtime entities
-- ============================================================================
CREATE TABLE IF NOT EXISTS storage_upload_task (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    task_mode VARCHAR(20) NOT NULL COMMENT '上传模式',
    file_name VARCHAR(255) NOT NULL COMMENT '文件名',
    file_extension VARCHAR(50) DEFAULT NULL COMMENT '文件扩展名',
    file_mime_type VARCHAR(100) DEFAULT NULL COMMENT 'MIME类型',
    file_size BIGINT DEFAULT NULL COMMENT '文件大小',
    file_hash VARCHAR(64) DEFAULT NULL COMMENT '文件哈希',
    chunk_size INT DEFAULT NULL COMMENT '分片大小',
    chunk_count INT DEFAULT NULL COMMENT '分片总数',
    uploaded_chunk_count INT NOT NULL DEFAULT 0 COMMENT '已上传分片数',
    temp_storage_key VARCHAR(500) DEFAULT NULL COMMENT '临时存储Key',
    status VARCHAR(20) NOT NULL COMMENT '上传任务状态',
    upload_user_id CHAR(32) DEFAULT NULL COMMENT '上传用户ID',
    last_chunk_time DATETIME DEFAULT NULL COMMENT '最后分片上传时间',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    KEY idx_storage_upload_task_status (tenant_id, status),
    KEY idx_storage_upload_task_user (tenant_id, upload_user_id),
    KEY idx_storage_upload_task_create_time (tenant_id, create_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='存储上传任务表';

CREATE TABLE IF NOT EXISTS storage_quota_usage (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    used_bytes BIGINT NOT NULL DEFAULT 0 COMMENT '正式文件占用',
    reserved_bytes BIGINT NOT NULL DEFAULT 0 COMMENT '预留字节（临时上传不预留，固定为 0）',
    is_limited TINYINT(1) NOT NULL DEFAULT 1 COMMENT '是否启用配额上限校验',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_storage_quota_usage_tenant (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='租户存储用量';


CREATE TABLE IF NOT EXISTS storage_upload_part (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    task_id CHAR(32) NOT NULL COMMENT '上传任务ID',
    part_number INT NOT NULL COMMENT '分片序号',
    part_hash VARCHAR(64) DEFAULT NULL COMMENT '分片哈希',
    part_storage_key VARCHAR(500) NOT NULL COMMENT '分片存储Key',
    status VARCHAR(20) NOT NULL COMMENT '分片状态',
    upload_time DATETIME NOT NULL COMMENT '上传时间',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_storage_upload_part_task_no (tenant_id, task_id, part_number),
    KEY idx_storage_upload_part_task (tenant_id, task_id),
    KEY idx_storage_upload_part_status (tenant_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='存储上传分片表';

CREATE TABLE IF NOT EXISTS storage_content_lock (
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    file_hash CHAR(64) NOT NULL COMMENT '规范化内容SHA-256',
    file_size BIGINT NOT NULL COMMENT '规范化内容字节数',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (tenant_id, file_hash, file_size)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='内容寻址协调锁';

CREATE TABLE IF NOT EXISTS storage_content_cleanup (
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    storage_key_hash CHAR(64) NOT NULL COMMENT '对象键SHA-256',
    storage_key VARCHAR(500) NOT NULL COMMENT '对象键',
    file_hash CHAR(64) NOT NULL COMMENT '规范化内容SHA-256',
    file_size BIGINT NOT NULL COMMENT '规范化内容字节数',
    storage_provider VARCHAR(32) NOT NULL COMMENT '存储Provider',
    storage_bucket VARCHAR(100) DEFAULT NULL COMMENT '存储Bucket',
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING' COMMENT '清理状态',
    lease_until DATETIME DEFAULT NULL COMMENT '工作租约截止时间',
    attempt_count INT NOT NULL DEFAULT 0 COMMENT '尝试次数',
    last_error VARCHAR(1000) DEFAULT NULL COMMENT '最近错误',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (tenant_id, storage_key_hash),
    KEY idx_storage_content_cleanup_state (tenant_id, status, lease_until)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='正式内容持久化清理任务';

CREATE TABLE IF NOT EXISTS storage_file (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    file_name VARCHAR(255) NOT NULL COMMENT '文件名',
    file_extension VARCHAR(50) DEFAULT NULL COMMENT '文件扩展名',
    file_mime_type VARCHAR(100) DEFAULT NULL COMMENT 'MIME类型',
    file_size BIGINT NOT NULL COMMENT '文件大小',
    file_hash VARCHAR(64) NOT NULL COMMENT '文件哈希',
    storage_provider VARCHAR(32) NOT NULL COMMENT '存储Provider',
    storage_key VARCHAR(500) NOT NULL COMMENT '存储Key',
    storage_bucket VARCHAR(100) DEFAULT NULL COMMENT '存储Bucket',
    source_entity VARCHAR(100) NOT NULL COMMENT '来源业务实体',
    source_id CHAR(32) NOT NULL COMMENT '来源业务ID',
    source_type VARCHAR(100) DEFAULT NULL COMMENT '来源类型',
    upload_task_id CHAR(32) NOT NULL COMMENT '上传任务ID',
    upload_user_id CHAR(32) DEFAULT NULL COMMENT '上传用户ID',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    KEY idx_storage_file_source (tenant_id, source_entity, source_id, source_type),
    UNIQUE KEY uk_storage_file_upload_task (tenant_id, upload_task_id),
    KEY idx_storage_file_hash (tenant_id, file_hash),
    KEY idx_storage_file_storage_key (tenant_id, storage_key),
    KEY idx_storage_file_create_time (tenant_id, create_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='正式文件表';

CREATE TABLE IF NOT EXISTS storage_content (
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    storage_key VARCHAR(500) NOT NULL COMMENT '存储Key',
    content LONGBLOB NOT NULL COMMENT '文件内容',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (tenant_id, storage_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='数据库文件内容表';

-- ============================================================================
-- Module: channel
-- Source: channel/16-channel-foundation-mysql.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS sys_channel_integration (
    id CHAR(32) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    platform VARCHAR(32) NOT NULL COMMENT '渠道平台',
    transport_mode VARCHAR(32) NOT NULL COMMENT '传输模式',
    display_name VARCHAR(150) NOT NULL COMMENT '展示名称',
    credential_ref VARCHAR(500) COMMENT '凭据引用，不存储明文凭据',
    enabled TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否启用',
    desired_state VARCHAR(20) NOT NULL DEFAULT 'STOPPED' COMMENT '期望运行状态',
    runtime_state VARCHAR(20) NOT NULL DEFAULT 'STOPPED' COMMENT '当前运行状态',
    owner_instance VARCHAR(150) COMMENT '持有连接的服务实例标识',
    lease_until DATETIME COMMENT '连接租约到期时间',
    connection_epoch BIGINT NOT NULL DEFAULT 0 COMMENT '连接代次',
    heartbeat_time DATETIME COMMENT '最近心跳时间',
    config_json TEXT COMMENT '渠道扩展配置 JSON',
    safe_error_code VARCHAR(80) COMMENT '可安全对外暴露的错误编码',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_channel_integration_tenant_id (tenant_id, id),
    KEY idx_channel_integration_tenant_enabled (tenant_id, enabled, platform, transport_mode)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='渠道集成';

CREATE TABLE IF NOT EXISTS sys_channel_endpoint (
    id CHAR(32) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    integration_id CHAR(32) NOT NULL COMMENT '渠道集成ID',
    endpoint_type VARCHAR(32) NOT NULL COMMENT '端点类型',
    provider_endpoint_id VARCHAR(255) COMMENT '渠道平台侧端点标识',
    conversation_type VARCHAR(32) COMMENT '会话类型',
    display_name VARCHAR(150) NOT NULL COMMENT '展示名称',
    endpoint_cipher TEXT COMMENT '端点凭据密文',
    config_json TEXT COMMENT '渠道扩展配置 JSON',
    enabled TINYINT(1) NOT NULL DEFAULT 1 COMMENT '是否启用',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_channel_endpoint_tenant_id (tenant_id, id),
    UNIQUE KEY uk_channel_endpoint_provider (tenant_id, integration_id, provider_endpoint_id),
    KEY idx_channel_endpoint_integration (tenant_id, integration_id, enabled)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='渠道端点';

CREATE TABLE IF NOT EXISTS sys_channel_provider_credential (
    id CHAR(32) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    integration_id CHAR(32) NOT NULL COMMENT '渠道集成ID',
    endpoint_id CHAR(32) NOT NULL COMMENT '渠道端点ID',
    provider VARCHAR(32) NOT NULL COMMENT '凭据所属平台或提供方',
    credential_name VARCHAR(64) NOT NULL COMMENT '凭据名称',
    secret_cipher TEXT NOT NULL COMMENT '凭据密文',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_channel_provider_credential_scope
        (tenant_id, integration_id, endpoint_id, provider, credential_name),
    KEY idx_channel_provider_credential_endpoint (tenant_id, endpoint_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='渠道 provider 加密凭据';

CREATE TABLE IF NOT EXISTS sys_channel_message (
    id CHAR(32) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    integration_id CHAR(32) NOT NULL COMMENT '渠道集成ID',
    endpoint_id CHAR(32) COMMENT '渠道端点ID',
    direction VARCHAR(16) NOT NULL COMMENT '消息方向：INBOUND/OUTBOUND',
    message_type VARCHAR(32) NOT NULL COMMENT '消息类型',
    schema_version INT NOT NULL COMMENT '消息结构版本',
    payload_json MEDIUMTEXT NOT NULL COMMENT '消息载荷 JSON',
    provider_message_id VARCHAR(255) COMMENT '渠道平台侧消息标识',
    delivery_id VARCHAR(64) COMMENT '投递任务标识',
    status VARCHAR(32) NOT NULL COMMENT '消息状态',
    trace_id VARCHAR(128) COMMENT '分布式链路追踪标识',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_channel_message_tenant_id (tenant_id, id),
    KEY idx_channel_message_endpoint_time (tenant_id, endpoint_id, create_time),
    KEY idx_channel_message_delivery (tenant_id, delivery_id),
    KEY idx_channel_message_provider (tenant_id, integration_id, provider_message_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='渠道消息';

-- Authoritative message attachment relation; Storage source bindings never replace these rows.
CREATE TABLE IF NOT EXISTS sys_channel_message_attachment (
    id CHAR(32) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    message_id CHAR(32) NOT NULL COMMENT '渠道消息ID',
    file_id CHAR(32) NOT NULL COMMENT '关联的存储文件ID',
    direction VARCHAR(16) NOT NULL COMMENT '消息方向：INBOUND/OUTBOUND',
    kind VARCHAR(32) NOT NULL COMMENT '附件类型',
    role VARCHAR(64) COMMENT '附件业务角色',
    ordinal INT NOT NULL COMMENT '附件顺序，从0开始' CHECK (ordinal >= 0),
    file_name_snapshot VARCHAR(512) COMMENT '附件文件名快照',
    mime_type_snapshot VARCHAR(255) COMMENT '附件 MIME 类型快照',
    file_size_snapshot BIGINT NOT NULL COMMENT '附件文件大小快照，单位字节',
    file_extension_snapshot VARCHAR(64) COMMENT '附件扩展名快照',
    provider_media_reference VARCHAR(255) COMMENT '渠道平台媒体引用',
    transfer_status VARCHAR(32) NOT NULL COMMENT '附件传输状态',
    metadata_json TEXT COMMENT '附件扩展元数据 JSON',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_channel_attachment_message_ordinal (tenant_id, message_id, ordinal),
    UNIQUE KEY uk_channel_attachment_message_file (tenant_id, message_id, file_id),
    KEY idx_channel_attachment_tenant_file (tenant_id, file_id),
    KEY idx_channel_attachment_message (tenant_id, message_id, ordinal)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='渠道消息附件关系';

CREATE TABLE IF NOT EXISTS sys_channel_inbound_event (
    id CHAR(32) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    integration_id CHAR(32) NOT NULL COMMENT '渠道集成ID',
    provider_event_id VARCHAR(255) COMMENT '渠道平台侧事件标识',
    provider_message_id VARCHAR(255) COMMENT '渠道平台侧消息标识',
    dedup_key VARCHAR(255) NOT NULL COMMENT '事件去重键',
    raw_payload_ref VARCHAR(500) COMMENT '原始事件载荷存储引用',
    status VARCHAR(32) NOT NULL COMMENT '事件处理状态',
    retry_count INT NOT NULL DEFAULT 0 COMMENT '已重试次数',
    lease_owner VARCHAR(64) COMMENT '当前处理租约持有者',
    lease_until DATETIME COMMENT '处理租约到期时间',
    received_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '事件接收时间',
    processed_time DATETIME COMMENT '事件处理完成时间',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_channel_inbound_dedup (tenant_id, integration_id, dedup_key),
    KEY idx_channel_inbound_status (tenant_id, integration_id, status, lease_until, received_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='渠道入站事件';

CREATE TABLE IF NOT EXISTS sys_channel_delivery_attempt (
    id CHAR(32) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    delivery_id VARCHAR(64) NOT NULL COMMENT '投递任务标识',
    integration_id CHAR(32) NOT NULL COMMENT '渠道集成ID',
    endpoint_id CHAR(32) NOT NULL COMMENT '渠道端点ID',
    attempt_number INT NOT NULL COMMENT '投递尝试序号',
    status VARCHAR(32) NOT NULL COMMENT '投递状态',
    provider_message_id VARCHAR(255) COMMENT '渠道平台侧消息标识',
    safe_error_code VARCHAR(80) COMMENT '可安全对外暴露的错误编码',
    retryable TINYINT(1) NOT NULL DEFAULT 0 COMMENT '失败后是否允许重试',
    attempt_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '本次投递尝试时间',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_channel_delivery_attempt_number (tenant_id, delivery_id, attempt_number),
    KEY idx_channel_delivery_endpoint_time (tenant_id, endpoint_id, attempt_time),
    KEY idx_channel_delivery_status (tenant_id, status, attempt_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='渠道投递尝试';

CREATE TABLE IF NOT EXISTS sys_channel_outbox (
    id CHAR(32) NOT NULL COMMENT '主键',
    tenant_id CHAR(32) NOT NULL COMMENT '租户ID' CHECK (tenant_id <> ''),
    delivery_id VARCHAR(64) NOT NULL COMMENT '投递任务标识',
    integration_id CHAR(32) NOT NULL COMMENT '渠道集成ID',
    endpoint_id CHAR(32) NOT NULL COMMENT '渠道端点ID',
    message_id CHAR(32) NOT NULL COMMENT '渠道消息ID',
    status VARCHAR(32) NOT NULL COMMENT '投递状态',
    attempt_count INT NOT NULL DEFAULT 0 COMMENT '已尝试次数',
    next_attempt_time DATETIME COMMENT '下次允许尝试时间',
    completed_time DATETIME COMMENT '投递完成时间',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_channel_outbox_delivery (tenant_id, delivery_id),
    KEY idx_channel_outbox_ready (tenant_id, status, next_attempt_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='渠道投递发件箱';

SET FOREIGN_KEY_CHECKS = 1;
