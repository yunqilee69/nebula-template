-- ============================================================================
-- Nebula - Database Structure Initialization Script
-- File: 01-init-structure.sql
-- Purpose: Initialize all module table structures (PostgreSQL)
-- Usage: psql -d nebula -f 01-init-structure.sql
-- Notes:
--   1. Target database: PostgreSQL 14+.
--   2. Execute this script before 02-init-data.sql.
--   3. SQL sections are grouped by module for easier future maintenance.
--   4. This script assumes the target database already exists.
-- ============================================================================

SET search_path TO public;

-- ============================================================================
-- Module: auth
-- Source: auth/01-auth-schema-mysql.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- auth-core / tenant & platform account
-- Tables: auth_tenant, auth_tenant_domain, auth_person, auth_person_user,
--         auth_oauth2_provider, auth_tenant_oauth2_provider, auth_tenant_invitation
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auth_tenant (
    id CHAR(32) PRIMARY KEY,
    code VARCHAR(64) NOT NULL,
    name VARCHAR(100) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    logo VARCHAR(500),
    contact_email VARCHAR(100),
    short_name VARCHAR(64),
    contact_phone VARCHAR(32),
    website VARCHAR(200),
    address VARCHAR(255),
    industry VARCHAR(100),
    description VARCHAR(1000),
    locale VARCHAR(16),
    timezone VARCHAR(64),
    branding_json TEXT,
    settings_json TEXT,
    template_code VARCHAR(64),
    template_version INT,
    provision_attempt INT NOT NULL DEFAULT 0,
    provision_input_json TEXT,
    provision_status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    storage_limit_bytes BIGINT NOT NULL DEFAULT 0,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_tenant_code ON auth_tenant (code);
CREATE INDEX IF NOT EXISTS idx_tenant_status ON auth_tenant (status);


COMMENT ON TABLE auth_tenant IS '租户表';
COMMENT ON COLUMN auth_tenant.id IS '主键，UUID v7';
COMMENT ON COLUMN auth_tenant.code IS '租户编码，公开且不可变';
COMMENT ON COLUMN auth_tenant.name IS '租户名称';
COMMENT ON COLUMN auth_tenant.status IS '状态：ACTIVE/SUSPENDED/EXPIRED/DELETED';
COMMENT ON COLUMN auth_tenant.logo IS 'Logo URL';
COMMENT ON COLUMN auth_tenant.contact_email IS '对外联系邮箱';
COMMENT ON COLUMN auth_tenant.short_name IS '租户简称';
COMMENT ON COLUMN auth_tenant.contact_phone IS '对外联系电话';
COMMENT ON COLUMN auth_tenant.website IS '官网地址';
COMMENT ON COLUMN auth_tenant.address IS '联系地址';
COMMENT ON COLUMN auth_tenant.industry IS '所属行业';
COMMENT ON COLUMN auth_tenant.description IS '租户简介';
COMMENT ON COLUMN auth_tenant.locale IS '默认语言';
COMMENT ON COLUMN auth_tenant.timezone IS '默认时区';
COMMENT ON COLUMN auth_tenant.branding_json IS '登录页品牌配置 JSON';
COMMENT ON COLUMN auth_tenant.settings_json IS '租户设置 JSON';
COMMENT ON COLUMN auth_tenant.provision_attempt IS '开通尝试次数';
COMMENT ON COLUMN auth_tenant.provision_input_json IS '开通输入快照 JSON';
COMMENT ON COLUMN auth_tenant.create_time IS '创建时间';
COMMENT ON COLUMN auth_tenant.update_time IS '更新时间';
CREATE TABLE IF NOT EXISTS auth_tenant_domain (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    domain VARCHAR(255) NOT NULL,
    primary_domain BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    verified_at TIMESTAMP,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_tenant_domain ON auth_tenant_domain (domain);
CREATE INDEX IF NOT EXISTS idx_tenant_domain_tenant ON auth_tenant_domain (tenant_id);


COMMENT ON TABLE auth_tenant_domain IS '租户域名表';
COMMENT ON COLUMN auth_tenant_domain.id IS '主键，UUID v7';
COMMENT ON COLUMN auth_tenant_domain.tenant_id IS '租户ID';
COMMENT ON COLUMN auth_tenant_domain.domain IS '租户子域名（小写）';
COMMENT ON COLUMN auth_tenant_domain.primary_domain IS '是否主域名';
COMMENT ON COLUMN auth_tenant_domain.status IS '状态：ACTIVE/DISABLED';
COMMENT ON COLUMN auth_tenant_domain.verified_at IS '验证时间';
COMMENT ON COLUMN auth_tenant_domain.create_time IS '创建时间';
COMMENT ON COLUMN auth_tenant_domain.update_time IS '更新时间';
CREATE TABLE IF NOT EXISTS auth_person (
    id CHAR(32) PRIMARY KEY,
    username VARCHAR(64) NOT NULL,
    display_name VARCHAR(100),
    email VARCHAR(254),
    phone VARCHAR(16),
    email_verified_at TIMESTAMP,
    phone_verified_at TIMESTAMP,
    password VARCHAR(100),
    credentials_activated BOOLEAN NOT NULL DEFAULT FALSE,
    credentials_version BIGINT NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    platform_admin BOOLEAN NOT NULL DEFAULT FALSE,
    last_login_time TIMESTAMP,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_person_username ON auth_person (username);
CREATE UNIQUE INDEX IF NOT EXISTS uk_person_email ON auth_person (email);
CREATE UNIQUE INDEX IF NOT EXISTS uk_person_phone ON auth_person (phone);


COMMENT ON TABLE auth_person IS '平台账号表';
COMMENT ON COLUMN auth_person.id IS '主键，UUID v7';
COMMENT ON COLUMN auth_person.username IS '全局唯一用户名（小写）';
COMMENT ON COLUMN auth_person.display_name IS '展示名';
COMMENT ON COLUMN auth_person.email IS '全局邮箱规范化值（trim + lowercase）';
COMMENT ON COLUMN auth_person.phone IS '全局手机号规范化值（E.164）';
COMMENT ON COLUMN auth_person.email_verified_at IS '邮箱验证时间';
COMMENT ON COLUMN auth_person.phone_verified_at IS '手机号验证时间';
COMMENT ON COLUMN auth_person.password IS '密码（BCrypt 单向哈希）';
COMMENT ON COLUMN auth_person.credentials_activated IS '全局凭证是否已激活，独立于账号状态';
COMMENT ON COLUMN auth_person.credentials_version IS '全局凭证版本，用于判定会话是否仍有效';
COMMENT ON COLUMN auth_person.status IS '状态：ACTIVE/DISABLED/LOCKED';
COMMENT ON COLUMN auth_person.platform_admin IS '是否平台管理员';
COMMENT ON COLUMN auth_person.last_login_time IS '最后登录时间';
COMMENT ON COLUMN auth_person.create_time IS '创建时间';
COMMENT ON COLUMN auth_person.update_time IS '更新时间';
CREATE TABLE IF NOT EXISTS auth_person_user (
    id CHAR(32) PRIMARY KEY,
    person_id CHAR(32) NOT NULL,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    user_id CHAR(32) NOT NULL,
    link_status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    link_source VARCHAR(20) NOT NULL,
    bootstrap_invitation_id CHAR(32),
    verified_at TIMESTAMP,
    revoked_at TIMESTAMP,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_person_tenant ON auth_person_user (person_id, tenant_id);
CREATE UNIQUE INDEX IF NOT EXISTS uk_person_user_tenant_user ON auth_person_user (tenant_id, user_id);
CREATE INDEX IF NOT EXISTS idx_person_user_person ON auth_person_user (person_id);
CREATE INDEX IF NOT EXISTS idx_person_user_tenant_status ON auth_person_user (tenant_id, link_status);


COMMENT ON TABLE auth_person_user IS '平台账号-租户账号关联表';
COMMENT ON COLUMN auth_person_user.id IS '主键，UUID v7';
COMMENT ON COLUMN auth_person_user.person_id IS '平台账号ID';
COMMENT ON COLUMN auth_person_user.tenant_id IS '租户ID';
COMMENT ON COLUMN auth_person_user.user_id IS '租户用户ID';
COMMENT ON COLUMN auth_person_user.link_status IS '关联状态：PENDING/ACTIVE/REVOKED';
COMMENT ON COLUMN auth_person_user.link_source IS '关联来源：INVITE/FIRST_LOGIN/BIND_EXISTING/ADMIN/OAUTH2/CLAIM/TENANT_BOOTSTRAP';
COMMENT ON COLUMN auth_person_user.bootstrap_invitation_id IS '受控租户首管邀请 ID';
COMMENT ON COLUMN auth_person_user.verified_at IS '确认时间';
COMMENT ON COLUMN auth_person_user.revoked_at IS '撤销时间';
COMMENT ON COLUMN auth_person_user.create_time IS '创建时间';
COMMENT ON COLUMN auth_person_user.update_time IS '更新时间';
CREATE TABLE IF NOT EXISTS auth_oauth2_provider (
    id CHAR(32) PRIMARY KEY,
    code VARCHAR(50) NOT NULL,
    name VARCHAR(100) NOT NULL,
    protocol VARCHAR(20) NOT NULL,
    supports_channels VARCHAR(100),
    tenant_configurable BOOLEAN NOT NULL DEFAULT FALSE,
    allowed_endpoints TEXT,
    icon_url VARCHAR(500),
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_oauth2_provider_code ON auth_oauth2_provider (code);


COMMENT ON TABLE auth_oauth2_provider IS 'OAuth2提供商全局目录';
COMMENT ON COLUMN auth_oauth2_provider.id IS '主键，UUID v7';
COMMENT ON COLUMN auth_oauth2_provider.code IS '提供商编码';
COMMENT ON COLUMN auth_oauth2_provider.name IS '提供商名称';
COMMENT ON COLUMN auth_oauth2_provider.protocol IS '协议：OAUTH2/OIDC/WECHAT';
COMMENT ON COLUMN auth_oauth2_provider.supports_channels IS '支持的渠道，逗号分隔';
COMMENT ON COLUMN auth_oauth2_provider.tenant_configurable IS '是否允许租户配置';
COMMENT ON COLUMN auth_oauth2_provider.allowed_endpoints IS '允许的端点 JSON';
COMMENT ON COLUMN auth_oauth2_provider.icon_url IS '图标地址';
COMMENT ON COLUMN auth_oauth2_provider.status IS '状态：ACTIVE/DISABLED';
COMMENT ON COLUMN auth_oauth2_provider.create_time IS '创建时间';
COMMENT ON COLUMN auth_oauth2_provider.update_time IS '更新时间';
CREATE TABLE IF NOT EXISTS auth_tenant_oauth2_provider (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    provider_id CHAR(32) NOT NULL,
    channel VARCHAR(20) NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    self_registration_allowed BOOLEAN NOT NULL DEFAULT FALSE,
    client_id VARCHAR(200),
    client_secret_cipher TEXT,
    redirect_uri VARCHAR(500),
    frontend_callback_uri VARCHAR(500),
    frontend_callback_allowlist TEXT,
    authorize_url VARCHAR(500),
    token_url VARCHAR(500),
    userinfo_url VARCHAR(500),
    scope VARCHAR(500),
    config_json TEXT,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_tenant_oauth2_provider ON auth_tenant_oauth2_provider (tenant_id, provider_id, channel);
CREATE INDEX IF NOT EXISTS idx_tenant_oauth2_tenant ON auth_tenant_oauth2_provider (tenant_id);


COMMENT ON TABLE auth_tenant_oauth2_provider IS '租户OAuth2提供商配置';
COMMENT ON COLUMN auth_tenant_oauth2_provider.id IS '主键，UUID v7';
COMMENT ON COLUMN auth_tenant_oauth2_provider.tenant_id IS '租户ID';
COMMENT ON COLUMN auth_tenant_oauth2_provider.provider_id IS '提供商ID';
COMMENT ON COLUMN auth_tenant_oauth2_provider.channel IS '渠道：WEB/MINI/APP';
COMMENT ON COLUMN auth_tenant_oauth2_provider.enabled IS '是否启用';
COMMENT ON COLUMN auth_tenant_oauth2_provider.self_registration_allowed IS '是否允许企业 OAuth2 自助注册';
COMMENT ON COLUMN auth_tenant_oauth2_provider.client_id IS 'Client ID';
COMMENT ON COLUMN auth_tenant_oauth2_provider.client_secret_cipher IS 'Client Secret 密文（只写不读）';
COMMENT ON COLUMN auth_tenant_oauth2_provider.redirect_uri IS '回调地址';
COMMENT ON COLUMN auth_tenant_oauth2_provider.frontend_callback_uri IS '前端回调地址';
COMMENT ON COLUMN auth_tenant_oauth2_provider.frontend_callback_allowlist IS '前端回调白名单 JSON';
COMMENT ON COLUMN auth_tenant_oauth2_provider.authorize_url IS '授权端点';
COMMENT ON COLUMN auth_tenant_oauth2_provider.token_url IS '令牌端点';
COMMENT ON COLUMN auth_tenant_oauth2_provider.userinfo_url IS '用户信息端点';
COMMENT ON COLUMN auth_tenant_oauth2_provider.scope IS 'Scope';
COMMENT ON COLUMN auth_tenant_oauth2_provider.config_json IS '扩展配置 JSON';
COMMENT ON COLUMN auth_tenant_oauth2_provider.create_time IS '创建时间';
COMMENT ON COLUMN auth_tenant_oauth2_provider.update_time IS '更新时间';
CREATE TABLE IF NOT EXISTS auth_tenant_invitation (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    email VARCHAR(100),
    phone VARCHAR(32),
    role_id CHAR(32),
    org_id CHAR(32),
    token_hash VARCHAR(128) NOT NULL,
    code_hash VARCHAR(128),
    bootstrap_invitation BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    expires_at TIMESTAMP NOT NULL,
    max_uses INT NOT NULL DEFAULT 1,
    used_count INT NOT NULL DEFAULT 0,
    accepted_at TIMESTAMP,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_tenant_invitation_token ON auth_tenant_invitation (token_hash);
CREATE UNIQUE INDEX IF NOT EXISTS uk_tenant_invitation_code_hash ON auth_tenant_invitation (code_hash);
CREATE INDEX IF NOT EXISTS idx_tenant_invitation_tenant ON auth_tenant_invitation (tenant_id, status);


-- ----------------------------------------------------------------------------
-- auth-core / user
-- Tables: auth_user
-- ----------------------------------------------------------------------------

COMMENT ON TABLE auth_tenant_invitation IS '租户邀请表';
COMMENT ON COLUMN auth_tenant_invitation.id IS '主键，UUID v7';
COMMENT ON COLUMN auth_tenant_invitation.tenant_id IS '租户ID';
COMMENT ON COLUMN auth_tenant_invitation.email IS '受邀邮箱';
COMMENT ON COLUMN auth_tenant_invitation.phone IS '受邀手机号';
COMMENT ON COLUMN auth_tenant_invitation.role_id IS '预分配角色ID';
COMMENT ON COLUMN auth_tenant_invitation.org_id IS '预分配组织ID';
COMMENT ON COLUMN auth_tenant_invitation.token_hash IS '邀请令牌哈希';
COMMENT ON COLUMN auth_tenant_invitation.code_hash IS '8位邀请码SHA-256';
COMMENT ON COLUMN auth_tenant_invitation.bootstrap_invitation IS '是否受控租户首管引导邀请';
COMMENT ON COLUMN auth_tenant_invitation.status IS '状态：PENDING/ACCEPTED/REVOKED/EXPIRED';
COMMENT ON COLUMN auth_tenant_invitation.expires_at IS '过期时间';
COMMENT ON COLUMN auth_tenant_invitation.max_uses IS '成功加入次数上限';
COMMENT ON COLUMN auth_tenant_invitation.used_count IS '成功加入次数';
COMMENT ON COLUMN auth_tenant_invitation.accepted_at IS '接受时间';
COMMENT ON COLUMN auth_tenant_invitation.create_time IS '创建时间';
COMMENT ON COLUMN auth_tenant_invitation.update_time IS '更新时间';

CREATE TABLE IF NOT EXISTS auth_recipient_scheme (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    scheme_name VARCHAR(100) NOT NULL,
    remark VARCHAR(255),
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_recipient_scheme_name ON auth_recipient_scheme (tenant_id, scheme_name);
COMMENT ON TABLE auth_recipient_scheme IS '选人方案表';

CREATE TABLE IF NOT EXISTS auth_recipient_scheme_rule (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    scheme_id CHAR(32) NOT NULL,
    rule_type VARCHAR(16) NOT NULL,
    rule_id CHAR(32) NOT NULL,
    is_include_descendants BOOLEAN,
    sort INT NOT NULL DEFAULT 0,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_recipient_scheme_rule_scheme ON auth_recipient_scheme_rule (tenant_id, scheme_id, sort, id);
CREATE INDEX IF NOT EXISTS idx_recipient_scheme_rule_source ON auth_recipient_scheme_rule (tenant_id, rule_type, rule_id);
COMMENT ON TABLE auth_recipient_scheme_rule IS '选人方案规则表';

CREATE TABLE IF NOT EXISTS auth_user (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    employee_no VARCHAR(50),
    nickname VARCHAR(50),
    avatar VARCHAR(500),
    email VARCHAR(50),
    phone VARCHAR(50),
    status SMALLINT NOT NULL DEFAULT 1,
    permission_updated_at BIGINT,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_user_phone ON auth_user (tenant_id, phone);
CREATE UNIQUE INDEX IF NOT EXISTS uk_user_email ON auth_user (tenant_id, email);
CREATE UNIQUE INDEX IF NOT EXISTS uk_user_employee_no ON auth_user (tenant_id, employee_no);
CREATE INDEX IF NOT EXISTS idx_user_status ON auth_user (tenant_id, status);

COMMENT ON TABLE auth_user IS '用户表';
COMMENT ON COLUMN auth_user.id IS '主键，UUID v7';
COMMENT ON COLUMN auth_user.employee_no IS '工号，租户内唯一';
COMMENT ON COLUMN auth_user.nickname IS '昵称';
COMMENT ON COLUMN auth_user.avatar IS '头像URL';
COMMENT ON COLUMN auth_user.email IS '邮箱';
COMMENT ON COLUMN auth_user.phone IS '手机号';
COMMENT ON COLUMN auth_user.status IS '状态：0禁用 1启用';
COMMENT ON COLUMN auth_user.permission_updated_at IS '权限更新时间戳(epoch毫秒), 用于判断权限新鲜度';
COMMENT ON COLUMN auth_user.create_time IS '创建时间';
COMMENT ON COLUMN auth_user.update_time IS '更新时间';

-- ----------------------------------------------------------------------------
-- auth-core / role
-- Tables: auth_role
-- ----------------------------------------------------------------------------

COMMENT ON COLUMN auth_user.tenant_id IS '租户ID';
CREATE TABLE IF NOT EXISTS auth_role (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    code VARCHAR(50) NOT NULL,
    name VARCHAR(50) NOT NULL,
    description VARCHAR(200),
    status SMALLINT NOT NULL DEFAULT 1,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_role_code ON auth_role (tenant_id, code);
CREATE INDEX IF NOT EXISTS idx_role_status ON auth_role (tenant_id, status);

COMMENT ON TABLE auth_role IS '角色表';
COMMENT ON COLUMN auth_role.id IS '主键，UUID v7';
COMMENT ON COLUMN auth_role.code IS '角色编码，唯一';
COMMENT ON COLUMN auth_role.name IS '角色名称';
COMMENT ON COLUMN auth_role.description IS '描述';
COMMENT ON COLUMN auth_role.status IS '状态：0禁用 1启用';
COMMENT ON COLUMN auth_role.create_time IS '创建时间';
COMMENT ON COLUMN auth_role.update_time IS '更新时间';

-- ----------------------------------------------------------------------------
-- auth-core / organization
-- Tables: auth_org, auth_user_org
-- ----------------------------------------------------------------------------

COMMENT ON COLUMN auth_role.tenant_id IS '租户ID';
CREATE TABLE IF NOT EXISTS auth_org (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    name VARCHAR(100) NOT NULL,
    parent_id CHAR(32),
    path VARCHAR(500),
    sort INT NOT NULL DEFAULT 0,
    code VARCHAR(50) NOT NULL,
    type VARCHAR(32) NOT NULL,
    status SMALLINT NOT NULL DEFAULT 1,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_org_code ON auth_org (tenant_id, code);
CREATE INDEX IF NOT EXISTS idx_org_status ON auth_org (tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_org_parent_id ON auth_org (tenant_id, parent_id);

COMMENT ON TABLE auth_org IS '组织表';
COMMENT ON COLUMN auth_org.id IS '主键，UUID v7';
COMMENT ON COLUMN auth_org.name IS '组织名称';
COMMENT ON COLUMN auth_org.parent_id IS '父组织ID，NULL为根节点';
COMMENT ON COLUMN auth_org.path IS '层级路径';
COMMENT ON COLUMN auth_org.sort IS '排序，越大越靠前';
COMMENT ON COLUMN auth_org.code IS '组织编码，唯一';
COMMENT ON COLUMN auth_org.type IS '类型：COMPANY公司 DEPARTMENT部门 TEAM小组';
COMMENT ON COLUMN auth_org.status IS '状态：0禁用 1启用';
COMMENT ON COLUMN auth_org.create_time IS '创建时间';
COMMENT ON COLUMN auth_org.update_time IS '更新时间';


COMMENT ON COLUMN auth_org.tenant_id IS '租户ID';
CREATE TABLE IF NOT EXISTS auth_user_org (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    user_id CHAR(32) NOT NULL,
    org_id CHAR(32) NOT NULL,
    is_main_org BOOLEAN NOT NULL DEFAULT FALSE,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_user_org ON auth_user_org (tenant_id, user_id, org_id);
CREATE INDEX IF NOT EXISTS idx_user_org_user_id ON auth_user_org (tenant_id, user_id);
CREATE INDEX IF NOT EXISTS idx_user_org_org_id ON auth_user_org (tenant_id, org_id);

COMMENT ON TABLE auth_user_org IS '用户-组织关联表';
COMMENT ON COLUMN auth_user_org.id IS '主键，UUID v7';
COMMENT ON COLUMN auth_user_org.user_id IS '用户ID';
COMMENT ON COLUMN auth_user_org.org_id IS '组织ID';
COMMENT ON COLUMN auth_user_org.is_main_org IS '是否主组织：0否 1是';
COMMENT ON COLUMN auth_user_org.create_time IS '创建时间';
COMMENT ON COLUMN auth_user_org.update_time IS '更新时间';

-- ----------------------------------------------------------------------------
-- auth-core / user-role relation
-- Tables: auth_user_role
-- ----------------------------------------------------------------------------

COMMENT ON COLUMN auth_user_org.tenant_id IS '租户ID';
CREATE TABLE IF NOT EXISTS auth_user_role (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    user_id CHAR(32) NOT NULL,
    role_id CHAR(32) NOT NULL,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_user_role ON auth_user_role (tenant_id, user_id, role_id);
CREATE INDEX IF NOT EXISTS idx_user_role_user_id ON auth_user_role (tenant_id, user_id);
CREATE INDEX IF NOT EXISTS idx_user_role_role_id ON auth_user_role (tenant_id, role_id);

COMMENT ON TABLE auth_user_role IS '用户-角色关联表';
COMMENT ON COLUMN auth_user_role.id IS '主键，UUID v7';
COMMENT ON COLUMN auth_user_role.user_id IS '用户ID';
COMMENT ON COLUMN auth_user_role.role_id IS '角色ID';
COMMENT ON COLUMN auth_user_role.create_time IS '创建时间';
COMMENT ON COLUMN auth_user_role.update_time IS '更新时间';

-- ----------------------------------------------------------------------------
-- auth-core / resource
-- Tables: auth_menu, auth_button
-- ----------------------------------------------------------------------------

COMMENT ON COLUMN auth_user_role.tenant_id IS '租户ID';
CREATE TABLE IF NOT EXISTS auth_menu (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    name VARCHAR(100) NOT NULL,
    i18n_key VARCHAR(150),
    parent_id CHAR(32),
    path VARCHAR(200),
    sort INT NOT NULL DEFAULT 0,
    code VARCHAR(100) NOT NULL,
    icon VARCHAR(50),
    component VARCHAR(200),
    type VARCHAR(100) NOT NULL DEFAULT 'MENU',
    status SMALLINT NOT NULL DEFAULT 1,
    hidden BOOLEAN NOT NULL DEFAULT FALSE,
    external_url VARCHAR(500),
    visible_in_breadcrumb BOOLEAN NOT NULL DEFAULT TRUE,
    visible_in_tab BOOLEAN NOT NULL DEFAULT TRUE,
    active_menu_path VARCHAR(200),
    remark VARCHAR(500),
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_menu_code ON auth_menu (tenant_id, code);
CREATE INDEX IF NOT EXISTS idx_menu_status ON auth_menu (tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_menu_parent_id ON auth_menu (tenant_id, parent_id);

COMMENT ON TABLE auth_menu IS '菜单表';
COMMENT ON COLUMN auth_menu.id IS '主键，UUID v7';
COMMENT ON COLUMN auth_menu.tenant_id IS '租户ID';
COMMENT ON COLUMN auth_menu.name IS '菜单名称';
COMMENT ON COLUMN auth_menu.i18n_key IS '前端词条 key，如 layout.menu.userManagement；为空时前端用 name 渲染';
COMMENT ON COLUMN auth_menu.parent_id IS '父菜单ID，NULL为根节点';
COMMENT ON COLUMN auth_menu.path IS '路由路径';
COMMENT ON COLUMN auth_menu.sort IS '排序号';
COMMENT ON COLUMN auth_menu.code IS '菜单编码，租户内唯一';
COMMENT ON COLUMN auth_menu.icon IS '图标';
COMMENT ON COLUMN auth_menu.component IS '前端组件路径';
COMMENT ON COLUMN auth_menu.type IS '类型：目录、菜单、内嵌、外链';
COMMENT ON COLUMN auth_menu.status IS '状态：0禁用 1启用';
COMMENT ON COLUMN auth_menu.hidden IS '是否隐藏：0否 1是';
COMMENT ON COLUMN auth_menu.external_url IS '外链地址';
COMMENT ON COLUMN auth_menu.visible_in_breadcrumb IS '是否显示在面包屑：0否 1是';
COMMENT ON COLUMN auth_menu.visible_in_tab IS '是否显示在标签页：0否 1是';
COMMENT ON COLUMN auth_menu.active_menu_path IS '激活菜单路径';
COMMENT ON COLUMN auth_menu.remark IS '备注';
COMMENT ON COLUMN auth_menu.create_time IS '创建时间';
COMMENT ON COLUMN auth_menu.update_time IS '更新时间';

CREATE TABLE IF NOT EXISTS auth_button (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    menu_id CHAR(32) NOT NULL,
    code VARCHAR(100) NOT NULL,
    name VARCHAR(100) NOT NULL,
    i18n_key VARCHAR(150),
    type VARCHAR(20),
    sort INT NOT NULL DEFAULT 0,
    status SMALLINT NOT NULL DEFAULT 1,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_button_code ON auth_button (tenant_id, code);
CREATE INDEX IF NOT EXISTS idx_button_status ON auth_button (tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_button_menu_id ON auth_button (tenant_id, menu_id);

COMMENT ON TABLE auth_button IS '按钮表';
COMMENT ON COLUMN auth_button.id IS '主键，UUID v7';
COMMENT ON COLUMN auth_button.tenant_id IS '租户ID';
COMMENT ON COLUMN auth_button.menu_id IS '所属菜单ID';
COMMENT ON COLUMN auth_button.code IS '按钮编码，租户内唯一';
COMMENT ON COLUMN auth_button.name IS '按钮名称';
COMMENT ON COLUMN auth_button.i18n_key IS '前端词条 key，如 layout.menu.userAdd；为空时前端用 name 渲染';
COMMENT ON COLUMN auth_button.type IS '按钮类型：add/edit/delete/export等';
COMMENT ON COLUMN auth_button.sort IS '排序号';
COMMENT ON COLUMN auth_button.status IS '状态：0禁用 1启用';
COMMENT ON COLUMN auth_button.create_time IS '创建时间';
COMMENT ON COLUMN auth_button.update_time IS '更新时间';

CREATE TABLE IF NOT EXISTS auth_api (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    code VARCHAR(100) NOT NULL,
    name VARCHAR(100) NOT NULL,
    module VARCHAR(50),
    sort INT NOT NULL DEFAULT 0,
    remark VARCHAR(500),
    status SMALLINT NOT NULL DEFAULT 1,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_api_code ON auth_api (tenant_id, code);
CREATE INDEX IF NOT EXISTS idx_api_module ON auth_api (tenant_id, module);
CREATE INDEX IF NOT EXISTS idx_api_status ON auth_api (tenant_id, status);

COMMENT ON TABLE auth_api IS '接口权限表';
COMMENT ON COLUMN auth_api.id IS '主键，UUID v7';
COMMENT ON COLUMN auth_api.tenant_id IS '租户ID';
COMMENT ON COLUMN auth_api.code IS '接口权限编码，租户内唯一';
COMMENT ON COLUMN auth_api.name IS '接口权限名称';
COMMENT ON COLUMN auth_api.module IS '所属模块编码，取值来自字典 param_module';
COMMENT ON COLUMN auth_api.sort IS '排序号';
COMMENT ON COLUMN auth_api.remark IS '备注：用途、影响范围';
COMMENT ON COLUMN auth_api.status IS '状态：0禁用 1启用';
COMMENT ON COLUMN auth_api.create_time IS '创建时间';
COMMENT ON COLUMN auth_api.update_time IS '更新时间';

-- ----------------------------------------------------------------------------
-- auth-core / permission
-- Tables: auth_permission
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auth_permission (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    subject_type VARCHAR(20) NOT NULL,
    subject_id CHAR(32) NOT NULL,
    resource_type VARCHAR(20) NOT NULL,
    resource_id CHAR(32) NOT NULL,
    effect VARCHAR(100) NOT NULL DEFAULT 'Allow',
    scope VARCHAR(100) NOT NULL DEFAULT 'ALL',
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_permission ON auth_permission (tenant_id, subject_type, subject_id, resource_type, resource_id);
CREATE INDEX IF NOT EXISTS idx_permission_subject ON auth_permission (tenant_id, subject_type, subject_id);
CREATE INDEX IF NOT EXISTS idx_permission_resource ON auth_permission (tenant_id, resource_type, resource_id);
CREATE INDEX IF NOT EXISTS idx_permission_effect ON auth_permission (tenant_id, effect);

COMMENT ON TABLE auth_permission IS '权限表';
COMMENT ON COLUMN auth_permission.id IS '主键，UUID v7';
COMMENT ON COLUMN auth_permission.subject_type IS '主体类型：USER/ROLE/ORG';
COMMENT ON COLUMN auth_permission.subject_id IS '主体ID';
COMMENT ON COLUMN auth_permission.resource_type IS '资源类型：MENU/BUTTON';
COMMENT ON COLUMN auth_permission.resource_id IS '资源ID';
COMMENT ON COLUMN auth_permission.effect IS '效果：Allow（授权）或 Deny（拒绝）';
COMMENT ON COLUMN auth_permission.scope IS '权限范围，默认ALL';
COMMENT ON COLUMN auth_permission.create_time IS '创建时间';
COMMENT ON COLUMN auth_permission.update_time IS '更新时间';


COMMENT ON COLUMN auth_permission.tenant_id IS '租户ID';
CREATE TABLE IF NOT EXISTS auth_data_scope (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    subject_type VARCHAR(20) NOT NULL,
    subject_id CHAR(32) NOT NULL,
    resource_type VARCHAR(50) NOT NULL,
    data_scope VARCHAR(50) NOT NULL DEFAULT 'SELF',
    scope_value TEXT,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_data_scope_subject_resource ON auth_data_scope (tenant_id, subject_type, subject_id, resource_type);
CREATE INDEX IF NOT EXISTS idx_data_scope_subject ON auth_data_scope (tenant_id, subject_type, subject_id);
CREATE INDEX IF NOT EXISTS idx_data_scope_resource ON auth_data_scope (tenant_id, resource_type);
CREATE INDEX IF NOT EXISTS idx_data_scope_value ON auth_data_scope (tenant_id, data_scope);

COMMENT ON TABLE auth_data_scope IS '数据范围表';
COMMENT ON COLUMN auth_data_scope.id IS '主键，UUID v7';
COMMENT ON COLUMN auth_data_scope.subject_type IS '主体类型：USER/ROLE/ORG';
COMMENT ON COLUMN auth_data_scope.subject_id IS '主体ID';
COMMENT ON COLUMN auth_data_scope.resource_type IS '业务资源类型：ORDER/CUSTOMER/CONTRACT等';
COMMENT ON COLUMN auth_data_scope.data_scope IS '数据范围：SELF/DEPT/DEPT_AND_CHILDREN/ALL/CUSTOM_DEPT，默认SELF';
COMMENT ON COLUMN auth_data_scope.scope_value IS '数据范围扩展值，CUSTOM_DEPT 时存储英文逗号分隔的组织ID列表';
COMMENT ON COLUMN auth_data_scope.create_time IS '创建时间';
COMMENT ON COLUMN auth_data_scope.update_time IS '更新时间';

-- ----------------------------------------------------------------------------
-- auth-core / oauth2
-- Tables: auth_oauth2_account
-- ----------------------------------------------------------------------------

COMMENT ON COLUMN auth_data_scope.tenant_id IS '租户ID';
CREATE TABLE IF NOT EXISTS auth_oauth2_account (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    provider_config_id CHAR(32) NOT NULL CHECK (provider_config_id <> ''),
    namespace_type VARCHAR(32) COLLATE "C" NOT NULL CHECK (namespace_type <> ''),
    namespace_id VARCHAR(255) COLLATE "C" NOT NULL CHECK (namespace_id <> ''),
    external_subject VARCHAR(255) COLLATE "C" NOT NULL CHECK (external_subject <> ''),
    user_id CHAR(32) NOT NULL,
    provider_id VARCHAR(50) NOT NULL,
    provider_user_id VARCHAR(100),
    provider_attributes TEXT,
    linked_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    revoked_at TIMESTAMP,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_oauth2_external ON auth_oauth2_account (tenant_id, provider_config_id, namespace_type, namespace_id, external_subject);
CREATE INDEX IF NOT EXISTS idx_oauth2_account_user_id ON auth_oauth2_account (tenant_id, user_id);
CREATE INDEX IF NOT EXISTS idx_oauth2_account_provider_config ON auth_oauth2_account (provider_config_id);

COMMENT ON TABLE auth_oauth2_account IS 'OAuth2账户表';
COMMENT ON COLUMN auth_oauth2_account.provider_config_id IS '租户 OAuth2 配置 ID';
COMMENT ON COLUMN auth_oauth2_account.namespace_type IS '外部身份命名空间类型';
COMMENT ON COLUMN auth_oauth2_account.namespace_id IS 'appId/issuer/可信来源';
COMMENT ON COLUMN auth_oauth2_account.external_subject IS 'openid/sub/GitHub user id，按原值精确比较';
COMMENT ON COLUMN auth_oauth2_account.id IS '主键，UUID v7';
COMMENT ON COLUMN auth_oauth2_account.user_id IS '用户ID';
COMMENT ON COLUMN auth_oauth2_account.provider_id IS '提供商ID';
COMMENT ON COLUMN auth_oauth2_account.provider_user_id IS '旧版提供商用户ID，新绑定仅写 external_subject';
COMMENT ON COLUMN auth_oauth2_account.provider_attributes IS '提供商返回的用户属性(JSON)';
COMMENT ON COLUMN auth_oauth2_account.linked_at IS '绑定时间';
COMMENT ON COLUMN auth_oauth2_account.revoked_at IS '撤销时间；撤销时保留身份键和关联用户';
COMMENT ON COLUMN auth_oauth2_account.create_time IS '创建时间';
COMMENT ON COLUMN auth_oauth2_account.update_time IS '更新时间';

-- ----------------------------------------------------------------------------
-- auth-core / login-record
-- Tables: auth_login_record
-- ----------------------------------------------------------------------------

COMMENT ON COLUMN auth_oauth2_account.tenant_id IS '租户ID';
CREATE TABLE IF NOT EXISTS auth_login_record (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    person_id CHAR(32) DEFAULT NULL,
    user_id CHAR(32) DEFAULT NULL,
    login_account VARCHAR(100) NOT NULL,
    login_type VARCHAR(20) NOT NULL,
    login_result VARCHAR(20) NOT NULL,
    is_success BOOLEAN NOT NULL DEFAULT FALSE,
    login_ip VARCHAR(50) DEFAULT NULL,
    user_agent VARCHAR(500) DEFAULT NULL,
    client_type VARCHAR(20) DEFAULT NULL,
    client_type_source VARCHAR(20) DEFAULT NULL,
    device_info VARCHAR(500) DEFAULT NULL,
    oauth_provider VARCHAR(50) DEFAULT NULL,
    fail_reason VARCHAR(200) DEFAULT NULL,
    login_time TIMESTAMP NOT NULL,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_login_record_user_id ON auth_login_record (tenant_id, user_id);
CREATE INDEX IF NOT EXISTS idx_login_record_login_time ON auth_login_record (tenant_id, login_time);
CREATE INDEX IF NOT EXISTS idx_login_record_client_type ON auth_login_record (tenant_id, client_type);

COMMENT ON TABLE auth_login_record IS '用户登录记录表';
COMMENT ON COLUMN auth_login_record.id IS '主键，UUID v7';
COMMENT ON COLUMN auth_login_record.user_id IS '用户ID';
COMMENT ON COLUMN auth_login_record.login_account IS '登录账号（用户名/手机/邮箱/OAuth2标识）';
COMMENT ON COLUMN auth_login_record.login_type IS '登录类型：PASSWORD/PHONE/EMAIL/OAUTH2';
COMMENT ON COLUMN auth_login_record.login_result IS '登录结果：SUCCESS/FAILED';
COMMENT ON COLUMN auth_login_record.is_success IS '是否成功：false 失败 true 成功';
COMMENT ON COLUMN auth_login_record.login_ip IS '登录IP地址';
COMMENT ON COLUMN auth_login_record.user_agent IS '原始User-Agent字符串';
COMMENT ON COLUMN auth_login_record.client_type IS '客户端端类型：WEB/H5/MP_WEIXIN/MP_ALIPAY/APP/API/UNKNOWN';
COMMENT ON COLUMN auth_login_record.client_type_source IS '端类型判定来源：HEADER/USER_AGENT/DEFAULT';
COMMENT ON COLUMN auth_login_record.device_info IS '设备信息（解析后的浏览器/操作系统）';
COMMENT ON COLUMN auth_login_record.oauth_provider IS 'OAuth2提供商ID（仅OAuth2登录）';
COMMENT ON COLUMN auth_login_record.fail_reason IS '失败原因（仅失败记录）';
COMMENT ON COLUMN auth_login_record.login_time IS '登录时间';
COMMENT ON COLUMN auth_login_record.create_time IS '创建时间';
COMMENT ON COLUMN auth_login_record.update_time IS '更新时间';

COMMENT ON COLUMN auth_login_record.tenant_id IS '租户ID';
COMMENT ON COLUMN auth_login_record.person_id IS '平台账号ID';

-- ============================================================================
-- Module: dict
-- Source: dict/01-dict-schema-mysql.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS sys_dict_type (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    code VARCHAR(100) NOT NULL,
    name VARCHAR(100) NOT NULL,
    remark VARCHAR(255),
    platform_type_id CHAR(32),
    is_builtin BOOLEAN NOT NULL DEFAULT FALSE,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_dict_type_code ON sys_dict_type (tenant_id, code);
CREATE UNIQUE INDEX IF NOT EXISTS uk_dict_type_platform ON sys_dict_type (tenant_id, platform_type_id) WHERE platform_type_id IS NOT NULL;

COMMENT ON TABLE sys_dict_type IS '字典类型表';
COMMENT ON COLUMN sys_dict_type.id IS '主键，UUID v7';
COMMENT ON COLUMN sys_dict_type.code IS '字典编码，唯一';
COMMENT ON COLUMN sys_dict_type.name IS '字典名称';
COMMENT ON COLUMN sys_dict_type.remark IS '备注';
COMMENT ON COLUMN sys_dict_type.create_time IS '创建时间';
COMMENT ON COLUMN sys_dict_type.update_time IS '更新时间';


COMMENT ON COLUMN sys_dict_type.tenant_id IS '租户ID';
CREATE TABLE IF NOT EXISTS sys_dict_item (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    dict_code VARCHAR(100) NOT NULL,
    name VARCHAR(100) NOT NULL,
    parent_id CHAR(32),
    path VARCHAR(500),
    item_value VARCHAR(255) NOT NULL,
    sort INT NOT NULL DEFAULT 0,
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    tag_color VARCHAR(50),
    remark VARCHAR(255),
    platform_item_id CHAR(32),
    is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_dict_item_value ON sys_dict_item (tenant_id, dict_code, item_value);
CREATE INDEX IF NOT EXISTS idx_dict_item_dict_code ON sys_dict_item (tenant_id, dict_code);
CREATE INDEX IF NOT EXISTS idx_dict_item_is_enabled ON sys_dict_item (tenant_id, is_enabled);
CREATE INDEX IF NOT EXISTS idx_dict_item_sort ON sys_dict_item (tenant_id, dict_code, sort);
CREATE INDEX IF NOT EXISTS idx_dict_item_parent_id ON sys_dict_item (tenant_id, parent_id);

COMMENT ON TABLE sys_dict_item IS '字典项表';
COMMENT ON COLUMN sys_dict_item.id IS '主键，UUID v7';
COMMENT ON COLUMN sys_dict_item.dict_code IS '所属字典编码';
COMMENT ON COLUMN sys_dict_item.name IS '字典项名称';
COMMENT ON COLUMN sys_dict_item.parent_id IS '父级字典项ID';
COMMENT ON COLUMN sys_dict_item.path IS '树路径';
COMMENT ON COLUMN sys_dict_item.item_value IS '字典项值';
COMMENT ON COLUMN sys_dict_item.sort IS '排序号';
COMMENT ON COLUMN sys_dict_item.is_enabled IS '是否启用';
COMMENT ON COLUMN sys_dict_item.tag_color IS '标签颜色';
COMMENT ON COLUMN sys_dict_item.remark IS '备注';
COMMENT ON COLUMN sys_dict_item.create_time IS '创建时间';
COMMENT ON COLUMN sys_dict_item.update_time IS '更新时间';

COMMENT ON COLUMN sys_dict_item.tenant_id IS '租户ID';

-- ============================================================================
-- Module: frontend
-- Source: frontend/01-frontend-schema-mysql.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS frontend_user_preference (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    user_id CHAR(32) NOT NULL,
    locale_tag VARCHAR(32),
    theme_code VARCHAR(64),
    navigation_layout_code VARCHAR(64),
    sidebar_layout_code VARCHAR(64),
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_frontend_preference_user ON frontend_user_preference (tenant_id, user_id);

COMMENT ON TABLE frontend_user_preference IS '前端用户偏好表';
COMMENT ON COLUMN frontend_user_preference.id IS '主键，UUID';
COMMENT ON COLUMN frontend_user_preference.user_id IS '用户ID';
COMMENT ON COLUMN frontend_user_preference.locale_tag IS '语言标签';
COMMENT ON COLUMN frontend_user_preference.theme_code IS '预设主题编码';
COMMENT ON COLUMN frontend_user_preference.navigation_layout_code IS '预设导航布局编码';
COMMENT ON COLUMN frontend_user_preference.sidebar_layout_code IS '预设侧边菜单布局编码';
COMMENT ON COLUMN frontend_user_preference.create_time IS '创建时间';
COMMENT ON COLUMN frontend_user_preference.update_time IS '更新时间';


COMMENT ON COLUMN frontend_user_preference.tenant_id IS '租户ID';
CREATE TABLE IF NOT EXISTS frontend_app_release (
    id CHAR(32) PRIMARY KEY,
    platform VARCHAR(16) NOT NULL,
    channel VARCHAR(32) NOT NULL,
    version_code INT NOT NULL,
    version_name VARCHAR(64) NOT NULL,
    min_supported_version_code INT,
    download_url VARCHAR(1000),
    release_notes VARCHAR(2000),
    release_status VARCHAR(16) NOT NULL DEFAULT 'DRAFT',
    published_at TIMESTAMP,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_app_release ON frontend_app_release (platform, channel, version_code);
CREATE INDEX IF NOT EXISTS idx_app_release_latest ON frontend_app_release (platform, channel, release_status, version_code);

COMMENT ON TABLE frontend_app_release IS '应用版本发布记录表';
COMMENT ON COLUMN frontend_app_release.id IS '主键，UUID';
COMMENT ON COLUMN frontend_app_release.platform IS '平台：IOS/ANDROID/OHOS/H5';
COMMENT ON COLUMN frontend_app_release.channel IS '分发渠道；客户端未传时取平台默认渠道';
COMMENT ON COLUMN frontend_app_release.version_code IS '整数构建号，比较用；不要用字符串版本号比较';
COMMENT ON COLUMN frontend_app_release.version_name IS '展示用版本号，如 1.4.1';
COMMENT ON COLUMN frontend_app_release.min_supported_version_code IS '最低可接受构建号，低于此值的客户端必须强制升级';
COMMENT ON COLUMN frontend_app_release.download_url IS '下载地址；声明了最低支持版本时必须提供';
COMMENT ON COLUMN frontend_app_release.release_notes IS '更新说明';
COMMENT ON COLUMN frontend_app_release.release_status IS '发布状态：DRAFT/PUBLISHED/WITHDRAWN，仅 PUBLISHED 参与"最新版本"计算';
COMMENT ON COLUMN frontend_app_release.published_at IS '发布时间';
COMMENT ON COLUMN frontend_app_release.create_time IS '创建时间';
COMMENT ON COLUMN frontend_app_release.update_time IS '更新时间';

-- 国际化消息覆写表：只存"差异"，基线词条随 jar 走；scope 分流前端界面文案与后端错误消息两条通道。
CREATE TABLE IF NOT EXISTS sys_i18n_message (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    scope VARCHAR(20) NOT NULL,
    message_key VARCHAR(150) NOT NULL,
    locale VARCHAR(20) NOT NULL,
    content TEXT NOT NULL,
    module_code VARCHAR(50),
    is_builtin BOOLEAN NOT NULL DEFAULT FALSE,
    remark VARCHAR(500),
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_i18n_message_scope_key_locale
    ON sys_i18n_message (tenant_id, scope, message_key, locale);
CREATE INDEX IF NOT EXISTS idx_i18n_message_scope_module
    ON sys_i18n_message (tenant_id, scope, module_code);

COMMENT ON TABLE sys_i18n_message IS '国际化消息覆写表';
COMMENT ON COLUMN sys_i18n_message.id IS '主键，UUID';
COMMENT ON COLUMN sys_i18n_message.tenant_id IS '租户ID';
COMMENT ON COLUMN sys_i18n_message.scope IS '作用域：FRONTEND-前端界面文案 / BACKEND-后端错误消息';
COMMENT ON COLUMN sys_i18n_message.message_key IS '消息Key：BACKEND 如 auth.10004；FRONTEND 如 layout.headerUser.logout';
COMMENT ON COLUMN sys_i18n_message.locale IS '语言标签，如 zh-CN';
COMMENT ON COLUMN sys_i18n_message.content IS '覆写文案；BACKEND 支持 {0} 占位符';
COMMENT ON COLUMN sys_i18n_message.module_code IS '所属模块：BACKEND 为后端模块名；FRONTEND 为前端 namespace';
COMMENT ON COLUMN sys_i18n_message.is_builtin IS '是否内建';
COMMENT ON COLUMN sys_i18n_message.remark IS '备注/变更说明';
COMMENT ON COLUMN sys_i18n_message.create_time IS '创建时间';
COMMENT ON COLUMN sys_i18n_message.update_time IS '更新时间';

-- ============================================================================
-- Module: notify
-- Source: notify/01-notify-schema-mysql.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS sys_notify_template (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    template_code VARCHAR(100) NOT NULL,
    template_name VARCHAR(100) NOT NULL,
    remark VARCHAR(500),
    category_code VARCHAR(32),
    platform_template_id VARCHAR(64),
    delivery_target_id VARCHAR(64),
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_notify_template_code ON sys_notify_template (tenant_id, template_code);
CREATE UNIQUE INDEX IF NOT EXISTS uk_notify_template_platform ON sys_notify_template (tenant_id, platform_template_id) WHERE platform_template_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_notify_template_category ON sys_notify_template (tenant_id, category_code);
CREATE INDEX IF NOT EXISTS idx_notify_template_delivery_target ON sys_notify_template (tenant_id, delivery_target_id);

COMMENT ON TABLE sys_notify_template IS '通知模板表';
COMMENT ON COLUMN sys_notify_template.id IS '主键';
COMMENT ON COLUMN sys_notify_template.template_code IS '模板编码';
COMMENT ON COLUMN sys_notify_template.template_name IS '模板名称';
COMMENT ON COLUMN sys_notify_template.remark IS '备注';
COMMENT ON COLUMN sys_notify_template.category_code IS '通知类别 code：SECURITY/TODO/BUSINESS/ANNOUNCEMENT/DEFAULT，空值归入 DEFAULT';
COMMENT ON COLUMN sys_notify_template.delivery_target_id IS '投递目标ID';
COMMENT ON COLUMN sys_notify_template.create_time IS '创建时间';
COMMENT ON COLUMN sys_notify_template.update_time IS '更新时间';


COMMENT ON COLUMN sys_notify_template.tenant_id IS '租户ID';
CREATE TABLE IF NOT EXISTS sys_notify_template_field (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    template_id VARCHAR(64) NOT NULL,
    field_code VARCHAR(100) NOT NULL,
    field_name VARCHAR(100) NOT NULL,
    is_required BOOLEAN NOT NULL DEFAULT FALSE,
    default_value VARCHAR(500),
    example_value VARCHAR(500),
    remark VARCHAR(500),
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_notify_template_field_code ON sys_notify_template_field (tenant_id, template_id, field_code);
ALTER TABLE sys_notify_template_field ADD COLUMN IF NOT EXISTS platform_field_id VARCHAR(64);
CREATE INDEX IF NOT EXISTS idx_notify_template_field_template ON sys_notify_template_field (tenant_id, template_id);

COMMENT ON TABLE sys_notify_template_field IS '通知模板自定义字段表';
COMMENT ON COLUMN sys_notify_template_field.id IS '主键';
COMMENT ON COLUMN sys_notify_template_field.template_id IS '通知模板ID';
COMMENT ON COLUMN sys_notify_template_field.field_code IS '字段编码';
COMMENT ON COLUMN sys_notify_template_field.field_name IS '字段名称';
COMMENT ON COLUMN sys_notify_template_field.is_required IS '是否必填';
COMMENT ON COLUMN sys_notify_template_field.default_value IS '默认值';
COMMENT ON COLUMN sys_notify_template_field.example_value IS '示例值';
COMMENT ON COLUMN sys_notify_template_field.remark IS '备注';
COMMENT ON COLUMN sys_notify_template_field.create_time IS '创建时间';
COMMENT ON COLUMN sys_notify_template_field.update_time IS '更新时间';


COMMENT ON COLUMN sys_notify_template_field.tenant_id IS '租户ID';
CREATE TABLE IF NOT EXISTS sys_notify_template_variant (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    template_id VARCHAR(64) NOT NULL,
    channel_type VARCHAR(32) NOT NULL,
    subject_template VARCHAR(255),
    content_template TEXT,
    message_type VARCHAR(32),
    schema_version INTEGER NOT NULL DEFAULT 1,
    payload_template TEXT,
    html_content_template TEXT,
    is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    remark VARCHAR(500),
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_notify_template_variant_channel ON sys_notify_template_variant (tenant_id, template_id, channel_type);
ALTER TABLE sys_notify_template_variant ADD COLUMN IF NOT EXISTS platform_variant_id VARCHAR(64);
CREATE INDEX IF NOT EXISTS idx_notify_template_variant_template ON sys_notify_template_variant (tenant_id, template_id);
CREATE INDEX IF NOT EXISTS idx_notify_template_variant_channel ON sys_notify_template_variant (tenant_id, channel_type);

COMMENT ON TABLE sys_notify_template_variant IS '通知模板渠道变体表';
COMMENT ON COLUMN sys_notify_template_variant.id IS '主键';
COMMENT ON COLUMN sys_notify_template_variant.template_id IS '通知模板ID';
COMMENT ON COLUMN sys_notify_template_variant.channel_type IS '渠道类型';
COMMENT ON COLUMN sys_notify_template_variant.subject_template IS '标题模板';
COMMENT ON COLUMN sys_notify_template_variant.content_template IS '内容模板';
COMMENT ON COLUMN sys_notify_template_variant.html_content_template IS 'HTML 内容模板（仅邮件渠道）';
COMMENT ON COLUMN sys_notify_template_variant.is_enabled IS '是否启用';
COMMENT ON COLUMN sys_notify_template_variant.remark IS '备注';
COMMENT ON COLUMN sys_notify_template_variant.create_time IS '创建时间';
COMMENT ON COLUMN sys_notify_template_variant.update_time IS '更新时间';


COMMENT ON COLUMN sys_notify_template_variant.tenant_id IS '租户ID';
CREATE TABLE IF NOT EXISTS sys_notify_channel_target (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    target_name VARCHAR(100) NOT NULL,
    channel_type VARCHAR(32) NOT NULL,
    endpoint_url VARCHAR(1000) NOT NULL,
    config_json TEXT,
    remark VARCHAR(500),
    sign_secret_cipher VARCHAR(1024) DEFAULT NULL,
    channel_integration_id CHAR(32) DEFAULT NULL,
    channel_endpoint_id CHAR(32) DEFAULT NULL,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_notify_channel_target_channel ON sys_notify_channel_target (tenant_id, channel_type);

COMMENT ON TABLE sys_notify_channel_target IS '通知渠道目标表';
COMMENT ON COLUMN sys_notify_channel_target.id IS '主键';
COMMENT ON COLUMN sys_notify_channel_target.target_name IS '目标名称';
COMMENT ON COLUMN sys_notify_channel_target.channel_type IS '渠道类型';
COMMENT ON COLUMN sys_notify_channel_target.endpoint_url IS '投递端点地址';
COMMENT ON COLUMN sys_notify_channel_target.config_json IS '渠道扩展配置';
COMMENT ON COLUMN sys_notify_channel_target.remark IS '备注';
COMMENT ON COLUMN sys_notify_channel_target.sign_secret_cipher IS '加签密钥密文（enc: 前缀）';
COMMENT ON COLUMN sys_notify_channel_target.create_time IS '创建时间';
COMMENT ON COLUMN sys_notify_channel_target.update_time IS '更新时间';


COMMENT ON COLUMN sys_notify_channel_target.tenant_id IS '租户ID';

CREATE TABLE IF NOT EXISTS sys_notify_delivery_target (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    target_name VARCHAR(128) NOT NULL,
    remark VARCHAR(500),
    recipient_scheme_id VARCHAR(64),
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_notify_delivery_target_tenant_id UNIQUE (tenant_id, id)
);

COMMENT ON TABLE sys_notify_delivery_target IS '通知投递目标表';

CREATE TABLE IF NOT EXISTS sys_notify_delivery_target_item (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    delivery_target_id VARCHAR(64) NOT NULL,
    item_type VARCHAR(32) NOT NULL,
    item_value VARCHAR(255) NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_notify_delivery_target_item_parent FOREIGN KEY (tenant_id, delivery_target_id)
        REFERENCES sys_notify_delivery_target (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS idx_notify_delivery_target_item_parent ON sys_notify_delivery_target_item (tenant_id, delivery_target_id, sort_order, id);
CREATE INDEX IF NOT EXISTS idx_notify_delivery_target_item_value ON sys_notify_delivery_target_item (tenant_id, item_type, item_value);
COMMENT ON TABLE sys_notify_delivery_target_item IS '通知投递目标明细表';
COMMENT ON COLUMN sys_notify_delivery_target_item.item_type IS 'USER_CHANNEL/ADDITIONAL_EMAIL/WEBHOOK_TARGET';

CREATE TABLE IF NOT EXISTS sys_notify_dispatch (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    template_code VARCHAR(100),
    record_count INT NOT NULL,
    success_count INT NOT NULL DEFAULT 0,
    failed_count INT NOT NULL DEFAULT 0,
    suppressed_count INT NOT NULL DEFAULT 0,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_notify_dispatch_create_time ON sys_notify_dispatch (tenant_id, create_time, id);
CREATE INDEX IF NOT EXISTS idx_notify_dispatch_template_time ON sys_notify_dispatch (tenant_id, template_code, create_time, id);
COMMENT ON TABLE sys_notify_dispatch IS '通知投递批次表';

CREATE TABLE IF NOT EXISTS sys_notify_record (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    dispatch_id CHAR(32),
    channel_type VARCHAR(32) NOT NULL,
    template_code VARCHAR(100),
    template_variant_id VARCHAR(64),
    target_id VARCHAR(64),
    receiver_user_id VARCHAR(64),
    category_code VARCHAR(32),
    subject_text VARCHAR(255),
    content_text TEXT NOT NULL,
    message_type VARCHAR(32),
    schema_version INTEGER,
    payload_snapshot_json TEXT,
    receiver VARCHAR(255) NOT NULL,
    send_status VARCHAR(20),
    fail_reason VARCHAR(500),
    send_time TIMESTAMP,
    ext_json TEXT,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_notify_record_channel ON sys_notify_record (tenant_id, channel_type);
CREATE INDEX IF NOT EXISTS idx_notify_record_template ON sys_notify_record (tenant_id, template_code);
CREATE INDEX IF NOT EXISTS idx_notify_record_variant ON sys_notify_record (tenant_id, template_variant_id);
CREATE INDEX IF NOT EXISTS idx_notify_record_target ON sys_notify_record (tenant_id, target_id);
CREATE INDEX IF NOT EXISTS idx_notify_record_receiver_user ON sys_notify_record (tenant_id, receiver_user_id);
CREATE INDEX IF NOT EXISTS idx_notify_record_status ON sys_notify_record (tenant_id, send_status);
CREATE INDEX IF NOT EXISTS idx_notify_record_receiver ON sys_notify_record (tenant_id, receiver);
CREATE INDEX IF NOT EXISTS idx_notify_record_create_time ON sys_notify_record (tenant_id, create_time);
CREATE INDEX IF NOT EXISTS idx_notify_record_dispatch ON sys_notify_record (tenant_id, dispatch_id, create_time, id);

COMMENT ON TABLE sys_notify_record IS '通知发送记录表';
COMMENT ON COLUMN sys_notify_record.id IS '主键';
COMMENT ON COLUMN sys_notify_record.dispatch_id IS '投递批次ID；历史记录可为空';
COMMENT ON COLUMN sys_notify_record.channel_type IS '渠道类型';
COMMENT ON COLUMN sys_notify_record.template_code IS '模板编码';
COMMENT ON COLUMN sys_notify_record.template_variant_id IS '模板渠道变体ID';
COMMENT ON COLUMN sys_notify_record.target_id IS '渠道目标ID';
COMMENT ON COLUMN sys_notify_record.receiver_user_id IS '接收用户ID';
COMMENT ON COLUMN sys_notify_record.category_code IS '通知类别 code，历史记录为空';
COMMENT ON COLUMN sys_notify_record.subject_text IS '标题文本';
COMMENT ON COLUMN sys_notify_record.content_text IS '内容文本';
COMMENT ON COLUMN sys_notify_record.receiver IS '接收人';
COMMENT ON COLUMN sys_notify_record.send_status IS '发送状态：SUCCESS/FAILED/SUPPRESSED（SUPPRESSED=被用户偏好抑制未投递）';
COMMENT ON COLUMN sys_notify_record.fail_reason IS '失败原因';
COMMENT ON COLUMN sys_notify_record.send_time IS '发送时间';
COMMENT ON COLUMN sys_notify_record.ext_json IS '扩展信息';
COMMENT ON COLUMN sys_notify_record.create_time IS '创建时间';
COMMENT ON COLUMN sys_notify_record.update_time IS '更新时间';

-- 通知类别：模板的归类维度，用于按类控制用户是否接收（消息设置页的开关分组）。
-- code 是模板、发送记录与用户偏好共同引用的键，创建后不可修改；is_builtin=TRUE 的内置类别不可删除。

COMMENT ON COLUMN sys_notify_record.tenant_id IS '租户ID';
CREATE TABLE IF NOT EXISTS sys_notify_category (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    code VARCHAR(32) NOT NULL,
    name VARCHAR(50) NOT NULL,
    description VARCHAR(200),
    is_mandatory BOOLEAN NOT NULL DEFAULT FALSE,
    is_default_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    sort INT NOT NULL DEFAULT 100,
    allowed_channels VARCHAR(255) NOT NULL,
    is_builtin BOOLEAN NOT NULL DEFAULT FALSE,
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    remark VARCHAR(500),
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_notify_category_code ON sys_notify_category (tenant_id, code);
ALTER TABLE sys_notify_category ADD COLUMN IF NOT EXISTS platform_category_id VARCHAR(64);
CREATE UNIQUE INDEX IF NOT EXISTS uk_notify_category_platform ON sys_notify_category (tenant_id, platform_category_id) WHERE platform_category_id IS NOT NULL;

COMMENT ON TABLE sys_notify_category IS '通知类别表';
COMMENT ON COLUMN sys_notify_category.id IS '主键';
COMMENT ON COLUMN sys_notify_category.code IS '类别编码，唯一且创建后不可修改';
COMMENT ON COLUMN sys_notify_category.name IS '类别名称';
COMMENT ON COLUMN sys_notify_category.description IS '类别说明，用于设置页展示';
COMMENT ON COLUMN sys_notify_category.is_mandatory IS '是否强制类别：忽略用户偏好，始终放行';
COMMENT ON COLUMN sys_notify_category.is_default_enabled IS '用户无偏好记录时的默认开关';
COMMENT ON COLUMN sys_notify_category.sort IS '设置页排序号，值越小越靠前';
COMMENT ON COLUMN sys_notify_category.allowed_channels IS '允许使用的渠道，逗号分隔，如 SITE,PUSH';
COMMENT ON COLUMN sys_notify_category.is_builtin IS '是否内置类别：不可删、编码不可改';
COMMENT ON COLUMN sys_notify_category.is_enabled IS '是否启用；停用后不出现在设置页、不可被新模板选中';
COMMENT ON COLUMN sys_notify_category.remark IS '备注';
COMMENT ON COLUMN sys_notify_category.create_time IS '创建时间';
COMMENT ON COLUMN sys_notify_category.update_time IS '更新时间';


COMMENT ON COLUMN sys_notify_category.tenant_id IS '租户ID';
CREATE TABLE IF NOT EXISTS sys_site_message (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    record_id VARCHAR(64) NOT NULL,
    category_code VARCHAR(32) NOT NULL DEFAULT 'DEFAULT',
    receiver_user_id VARCHAR(64) NOT NULL,
    title VARCHAR(255),
    content TEXT NOT NULL,
    read_status BOOLEAN NOT NULL DEFAULT FALSE,
    read_time TIMESTAMP,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_site_message_receiver ON sys_site_message (tenant_id, receiver_user_id);
CREATE INDEX IF NOT EXISTS idx_site_message_read ON sys_site_message (tenant_id, read_status);
CREATE INDEX IF NOT EXISTS idx_site_message_record ON sys_site_message (tenant_id, record_id);
CREATE INDEX IF NOT EXISTS idx_site_message_receiver_read_time ON sys_site_message (tenant_id, receiver_user_id, read_status, create_time);
CREATE INDEX IF NOT EXISTS idx_site_message_receiver_category ON sys_site_message (tenant_id, receiver_user_id, category_code);

COMMENT ON TABLE sys_site_message IS '站内信表';
COMMENT ON COLUMN sys_site_message.id IS '主键';
COMMENT ON COLUMN sys_site_message.record_id IS '通知记录ID';
COMMENT ON COLUMN sys_site_message.category_code IS '通知类别 code，随发送记录冗余';
COMMENT ON COLUMN sys_site_message.receiver_user_id IS '接收用户ID';
COMMENT ON COLUMN sys_site_message.title IS '标题';
COMMENT ON COLUMN sys_site_message.content IS '内容';
COMMENT ON COLUMN sys_site_message.read_status IS '已读状态';
COMMENT ON COLUMN sys_site_message.read_time IS '已读时间';
COMMENT ON COLUMN sys_site_message.create_time IS '创建时间';
COMMENT ON COLUMN sys_site_message.update_time IS '更新时间';


COMMENT ON COLUMN sys_site_message.tenant_id IS '租户ID';
CREATE TABLE IF NOT EXISTS sys_announcement (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    title VARCHAR(255) NOT NULL,
    content TEXT NOT NULL,
    status SMALLINT NOT NULL DEFAULT 0,
    publish_time TIMESTAMP NOT NULL,
    expire_time TIMESTAMP,
    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
    sort_num INT NOT NULL DEFAULT 0,
    is_popup BOOLEAN NOT NULL DEFAULT FALSE,
    target_type VARCHAR(20) NOT NULL,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_announcement_status ON sys_announcement (tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_announcement_publish_time ON sys_announcement (tenant_id, publish_time);
CREATE INDEX IF NOT EXISTS idx_announcement_target_type ON sys_announcement (tenant_id, target_type);
CREATE INDEX IF NOT EXISTS idx_announcement_is_popup ON sys_announcement (tenant_id, is_popup);
CREATE INDEX IF NOT EXISTS idx_announcement_is_pinned ON sys_announcement (tenant_id, is_pinned);

COMMENT ON TABLE sys_announcement IS '公告主表';
COMMENT ON COLUMN sys_announcement.id IS '主键';
COMMENT ON COLUMN sys_announcement.title IS '标题';
COMMENT ON COLUMN sys_announcement.content IS '内容';
COMMENT ON COLUMN sys_announcement.status IS '状态';
COMMENT ON COLUMN sys_announcement.publish_time IS '发布时间';
COMMENT ON COLUMN sys_announcement.expire_time IS '过期时间';
COMMENT ON COLUMN sys_announcement.is_pinned IS '是否置顶';
COMMENT ON COLUMN sys_announcement.sort_num IS '排序号';
COMMENT ON COLUMN sys_announcement.is_popup IS '是否弹窗';
COMMENT ON COLUMN sys_announcement.target_type IS '目标类型';
COMMENT ON COLUMN sys_announcement.create_time IS '创建时间';
COMMENT ON COLUMN sys_announcement.update_time IS '更新时间';


COMMENT ON COLUMN sys_announcement.tenant_id IS '租户ID';
CREATE TABLE IF NOT EXISTS sys_announcement_target (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    announcement_id VARCHAR(64) NOT NULL,
    target_type VARCHAR(20) NOT NULL,
    target_value VARCHAR(64) NOT NULL,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_announcement_target_announcement ON sys_announcement_target (tenant_id, announcement_id);
CREATE INDEX IF NOT EXISTS idx_announcement_target_lookup ON sys_announcement_target (tenant_id, target_type, target_value);

COMMENT ON TABLE sys_announcement_target IS '公告定向配置表';
COMMENT ON COLUMN sys_announcement_target.id IS '主键';
COMMENT ON COLUMN sys_announcement_target.announcement_id IS '公告ID';
COMMENT ON COLUMN sys_announcement_target.target_type IS '目标类型';
COMMENT ON COLUMN sys_announcement_target.target_value IS '目标值';
COMMENT ON COLUMN sys_announcement_target.create_time IS '创建时间';
COMMENT ON COLUMN sys_announcement_target.update_time IS '更新时间';


COMMENT ON COLUMN sys_announcement_target.tenant_id IS '租户ID';
CREATE TABLE IF NOT EXISTS sys_announcement_read_record (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    announcement_id VARCHAR(64) NOT NULL,
    user_id VARCHAR(64) NOT NULL,
    read_time TIMESTAMP NOT NULL,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_announcement_read_user ON sys_announcement_read_record (tenant_id, announcement_id, user_id);
CREATE INDEX IF NOT EXISTS idx_announcement_read_user ON sys_announcement_read_record (tenant_id, user_id);
CREATE INDEX IF NOT EXISTS idx_announcement_read_time ON sys_announcement_read_record (tenant_id, read_time);

COMMENT ON TABLE sys_announcement_read_record IS '公告已读记录表';
COMMENT ON COLUMN sys_announcement_read_record.id IS '主键';
COMMENT ON COLUMN sys_announcement_read_record.announcement_id IS '公告ID';
COMMENT ON COLUMN sys_announcement_read_record.user_id IS '用户ID';
COMMENT ON COLUMN sys_announcement_read_record.read_time IS '已读时间';
COMMENT ON COLUMN sys_announcement_read_record.create_time IS '创建时间';
COMMENT ON COLUMN sys_announcement_read_record.update_time IS '更新时间';


COMMENT ON COLUMN sys_announcement_read_record.tenant_id IS '租户ID';
CREATE TABLE IF NOT EXISTS sys_notify_user_preference (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    user_id VARCHAR(64) NOT NULL,
    category_code VARCHAR(32) NOT NULL,
    channel VARCHAR(32) NOT NULL,
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_notify_user_preference ON sys_notify_user_preference (tenant_id, user_id, category_code, channel);
CREATE INDEX IF NOT EXISTS idx_notify_user_preference_user ON sys_notify_user_preference (tenant_id, user_id);

COMMENT ON TABLE sys_notify_user_preference IS '用户通知订阅偏好表';
COMMENT ON COLUMN sys_notify_user_preference.id IS '主键';
COMMENT ON COLUMN sys_notify_user_preference.user_id IS '用户ID';
COMMENT ON COLUMN sys_notify_user_preference.category_code IS '通知类别 code';
COMMENT ON COLUMN sys_notify_user_preference.channel IS '渠道：SITE/EMAIL/PUSH';
COMMENT ON COLUMN sys_notify_user_preference.is_enabled IS '是否接收';
COMMENT ON COLUMN sys_notify_user_preference.create_time IS '创建时间';
COMMENT ON COLUMN sys_notify_user_preference.update_time IS '更新时间';

-- 移动推送设备注册表。
-- device_id 全局唯一：一台设备同时只归属一个用户；换人登录同一台设备走**重归属**而不是新增行，
-- 否则已登出的用户仍会收到该设备的推送（串号泄露）。
-- push_token 是可定位到设备的个人数据：注销时清空，日志中不得完整打印。

COMMENT ON COLUMN sys_notify_user_preference.tenant_id IS '租户ID';
CREATE TABLE IF NOT EXISTS sys_notify_push_device (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    user_id VARCHAR(64) NOT NULL,
    device_id VARCHAR(128) NOT NULL,
    platform VARCHAR(16) NOT NULL,
    vendor VARCHAR(32) NOT NULL,
    push_token VARCHAR(512),
    is_notification_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    device_status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
    app_version VARCHAR(64),
    app_build INT,
    os_version VARCHAR(64),
    device_model VARCHAR(128),
    last_active_time TIMESTAMP,
    invalid_reason VARCHAR(255),
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_notify_push_device ON sys_notify_push_device (tenant_id, device_id);
CREATE INDEX IF NOT EXISTS idx_notify_push_device_user_status ON sys_notify_push_device (tenant_id, user_id, device_status);
CREATE INDEX IF NOT EXISTS idx_notify_push_device_token ON sys_notify_push_device (tenant_id, push_token);

COMMENT ON TABLE sys_notify_push_device IS '移动推送设备注册表';
COMMENT ON COLUMN sys_notify_push_device.user_id IS '所属用户ID，来自登录态，不接受客户端传入';
COMMENT ON COLUMN sys_notify_push_device.device_id IS '客户端生成的稳定设备标识，全局唯一';
COMMENT ON COLUMN sys_notify_push_device.platform IS '平台：IOS/ANDROID/OHOS';
COMMENT ON COLUMN sys_notify_push_device.vendor IS '推送厂商通道：APNS/HMS/XIAOMI/OPPO/VIVO/HONOR/AGGREGATOR';
COMMENT ON COLUMN sys_notify_push_device.push_token IS '厂商推送token，个人数据；注销时清空';
COMMENT ON COLUMN sys_notify_push_device.is_notification_enabled IS '用户是否已授予通知权限；拒绝授权也注册并置false';
COMMENT ON COLUMN sys_notify_push_device.device_status IS '设备状态：ACTIVE/INVALID/UNREGISTERED，仅 ACTIVE 参与扇出';
COMMENT ON COLUMN sys_notify_push_device.last_active_time IS '最后活跃时间，用于老化清理失效设备（卸载不会调用注销）';
COMMENT ON COLUMN sys_notify_push_device.invalid_reason IS '失效原因，由厂商反馈回填';

-- 逐设备推送投递明细。一次 PUSH 发送会扇出到多台设备，sys_notify_record 上只有一个汇总答案，
-- 排障要能回答"是哪台设备、哪个厂商、什么原因失败的"。刻意不落 push_token。

COMMENT ON COLUMN sys_notify_push_device.id IS '主键';
COMMENT ON COLUMN sys_notify_push_device.tenant_id IS '租户ID';
COMMENT ON COLUMN sys_notify_push_device.app_version IS '客户端版本号';
COMMENT ON COLUMN sys_notify_push_device.app_build IS '客户端构建号';
COMMENT ON COLUMN sys_notify_push_device.os_version IS '系统版本';
COMMENT ON COLUMN sys_notify_push_device.device_model IS '设备型号';
COMMENT ON COLUMN sys_notify_push_device.create_time IS '创建时间';
COMMENT ON COLUMN sys_notify_push_device.update_time IS '更新时间';
CREATE TABLE IF NOT EXISTS sys_notify_push_record_detail (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    record_id VARCHAR(64) NOT NULL,
    device_id VARCHAR(128) NOT NULL,
    user_id VARCHAR(64),
    vendor VARCHAR(32),
    send_status VARCHAR(20) NOT NULL,
    fail_reason VARCHAR(500),
    message_id VARCHAR(128),
    send_time TIMESTAMP,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_notify_push_detail_record ON sys_notify_push_record_detail (tenant_id, record_id);
CREATE INDEX IF NOT EXISTS idx_notify_push_detail_device ON sys_notify_push_record_detail (tenant_id, device_id);

COMMENT ON TABLE sys_notify_push_record_detail IS '逐设备推送投递明细表';
COMMENT ON COLUMN sys_notify_push_record_detail.record_id IS '关联 sys_notify_record.id（channel_type=PUSH）';
COMMENT ON COLUMN sys_notify_push_record_detail.device_id IS '设备标识';
COMMENT ON COLUMN sys_notify_push_record_detail.send_status IS '投递结果：SUCCESS/FAILED/SUPPRESSED';
COMMENT ON COLUMN sys_notify_push_record_detail.fail_reason IS '失败或跳过原因（见 NotifyPushReasons）';
COMMENT ON COLUMN sys_notify_push_record_detail.message_id IS '厂商返回的消息ID，用于排障对账';
COMMENT ON COLUMN sys_notify_push_record_detail.send_time IS '投递时间；未实际投递（跳过）时为空';

COMMENT ON COLUMN sys_notify_push_record_detail.id IS '主键';
COMMENT ON COLUMN sys_notify_push_record_detail.tenant_id IS '租户ID';
COMMENT ON COLUMN sys_notify_push_record_detail.user_id IS '用户ID';
COMMENT ON COLUMN sys_notify_push_record_detail.vendor IS '推送厂商通道';
COMMENT ON COLUMN sys_notify_push_record_detail.create_time IS '创建时间';
COMMENT ON COLUMN sys_notify_push_record_detail.update_time IS '更新时间';

-- ============================================================================
-- Module: param
-- Source: param/01-param-schema-mysql.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS sys_param (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    param_key VARCHAR(150) NOT NULL,
    param_name VARCHAR(100) NOT NULL,
    description VARCHAR(500),
    param_value TEXT,
    is_encrypted BOOLEAN NOT NULL DEFAULT FALSE,
    data_type VARCHAR(20) NOT NULL DEFAULT 'STRING',
    option_code VARCHAR(50),
    module_code VARCHAR(50),
    is_builtin BOOLEAN NOT NULL DEFAULT FALSE,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_sys_param_key ON sys_param (tenant_id, param_key);
CREATE INDEX IF NOT EXISTS idx_sys_param_module_code ON sys_param (tenant_id, module_code);
CREATE INDEX IF NOT EXISTS idx_sys_param_data_type ON sys_param (tenant_id, data_type);

COMMENT ON TABLE sys_param IS '系统参数表';
COMMENT ON COLUMN sys_param.id IS '主键，UUID v7';
COMMENT ON COLUMN sys_param.param_key IS '参数键，唯一';
COMMENT ON COLUMN sys_param.param_name IS '参数名称';
COMMENT ON COLUMN sys_param.description IS '参数描述';
COMMENT ON COLUMN sys_param.param_value IS '参数值';
COMMENT ON COLUMN sys_param.is_encrypted IS '是否加密存储：false-否，true-是；值是否真的是密文以 enc: 前缀为准';
COMMENT ON COLUMN sys_param.data_type IS '数据类型：STRING/INT/DOUBLE/BOOLEAN/SINGLE/MULTIPLE';
COMMENT ON COLUMN sys_param.option_code IS '选项编码，关联数据字典';
COMMENT ON COLUMN sys_param.module_code IS '所属模块编码';
COMMENT ON COLUMN sys_param.is_builtin IS '是否内建：0-否，1-是';
COMMENT ON COLUMN sys_param.create_time IS '创建时间';
COMMENT ON COLUMN sys_param.update_time IS '更新时间';
COMMENT ON COLUMN sys_param.is_deleted IS '软删除标记：0-正常，1-已删除';

COMMENT ON COLUMN sys_param.tenant_id IS '租户ID';

-- ============================================================================
-- Module: scheduler
-- Source: scheduler/02-scheduler-schema-pgsql.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS scheduler_job (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    job_code VARCHAR(128) NOT NULL,
    job_name VARCHAR(128) NOT NULL,
    description VARCHAR(512),
    handler_bean_name VARCHAR(128),
    param_class_name VARCHAR(256),
    cron_expr VARCHAR(128),
    enabled BOOLEAN DEFAULT TRUE,
    execution_target VARCHAR(128),
    engine_job_ref VARCHAR(64),
    manual_trigger_enabled BOOLEAN DEFAULT TRUE,
    param_override_enabled BOOLEAN DEFAULT TRUE,
    default_param_json TEXT,
    timeout_ms INTEGER,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_scheduler_job_code ON scheduler_job (tenant_id, job_code);

COMMENT ON TABLE scheduler_job IS '调度任务定义表';
COMMENT ON COLUMN scheduler_job.id IS '主键，UUID v7';
COMMENT ON COLUMN scheduler_job.job_code IS '任务编码，唯一';
COMMENT ON COLUMN scheduler_job.job_name IS '任务名称';
COMMENT ON COLUMN scheduler_job.description IS '任务描述';
COMMENT ON COLUMN scheduler_job.handler_bean_name IS '处理器Bean名称';
COMMENT ON COLUMN scheduler_job.param_class_name IS '参数类全限定名';
COMMENT ON COLUMN scheduler_job.cron_expr IS 'Cron表达式，非空表示需同步到底层调度引擎';
COMMENT ON COLUMN scheduler_job.enabled IS '是否启用';
COMMENT ON COLUMN scheduler_job.execution_target IS '执行目标编码，映射到底层调度引擎执行器或队列';
COMMENT ON COLUMN scheduler_job.engine_job_ref IS '底层调度引擎任务引用';
COMMENT ON COLUMN scheduler_job.manual_trigger_enabled IS '是否允许手动触发';
COMMENT ON COLUMN scheduler_job.param_override_enabled IS '是否允许运行期参数覆盖';
COMMENT ON COLUMN scheduler_job.default_param_json IS '默认参数JSON';
COMMENT ON COLUMN scheduler_job.timeout_ms IS '超时时间(毫秒)';
COMMENT ON COLUMN scheduler_job.create_time IS '创建时间';
COMMENT ON COLUMN scheduler_job.update_time IS '更新时间';


COMMENT ON COLUMN scheduler_job.tenant_id IS '租户ID';
CREATE TABLE IF NOT EXISTS scheduler_job_run (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    request_id VARCHAR(64) NOT NULL,
    job_code VARCHAR(128) NOT NULL,
    trigger_source VARCHAR(32),
    run_status VARCHAR(32),
    engine_execution_ref VARCHAR(255),
    final_param_json TEXT,
    manual_reason VARCHAR(255),
    operator_id VARCHAR(64),
    operator_name VARCHAR(128),
    retry_index INTEGER,
    result_message TEXT,
    result_json TEXT,
    terminate_reason VARCHAR(255),
    terminated_by VARCHAR(64),
    timeout_ms INTEGER,
    duration_ms BIGINT,
    trigger_time TIMESTAMP,
    start_time TIMESTAMP,
    finish_time TIMESTAMP,
    terminated_at TIMESTAMP,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_scheduler_job_run_request_id ON scheduler_job_run (tenant_id, request_id);
CREATE INDEX IF NOT EXISTS idx_scheduler_job_run_job_code ON scheduler_job_run (tenant_id, job_code);
CREATE INDEX IF NOT EXISTS idx_scheduler_job_run_run_status ON scheduler_job_run (tenant_id, run_status);
CREATE INDEX IF NOT EXISTS idx_scheduler_job_run_create_time ON scheduler_job_run (tenant_id, create_time);

COMMENT ON TABLE scheduler_job_run IS '调度任务运行记录表';
COMMENT ON COLUMN scheduler_job_run.id IS '主键，UUID v7';
COMMENT ON COLUMN scheduler_job_run.request_id IS '运行请求唯一标识，唯一';
COMMENT ON COLUMN scheduler_job_run.job_code IS '任务编码';
COMMENT ON COLUMN scheduler_job_run.trigger_source IS '触发来源：SCHEDULED/MANUAL/RETRY';
COMMENT ON COLUMN scheduler_job_run.run_status IS '运行状态：PENDING/RUNNING/SUCCESS/FAILED/TERMINATING/TERMINATED';
COMMENT ON COLUMN scheduler_job_run.engine_execution_ref IS '底层调度引擎执行引用';
COMMENT ON COLUMN scheduler_job_run.final_param_json IS '最终执行参数JSON';
COMMENT ON COLUMN scheduler_job_run.manual_reason IS '手动触发原因';
COMMENT ON COLUMN scheduler_job_run.operator_id IS '操作人ID';
COMMENT ON COLUMN scheduler_job_run.operator_name IS '操作人名称';
COMMENT ON COLUMN scheduler_job_run.retry_index IS '重试序号';
COMMENT ON COLUMN scheduler_job_run.result_message IS '执行结果消息';
COMMENT ON COLUMN scheduler_job_run.result_json IS '执行结果JSON';
COMMENT ON COLUMN scheduler_job_run.terminate_reason IS '终止原因';
COMMENT ON COLUMN scheduler_job_run.terminated_by IS '终止人ID';
COMMENT ON COLUMN scheduler_job_run.timeout_ms IS '超时时间(毫秒)';
COMMENT ON COLUMN scheduler_job_run.duration_ms IS '运行耗时(毫秒)';
COMMENT ON COLUMN scheduler_job_run.trigger_time IS '触发时间';
COMMENT ON COLUMN scheduler_job_run.start_time IS '开始执行时间';
COMMENT ON COLUMN scheduler_job_run.finish_time IS '完成时间';
COMMENT ON COLUMN scheduler_job_run.terminated_at IS '终止时间';
COMMENT ON COLUMN scheduler_job_run.create_time IS '创建时间';
COMMENT ON COLUMN scheduler_job_run.update_time IS '更新时间';

COMMENT ON COLUMN scheduler_job_run.tenant_id IS '租户ID';

-- ============================================================================
-- Module: audit
-- Source: audit/01-audit-schema-mysql.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS audit_record (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    operator_id VARCHAR(64),
    operator_name VARCHAR(128),
    person_id CHAR(32),
    operator_tenant_id CHAR(32),
    target_tenant_id CHAR(32),
    module VARCHAR(64),
    action VARCHAR(128),
    resource_type VARCHAR(128),
    resource_id VARCHAR(64),
    resource_name VARCHAR(256),
    request_params TEXT,
    response_data TEXT,
    request_ip VARCHAR(64),
    result_status VARCHAR(32),
    result_message VARCHAR(1024),
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_audit_record_create_time ON audit_record (tenant_id, create_time);
CREATE INDEX IF NOT EXISTS idx_audit_record_operator_create_time ON audit_record (tenant_id, operator_id, create_time);
CREATE INDEX IF NOT EXISTS idx_audit_record_module_action_create_time ON audit_record (tenant_id, module, action, create_time);
CREATE INDEX IF NOT EXISTS idx_audit_record_resource_create_time ON audit_record (tenant_id, resource_type, resource_id, create_time);

COMMENT ON TABLE audit_record IS '审计记录表';
COMMENT ON COLUMN audit_record.id IS '主键';
COMMENT ON COLUMN audit_record.operator_id IS '操作人ID';
COMMENT ON COLUMN audit_record.operator_name IS '操作人名称';
COMMENT ON COLUMN audit_record.module IS '业务模块';
COMMENT ON COLUMN audit_record.action IS '操作动作';
COMMENT ON COLUMN audit_record.resource_type IS '资源类型';
COMMENT ON COLUMN audit_record.resource_id IS '资源ID';
COMMENT ON COLUMN audit_record.resource_name IS '资源名称';
COMMENT ON COLUMN audit_record.request_params IS '请求参数';
COMMENT ON COLUMN audit_record.response_data IS '响应数据';
COMMENT ON COLUMN audit_record.request_ip IS '请求IP';
COMMENT ON COLUMN audit_record.result_status IS '结果状态';
COMMENT ON COLUMN audit_record.result_message IS '结果消息';
COMMENT ON COLUMN audit_record.create_time IS '创建时间';
COMMENT ON COLUMN audit_record.update_time IS '更新时间';

COMMENT ON COLUMN audit_record.tenant_id IS '租户ID';
COMMENT ON COLUMN audit_record.person_id IS '平台账号ID';
COMMENT ON COLUMN audit_record.operator_tenant_id IS '操作人所属租户ID';
COMMENT ON COLUMN audit_record.target_tenant_id IS '目标租户ID';

-- ============================================================================
-- Module: event
-- Source: event remote MyBatis entities
-- ============================================================================
CREATE TABLE IF NOT EXISTS event_outbox (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    event_id VARCHAR(64) NOT NULL,
    event_type VARCHAR(128) NOT NULL,
    module VARCHAR(64) NOT NULL,
    code VARCHAR(64) NOT NULL,
    name VARCHAR(128),
    description VARCHAR(500),
    aggregate_id VARCHAR(128),
    occurred_at BIGINT NOT NULL,
    trace_id VARCHAR(128),
    ordering_key VARCHAR(128),
    idempotency_key VARCHAR(128),
    payload_json TEXT,
    status VARCHAR(32) NOT NULL DEFAULT 'NEW',
    retry_count INTEGER NOT NULL DEFAULT 0,
    next_retry_time TIMESTAMP,
    lease_expire_time TIMESTAMP,
    published_time TIMESTAMP,
    last_error_message TEXT,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_event_outbox_event_id ON event_outbox (tenant_id, event_id);
CREATE INDEX IF NOT EXISTS idx_event_outbox_status_next_retry ON event_outbox (tenant_id, status, next_retry_time);
CREATE INDEX IF NOT EXISTS idx_event_outbox_lease_expire_time ON event_outbox (tenant_id, lease_expire_time);
CREATE INDEX IF NOT EXISTS idx_event_outbox_event_type ON event_outbox (tenant_id, event_type);
CREATE INDEX IF NOT EXISTS idx_event_outbox_aggregate_id ON event_outbox (tenant_id, aggregate_id);
CREATE INDEX IF NOT EXISTS idx_event_outbox_create_time ON event_outbox (tenant_id, create_time);

COMMENT ON TABLE event_outbox IS '事件Outbox表';
COMMENT ON COLUMN event_outbox.id IS 'Outbox行主键，UUID v7';
COMMENT ON COLUMN event_outbox.event_id IS '事件实例唯一标识';
COMMENT ON COLUMN event_outbox.event_type IS '业务事件类型';
COMMENT ON COLUMN event_outbox.module IS '事件所属模块编码';
COMMENT ON COLUMN event_outbox.code IS '模块内事件编码';
COMMENT ON COLUMN event_outbox.name IS '事件名称';
COMMENT ON COLUMN event_outbox.description IS '事件描述';
COMMENT ON COLUMN event_outbox.aggregate_id IS '业务聚合ID';
COMMENT ON COLUMN event_outbox.occurred_at IS '事件发生时间戳(epoch毫秒)';
COMMENT ON COLUMN event_outbox.trace_id IS '链路标识';
COMMENT ON COLUMN event_outbox.ordering_key IS '顺序键';
COMMENT ON COLUMN event_outbox.idempotency_key IS '幂等键';
COMMENT ON COLUMN event_outbox.payload_json IS '事件载荷JSON';
COMMENT ON COLUMN event_outbox.status IS 'Relay状态';
COMMENT ON COLUMN event_outbox.retry_count IS 'Relay重试次数';
COMMENT ON COLUMN event_outbox.next_retry_time IS '下次重试时间';
COMMENT ON COLUMN event_outbox.lease_expire_time IS '租约过期时间';
COMMENT ON COLUMN event_outbox.published_time IS '发布成功时间';
COMMENT ON COLUMN event_outbox.last_error_message IS '最近一次错误信息';
COMMENT ON COLUMN event_outbox.create_time IS '创建时间';
COMMENT ON COLUMN event_outbox.update_time IS '更新时间';


COMMENT ON COLUMN event_outbox.tenant_id IS '租户ID';
CREATE TABLE IF NOT EXISTS event_consume_record (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    consumer_name VARCHAR(128) NOT NULL,
    event_id VARCHAR(64) NOT NULL,
    idempotency_key VARCHAR(128) NOT NULL,
    status VARCHAR(32) NOT NULL,
    error_message TEXT,
    consume_time TIMESTAMP,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_event_consume_record_idempotency ON event_consume_record (tenant_id, consumer_name, idempotency_key);
CREATE INDEX IF NOT EXISTS idx_event_consume_record_event_id ON event_consume_record (tenant_id, event_id);
CREATE INDEX IF NOT EXISTS idx_event_consume_record_status ON event_consume_record (tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_event_consume_record_create_time ON event_consume_record (tenant_id, create_time);

COMMENT ON TABLE event_consume_record IS '事件消费幂等记录表';
COMMENT ON COLUMN event_consume_record.id IS '消费记录主键，UUID v7';
COMMENT ON COLUMN event_consume_record.consumer_name IS '消费者名称';
COMMENT ON COLUMN event_consume_record.event_id IS '事件ID';
COMMENT ON COLUMN event_consume_record.idempotency_key IS '消费幂等键';
COMMENT ON COLUMN event_consume_record.status IS '消费状态';
COMMENT ON COLUMN event_consume_record.error_message IS '错误信息';
COMMENT ON COLUMN event_consume_record.consume_time IS '消费成功时间';
COMMENT ON COLUMN event_consume_record.create_time IS '创建时间';
COMMENT ON COLUMN event_consume_record.update_time IS '更新时间';

COMMENT ON COLUMN event_consume_record.tenant_id IS '租户ID';

-- ============================================================================
-- Module: storage
-- Source: storage test schema and runtime entities
-- ============================================================================
CREATE TABLE IF NOT EXISTS storage_upload_task (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    task_mode VARCHAR(20) NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    file_extension VARCHAR(50),
    file_mime_type VARCHAR(100),
    file_size BIGINT,
    file_hash VARCHAR(64),
    chunk_size INTEGER,
    chunk_count INTEGER,
    uploaded_chunk_count INTEGER NOT NULL DEFAULT 0,
    temp_storage_key VARCHAR(500),
    status VARCHAR(20) NOT NULL,
    upload_user_id CHAR(32),
    last_chunk_time TIMESTAMP,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_storage_upload_task_status ON storage_upload_task (tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_storage_upload_task_user ON storage_upload_task (tenant_id, upload_user_id);
CREATE INDEX IF NOT EXISTS idx_storage_upload_task_create_time ON storage_upload_task (tenant_id, create_time);

COMMENT ON TABLE storage_upload_task IS '存储上传任务表';
COMMENT ON COLUMN storage_upload_task.id IS '主键，UUID v7';
COMMENT ON COLUMN storage_upload_task.task_mode IS '上传模式';
COMMENT ON COLUMN storage_upload_task.file_name IS '文件名';
COMMENT ON COLUMN storage_upload_task.file_extension IS '文件扩展名';
COMMENT ON COLUMN storage_upload_task.file_mime_type IS 'MIME类型';
COMMENT ON COLUMN storage_upload_task.file_size IS '文件大小';
COMMENT ON COLUMN storage_upload_task.file_hash IS '文件哈希';
COMMENT ON COLUMN storage_upload_task.chunk_size IS '分片大小';
COMMENT ON COLUMN storage_upload_task.chunk_count IS '分片总数';
COMMENT ON COLUMN storage_upload_task.uploaded_chunk_count IS '已上传分片数';
COMMENT ON COLUMN storage_upload_task.temp_storage_key IS '临时存储Key';
COMMENT ON COLUMN storage_upload_task.status IS '上传任务状态';
COMMENT ON COLUMN storage_upload_task.upload_user_id IS '上传用户ID';
COMMENT ON COLUMN storage_upload_task.last_chunk_time IS '最后分片上传时间';
COMMENT ON COLUMN storage_upload_task.create_time IS '创建时间';
COMMENT ON COLUMN storage_upload_task.update_time IS '更新时间';


COMMENT ON COLUMN storage_upload_task.tenant_id IS '租户ID';
CREATE TABLE IF NOT EXISTS storage_upload_part (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    task_id CHAR(32) NOT NULL,
    part_number INTEGER NOT NULL,
    part_hash VARCHAR(64),
    part_storage_key VARCHAR(500) NOT NULL,
    status VARCHAR(20) NOT NULL,
    upload_time TIMESTAMP NOT NULL,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_storage_upload_part_task_no ON storage_upload_part (tenant_id, task_id, part_number);
CREATE INDEX IF NOT EXISTS idx_storage_upload_part_task ON storage_upload_part (tenant_id, task_id);
CREATE INDEX IF NOT EXISTS idx_storage_upload_part_status ON storage_upload_part (tenant_id, status);

COMMENT ON TABLE storage_upload_part IS '存储上传分片表';
COMMENT ON COLUMN storage_upload_part.id IS '主键，UUID v7';
COMMENT ON COLUMN storage_upload_part.task_id IS '上传任务ID';
COMMENT ON COLUMN storage_upload_part.part_number IS '分片序号';
COMMENT ON COLUMN storage_upload_part.part_hash IS '分片哈希';
COMMENT ON COLUMN storage_upload_part.part_storage_key IS '分片存储Key';
COMMENT ON COLUMN storage_upload_part.status IS '分片状态';
COMMENT ON COLUMN storage_upload_part.upload_time IS '上传时间';
COMMENT ON COLUMN storage_upload_part.create_time IS '创建时间';
COMMENT ON COLUMN storage_upload_part.update_time IS '更新时间';


COMMENT ON COLUMN storage_upload_part.tenant_id IS '租户ID';
CREATE TABLE IF NOT EXISTS storage_content_lock (
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    file_hash CHAR(64) NOT NULL,
    file_size BIGINT NOT NULL,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, file_hash, file_size)
);
COMMENT ON TABLE storage_content_lock IS '内容寻址协调锁';

CREATE TABLE IF NOT EXISTS storage_content_cleanup (
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    storage_key_hash CHAR(64) NOT NULL,
    storage_key VARCHAR(500) NOT NULL,
    file_hash CHAR(64) NOT NULL,
    file_size BIGINT NOT NULL,
    storage_provider VARCHAR(32) NOT NULL,
    storage_bucket VARCHAR(100),
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    lease_until TIMESTAMP,
    attempt_count INT NOT NULL DEFAULT 0,
    last_error VARCHAR(1000),
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, storage_key_hash)
);
CREATE INDEX IF NOT EXISTS idx_storage_content_cleanup_state
    ON storage_content_cleanup (tenant_id, status, lease_until);
COMMENT ON TABLE storage_content_cleanup IS '正式内容持久化清理任务';

CREATE TABLE IF NOT EXISTS storage_file (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    file_name VARCHAR(255) NOT NULL,
    file_extension VARCHAR(50),
    file_mime_type VARCHAR(100),
    file_size BIGINT NOT NULL,
    file_hash VARCHAR(64) NOT NULL,
    storage_provider VARCHAR(32) NOT NULL,
    storage_key VARCHAR(500) NOT NULL,
    storage_bucket VARCHAR(100),
    source_entity VARCHAR(100) NOT NULL,
    source_id CHAR(32) NOT NULL,
    source_type VARCHAR(100),
    upload_task_id CHAR(32) NOT NULL,
    upload_user_id CHAR(32),
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_storage_file_source ON storage_file (tenant_id, source_entity, source_id, source_type);
CREATE UNIQUE INDEX IF NOT EXISTS uk_storage_file_upload_task ON storage_file (tenant_id, upload_task_id);
CREATE INDEX IF NOT EXISTS idx_storage_file_hash ON storage_file (tenant_id, file_hash);
CREATE INDEX IF NOT EXISTS idx_storage_file_storage_key ON storage_file (tenant_id, storage_key);
CREATE INDEX IF NOT EXISTS idx_storage_file_create_time ON storage_file (tenant_id, create_time);

COMMENT ON TABLE storage_file IS '正式文件表';
COMMENT ON COLUMN storage_file.id IS '主键，UUID v7';
COMMENT ON COLUMN storage_file.file_name IS '文件名';
COMMENT ON COLUMN storage_file.file_extension IS '文件扩展名';
COMMENT ON COLUMN storage_file.file_mime_type IS 'MIME类型';
COMMENT ON COLUMN storage_file.file_size IS '文件大小';
COMMENT ON COLUMN storage_file.file_hash IS '文件哈希';
COMMENT ON COLUMN storage_file.storage_provider IS '存储Provider';
COMMENT ON COLUMN storage_file.storage_key IS '存储Key';
COMMENT ON COLUMN storage_file.storage_bucket IS '存储Bucket';
COMMENT ON COLUMN storage_file.source_entity IS '来源业务实体';
COMMENT ON COLUMN storage_file.source_id IS '来源业务ID';
COMMENT ON COLUMN storage_file.source_type IS '来源类型';
COMMENT ON COLUMN storage_file.upload_task_id IS '上传任务ID';
COMMENT ON COLUMN storage_file.upload_user_id IS '上传用户ID';
COMMENT ON COLUMN storage_file.create_time IS '创建时间';
COMMENT ON COLUMN storage_file.update_time IS '更新时间';


COMMENT ON COLUMN storage_file.tenant_id IS '租户ID';
CREATE TABLE IF NOT EXISTS storage_content (
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    storage_key VARCHAR(500) NOT NULL,
    content BYTEA NOT NULL,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, storage_key)
);

COMMENT ON TABLE storage_content IS '数据库文件内容表';
COMMENT ON COLUMN storage_content.storage_key IS '存储Key';
COMMENT ON COLUMN storage_content.content IS '文件内容';
COMMENT ON COLUMN storage_content.create_time IS '创建时间';
COMMENT ON COLUMN storage_content.update_time IS '更新时间';

COMMENT ON COLUMN storage_content.tenant_id IS '租户ID';


-- ============================================================================
-- SaaS 平台作用域新增表（0.4.0）
-- ============================================================================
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

COMMENT ON TABLE storage_quota_usage IS '租户存储用量';
COMMENT ON COLUMN storage_quota_usage.id IS '主键，UUID v7';
COMMENT ON COLUMN storage_quota_usage.tenant_id IS '租户ID';
COMMENT ON COLUMN storage_quota_usage.used_bytes IS '正式文件占用';
COMMENT ON COLUMN storage_quota_usage.reserved_bytes IS '预留字节（临时上传不预留，固定为 0）';
COMMENT ON COLUMN storage_quota_usage.is_limited IS '是否启用配额上限校验';
COMMENT ON COLUMN storage_quota_usage.create_time IS '创建时间';
COMMENT ON COLUMN storage_quota_usage.update_time IS '更新时间';

CREATE TABLE IF NOT EXISTS auth_tenant_template (
    id CHAR(32) PRIMARY KEY,
    code VARCHAR(64) NOT NULL,
    name VARCHAR(100) NOT NULL,
    version INT NOT NULL DEFAULT 1,
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    content_json TEXT NOT NULL,
    snapshot_json TEXT,
    remark VARCHAR(255),
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_tenant_template UNIQUE (code, version)
);
COMMENT ON COLUMN auth_tenant_template.snapshot_json IS '发布时冻结的资源快照 JSON';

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

CREATE TABLE IF NOT EXISTS auth_external_identity (
    id CHAR(32) PRIMARY KEY,
    namespace_type VARCHAR(32) COLLATE "C" NOT NULL CHECK (namespace_type <> ''),
    namespace_id VARCHAR(255) COLLATE "C" NOT NULL CHECK (namespace_id <> ''),
    external_subject VARCHAR(255) COLLATE "C" NOT NULL CHECK (external_subject <> ''),
    person_id CHAR(32) NOT NULL,
    revoked_at TIMESTAMP,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_external_identity UNIQUE (namespace_type, namespace_id, external_subject)
);

COMMENT ON COLUMN auth_external_identity.revoked_at IS '撤销时间；撤销时保留身份键和关联账号';

-- ============================================================================
-- Module: channel
-- Source: channel/16-channel-foundation-pgsql.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS sys_channel_integration (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    platform VARCHAR(32) NOT NULL,
    transport_mode VARCHAR(32) NOT NULL,
    display_name VARCHAR(150) NOT NULL,
    credential_ref VARCHAR(500),
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    desired_state VARCHAR(20) NOT NULL DEFAULT 'STOPPED',
    runtime_state VARCHAR(20) NOT NULL DEFAULT 'STOPPED',
    owner_instance VARCHAR(150),
    lease_until TIMESTAMP,
    connection_epoch BIGINT NOT NULL DEFAULT 0,
    heartbeat_time TIMESTAMP,
    config_json TEXT,
    safe_error_code VARCHAR(80),
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_channel_integration_tenant_id UNIQUE (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS idx_channel_integration_tenant_enabled
    ON sys_channel_integration (tenant_id, enabled, platform, transport_mode);

CREATE TABLE IF NOT EXISTS sys_channel_endpoint (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    integration_id CHAR(32) NOT NULL,
    endpoint_type VARCHAR(32) NOT NULL,
    provider_endpoint_id VARCHAR(255),
    conversation_type VARCHAR(32),
    display_name VARCHAR(150) NOT NULL,
    endpoint_cipher TEXT,
    config_json TEXT,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_channel_endpoint_tenant_id UNIQUE (tenant_id, id),
    CONSTRAINT uk_channel_endpoint_provider UNIQUE (tenant_id, integration_id, provider_endpoint_id)
);
CREATE INDEX IF NOT EXISTS idx_channel_endpoint_integration
    ON sys_channel_endpoint (tenant_id, integration_id, enabled);

CREATE TABLE IF NOT EXISTS sys_channel_provider_credential (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    integration_id CHAR(32) NOT NULL,
    endpoint_id CHAR(32) NOT NULL,
    provider VARCHAR(32) NOT NULL,
    credential_name VARCHAR(64) NOT NULL,
    secret_cipher TEXT NOT NULL,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_channel_provider_credential_scope
        UNIQUE (tenant_id, integration_id, endpoint_id, provider, credential_name)
);
CREATE INDEX IF NOT EXISTS idx_channel_provider_credential_endpoint
    ON sys_channel_provider_credential (tenant_id, endpoint_id);

CREATE TABLE IF NOT EXISTS sys_channel_message (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    integration_id CHAR(32) NOT NULL,
    endpoint_id CHAR(32),
    direction VARCHAR(16) NOT NULL,
    message_type VARCHAR(32) NOT NULL,
    schema_version INT NOT NULL,
    payload_json TEXT NOT NULL,
    provider_message_id VARCHAR(255),
    delivery_id VARCHAR(64),
    status VARCHAR(32) NOT NULL,
    trace_id VARCHAR(128),
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_channel_message_tenant_id UNIQUE (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS idx_channel_message_endpoint_time
    ON sys_channel_message (tenant_id, endpoint_id, create_time);
CREATE INDEX IF NOT EXISTS idx_channel_message_delivery
    ON sys_channel_message (tenant_id, delivery_id);
CREATE INDEX IF NOT EXISTS idx_channel_message_provider
    ON sys_channel_message (tenant_id, integration_id, provider_message_id);

-- Authoritative message attachment relation; Storage source bindings never replace these rows.
CREATE TABLE IF NOT EXISTS sys_channel_message_attachment (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    message_id CHAR(32) NOT NULL,
    file_id CHAR(32) NOT NULL,
    direction VARCHAR(16) NOT NULL,
    kind VARCHAR(32) NOT NULL,
    role VARCHAR(64),
    ordinal INT NOT NULL CHECK (ordinal >= 0),
    file_name_snapshot VARCHAR(512),
    mime_type_snapshot VARCHAR(255),
    file_size_snapshot BIGINT NOT NULL,
    file_extension_snapshot VARCHAR(64),
    provider_media_reference VARCHAR(255),
    transfer_status VARCHAR(32) NOT NULL,
    metadata_json TEXT,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_channel_attachment_tenant_id UNIQUE (tenant_id, id),
    CONSTRAINT uk_channel_attachment_message_ordinal UNIQUE (tenant_id, message_id, ordinal),
    CONSTRAINT uk_channel_attachment_message_file UNIQUE (tenant_id, message_id, file_id)
);
CREATE INDEX IF NOT EXISTS idx_channel_attachment_tenant_file
    ON sys_channel_message_attachment (tenant_id, file_id);
CREATE INDEX IF NOT EXISTS idx_channel_attachment_message
    ON sys_channel_message_attachment (tenant_id, message_id, ordinal);
COMMENT ON TABLE sys_channel_message_attachment IS '渠道消息附件关系';
COMMENT ON COLUMN sys_channel_message_attachment.provider_media_reference IS '平台媒体引用，不是 Storage fileId 或临时 URL';

CREATE TABLE IF NOT EXISTS sys_channel_inbound_event (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    integration_id CHAR(32) NOT NULL,
    provider_event_id VARCHAR(255),
    provider_message_id VARCHAR(255),
    dedup_key VARCHAR(255) NOT NULL,
    raw_payload_ref VARCHAR(500),
    status VARCHAR(32) NOT NULL,
    retry_count INT NOT NULL DEFAULT 0,
    lease_owner VARCHAR(64),
    lease_until TIMESTAMP,
    received_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    processed_time TIMESTAMP,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_channel_inbound_dedup UNIQUE (tenant_id, integration_id, dedup_key)
);
CREATE INDEX IF NOT EXISTS idx_channel_inbound_status
    ON sys_channel_inbound_event (tenant_id, integration_id, status, lease_until, received_time);

CREATE TABLE IF NOT EXISTS sys_channel_delivery_attempt (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    delivery_id VARCHAR(64) NOT NULL,
    integration_id CHAR(32) NOT NULL,
    endpoint_id CHAR(32) NOT NULL,
    attempt_number INT NOT NULL,
    status VARCHAR(32) NOT NULL,
    provider_message_id VARCHAR(255),
    safe_error_code VARCHAR(80),
    retryable BOOLEAN NOT NULL DEFAULT FALSE,
    attempt_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_channel_delivery_attempt_number UNIQUE (tenant_id, delivery_id, attempt_number)
);
CREATE INDEX IF NOT EXISTS idx_channel_delivery_endpoint_time
    ON sys_channel_delivery_attempt (tenant_id, endpoint_id, attempt_time);
CREATE INDEX IF NOT EXISTS idx_channel_delivery_status
    ON sys_channel_delivery_attempt (tenant_id, status, attempt_time);

CREATE TABLE IF NOT EXISTS sys_channel_outbox (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    delivery_id VARCHAR(64) NOT NULL,
    integration_id CHAR(32) NOT NULL,
    endpoint_id CHAR(32) NOT NULL,
    message_id CHAR(32) NOT NULL,
    status VARCHAR(32) NOT NULL,
    attempt_count INT NOT NULL DEFAULT 0,
    next_attempt_time TIMESTAMP,
    completed_time TIMESTAMP,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_channel_outbox_delivery UNIQUE (tenant_id, delivery_id)
);
CREATE INDEX IF NOT EXISTS idx_channel_outbox_ready
    ON sys_channel_outbox (tenant_id, status, next_attempt_time);

COMMENT ON TABLE sys_channel_integration IS '渠道集成';
COMMENT ON TABLE sys_channel_endpoint IS '渠道端点';
COMMENT ON TABLE sys_channel_message IS '渠道消息';
COMMENT ON TABLE sys_channel_inbound_event IS '渠道入站事件';
COMMENT ON TABLE sys_channel_delivery_attempt IS '渠道投递尝试';
COMMENT ON TABLE sys_channel_outbox IS '渠道投递发件箱';
COMMENT ON COLUMN auth_tenant.template_code IS '创建时使用的模板编码';
COMMENT ON COLUMN auth_tenant.template_version IS '创建时使用的模板版本';
COMMENT ON COLUMN auth_tenant.provision_status IS '开通状态：REQUESTED/PROVISIONING/VERIFYING/ACTIVE/FAILED';
COMMENT ON COLUMN auth_tenant.storage_limit_bytes IS '存储配额上限，0=不限制';
COMMENT ON COLUMN sys_dict_type.platform_type_id IS '平台字典类型ID；租户覆盖行填写';
COMMENT ON COLUMN sys_dict_type.is_builtin IS '平台内建，租户不可删除';
COMMENT ON COLUMN sys_dict_item.platform_item_id IS '平台字典项ID；租户覆盖行填写';
COMMENT ON COLUMN sys_dict_item.is_hidden IS '租户是否隐藏平台项（仅租户行有效）';
COMMENT ON COLUMN sys_notify_template.platform_template_id IS '关联的平台级通知模板ID';
COMMENT ON COLUMN sys_notify_template_variant.message_type IS '标准消息类型；空值兼容旧 TEXT v1';
COMMENT ON COLUMN sys_notify_template_variant.schema_version IS '消息载荷结构版本';
COMMENT ON COLUMN sys_notify_template_variant.payload_template IS '结构化消息载荷模板 JSON';
COMMENT ON COLUMN sys_notify_channel_target.channel_integration_id IS '关联的渠道集成ID';
COMMENT ON COLUMN sys_notify_channel_target.channel_endpoint_id IS '关联的渠道端点ID';
COMMENT ON COLUMN sys_notify_record.message_type IS '标准消息类型';
COMMENT ON COLUMN sys_notify_record.schema_version IS '消息载荷结构版本';
COMMENT ON COLUMN sys_notify_record.payload_snapshot_json IS '平台中立结构化 payload 快照';
COMMENT ON COLUMN storage_content_lock.tenant_id IS '租户ID';
COMMENT ON COLUMN storage_content_lock.file_hash IS '规范化内容SHA-256';
COMMENT ON COLUMN storage_content_lock.file_size IS '规范化内容字节数';
COMMENT ON COLUMN storage_content_lock.update_time IS '更新时间';
COMMENT ON COLUMN storage_content_cleanup.tenant_id IS '租户ID';
COMMENT ON COLUMN storage_content_cleanup.storage_key_hash IS '对象键SHA-256';
COMMENT ON COLUMN storage_content_cleanup.storage_key IS '对象键';
COMMENT ON COLUMN storage_content_cleanup.file_hash IS '规范化内容SHA-256';
COMMENT ON COLUMN storage_content_cleanup.file_size IS '规范化内容字节数';
COMMENT ON COLUMN storage_content_cleanup.storage_provider IS '存储Provider';
COMMENT ON COLUMN storage_content_cleanup.storage_bucket IS '存储Bucket';
COMMENT ON COLUMN storage_content_cleanup.status IS '清理状态';
COMMENT ON COLUMN storage_content_cleanup.lease_until IS '工作租约截止时间';
COMMENT ON COLUMN storage_content_cleanup.attempt_count IS '尝试次数';
COMMENT ON COLUMN storage_content_cleanup.last_error IS '最近错误';
COMMENT ON COLUMN storage_content_cleanup.create_time IS '创建时间';
COMMENT ON COLUMN storage_content_cleanup.update_time IS '更新时间';
COMMENT ON COLUMN sys_param_history.id IS '主键，UUID v7';
COMMENT ON COLUMN sys_param_history.tenant_id IS '租户ID（0表示平台行）';
COMMENT ON COLUMN sys_param_history.param_key IS '参数键';
COMMENT ON COLUMN sys_param_history.old_value IS '旧值（脱敏/密文，禁止明文）';
COMMENT ON COLUMN sys_param_history.new_value IS '新值（脱敏/密文，禁止明文）';
COMMENT ON COLUMN sys_param_history.old_encrypted IS '旧值是否加密';
COMMENT ON COLUMN sys_param_history.new_encrypted IS '新值是否加密';
COMMENT ON COLUMN sys_param_history.change_source IS '变更来源：CONTROL/TENANT/SYSTEM';
COMMENT ON COLUMN sys_param_history.operator_id IS '操作人ID';
COMMENT ON COLUMN sys_param_history.operator_name IS '操作人名称';
COMMENT ON COLUMN sys_param_history.create_time IS '变更时间';
COMMENT ON COLUMN scheduler_job_param.id IS '主键，UUID v7';
COMMENT ON COLUMN scheduler_job_param.tenant_id IS '租户ID；0 表示平台默认';
COMMENT ON COLUMN scheduler_job_param.job_code IS '任务编码';
COMMENT ON COLUMN scheduler_job_param.param_json IS '该租户任务参数 JSON';
COMMENT ON COLUMN scheduler_job_param.param_version IS '参数版本，每次保存 +1';
COMMENT ON COLUMN scheduler_job_param.create_time IS '创建时间';
COMMENT ON COLUMN scheduler_job_param.update_time IS '更新时间';
COMMENT ON COLUMN auth_tenant_template.id IS '主键，UUID v7';
COMMENT ON COLUMN auth_tenant_template.code IS '模板编码，当前固定 default';
COMMENT ON COLUMN auth_tenant_template.name IS '模板名称';
COMMENT ON COLUMN auth_tenant_template.version IS '版本号';
COMMENT ON COLUMN auth_tenant_template.status IS '状态：DRAFT/PUBLISHED/ARCHIVED';
COMMENT ON COLUMN auth_tenant_template.content_json IS '角色、菜单编码、授权、限额和默认值 JSON';
COMMENT ON COLUMN auth_tenant_template.remark IS '备注';
COMMENT ON COLUMN auth_tenant_template.create_time IS '创建时间';
COMMENT ON COLUMN auth_tenant_template.update_time IS '更新时间';
COMMENT ON COLUMN auth_tenant_provision_step.id IS '主键，UUID v7';
COMMENT ON COLUMN auth_tenant_provision_step.tenant_id IS '租户ID';
COMMENT ON COLUMN auth_tenant_provision_step.step_code IS '步骤编码';
COMMENT ON COLUMN auth_tenant_provision_step.status IS '状态：PENDING/RUNNING/SUCCESS/FAILED/SKIPPED';
COMMENT ON COLUMN auth_tenant_provision_step.attempt IS '尝试次数';
COMMENT ON COLUMN auth_tenant_provision_step.error_code IS '错误码';
COMMENT ON COLUMN auth_tenant_provision_step.error_message IS '错误信息';
COMMENT ON COLUMN auth_tenant_provision_step.start_time IS '开始时间';
COMMENT ON COLUMN auth_tenant_provision_step.finish_time IS '完成时间';
COMMENT ON COLUMN auth_tenant_provision_step.create_time IS '创建时间';
COMMENT ON COLUMN auth_tenant_provision_step.update_time IS '更新时间';
COMMENT ON COLUMN auth_tenant_template_apply.id IS '主键，UUID v7';
COMMENT ON COLUMN auth_tenant_template_apply.tenant_id IS '租户ID';
COMMENT ON COLUMN auth_tenant_template_apply.from_version IS '原版本';
COMMENT ON COLUMN auth_tenant_template_apply.to_version IS '目标版本';
COMMENT ON COLUMN auth_tenant_template_apply.result IS '结果：SUCCESS/FAILED/SKIPPED';
COMMENT ON COLUMN auth_tenant_template_apply.detail_json IS '变更明细 JSON';
COMMENT ON COLUMN auth_tenant_template_apply.create_time IS '创建时间';
COMMENT ON COLUMN auth_external_identity.id IS '主键，UUID v7';
COMMENT ON COLUMN auth_external_identity.namespace_type IS '命名空间类型';
COMMENT ON COLUMN auth_external_identity.namespace_id IS '命名空间标识';
COMMENT ON COLUMN auth_external_identity.external_subject IS '外部主体';
COMMENT ON COLUMN auth_external_identity.person_id IS '关联全局账号ID';
COMMENT ON COLUMN auth_external_identity.create_time IS '创建时间';
COMMENT ON COLUMN auth_recipient_scheme.id IS '主键';
COMMENT ON COLUMN auth_recipient_scheme.tenant_id IS '租户ID';
COMMENT ON COLUMN auth_recipient_scheme.scheme_name IS '选人方案名称';
COMMENT ON COLUMN auth_recipient_scheme.remark IS '备注';
COMMENT ON COLUMN auth_recipient_scheme.is_enabled IS '是否启用';
COMMENT ON COLUMN auth_recipient_scheme.create_time IS '创建时间';
COMMENT ON COLUMN auth_recipient_scheme.update_time IS '更新时间';
COMMENT ON COLUMN auth_recipient_scheme_rule.id IS '主键';
COMMENT ON COLUMN auth_recipient_scheme_rule.tenant_id IS '租户ID';
COMMENT ON COLUMN auth_recipient_scheme_rule.scheme_id IS '选人方案ID';
COMMENT ON COLUMN auth_recipient_scheme_rule.rule_type IS '规则类型：USER/ROLE/ORG';
COMMENT ON COLUMN auth_recipient_scheme_rule.rule_id IS '规则对象ID';
COMMENT ON COLUMN auth_recipient_scheme_rule.is_include_descendants IS '组织规则是否包含所有下级组织';
COMMENT ON COLUMN auth_recipient_scheme_rule.sort IS '排序号，值越小越靠前';
COMMENT ON COLUMN auth_recipient_scheme_rule.create_time IS '创建时间';
COMMENT ON COLUMN auth_recipient_scheme_rule.update_time IS '更新时间';
COMMENT ON COLUMN sys_notify_delivery_target.id IS '主键';
COMMENT ON COLUMN sys_notify_delivery_target.tenant_id IS '租户ID';
COMMENT ON COLUMN sys_notify_delivery_target.target_name IS '通知投递目标名称';
COMMENT ON COLUMN sys_notify_delivery_target.remark IS '备注';
COMMENT ON COLUMN sys_notify_delivery_target.recipient_scheme_id IS '选人方案ID';
COMMENT ON COLUMN sys_notify_delivery_target.create_time IS '创建时间';
COMMENT ON COLUMN sys_notify_delivery_target.update_time IS '更新时间';
COMMENT ON COLUMN sys_notify_delivery_target_item.id IS '主键';
COMMENT ON COLUMN sys_notify_delivery_target_item.tenant_id IS '租户ID';
COMMENT ON COLUMN sys_notify_delivery_target_item.delivery_target_id IS '通知投递目标ID';
COMMENT ON COLUMN sys_notify_delivery_target_item.item_value IS '目标值';
COMMENT ON COLUMN sys_notify_delivery_target_item.sort_order IS '排序号';
COMMENT ON COLUMN sys_notify_delivery_target_item.create_time IS '创建时间';
COMMENT ON COLUMN sys_notify_delivery_target_item.update_time IS '更新时间';
COMMENT ON COLUMN sys_notify_dispatch.id IS '主键';
COMMENT ON COLUMN sys_notify_dispatch.tenant_id IS '租户ID';
COMMENT ON COLUMN sys_notify_dispatch.template_code IS '模板编码';
COMMENT ON COLUMN sys_notify_dispatch.record_count IS '本批次通知记录总数';
COMMENT ON COLUMN sys_notify_dispatch.success_count IS '成功投递数';
COMMENT ON COLUMN sys_notify_dispatch.failed_count IS '投递失败数';
COMMENT ON COLUMN sys_notify_dispatch.suppressed_count IS '被用户偏好抑制数';
COMMENT ON COLUMN sys_notify_dispatch.create_time IS '创建时间';
COMMENT ON COLUMN sys_notify_dispatch.update_time IS '更新时间';
COMMENT ON COLUMN sys_channel_integration.id IS '主键';
COMMENT ON COLUMN sys_channel_integration.tenant_id IS '租户ID';
COMMENT ON COLUMN sys_channel_integration.platform IS '渠道平台';
COMMENT ON COLUMN sys_channel_integration.transport_mode IS '传输模式';
COMMENT ON COLUMN sys_channel_integration.display_name IS '展示名称';
COMMENT ON COLUMN sys_channel_integration.credential_ref IS '凭据引用，不存储明文凭据';
COMMENT ON COLUMN sys_channel_integration.enabled IS '是否启用';
COMMENT ON COLUMN sys_channel_integration.desired_state IS '期望运行状态';
COMMENT ON COLUMN sys_channel_integration.runtime_state IS '当前运行状态';
COMMENT ON COLUMN sys_channel_integration.owner_instance IS '持有连接的服务实例标识';
COMMENT ON COLUMN sys_channel_integration.lease_until IS '连接租约到期时间';
COMMENT ON COLUMN sys_channel_integration.connection_epoch IS '连接代次';
COMMENT ON COLUMN sys_channel_integration.heartbeat_time IS '最近心跳时间';
COMMENT ON COLUMN sys_channel_integration.config_json IS '渠道扩展配置 JSON';
COMMENT ON COLUMN sys_channel_integration.safe_error_code IS '可安全对外暴露的错误编码';
COMMENT ON COLUMN sys_channel_integration.create_time IS '创建时间';
COMMENT ON COLUMN sys_channel_integration.update_time IS '更新时间';
COMMENT ON COLUMN sys_channel_endpoint.id IS '主键';
COMMENT ON COLUMN sys_channel_endpoint.tenant_id IS '租户ID';
COMMENT ON COLUMN sys_channel_endpoint.integration_id IS '渠道集成ID';
COMMENT ON COLUMN sys_channel_endpoint.endpoint_type IS '端点类型';
COMMENT ON COLUMN sys_channel_endpoint.provider_endpoint_id IS '渠道平台侧端点标识';
COMMENT ON COLUMN sys_channel_endpoint.conversation_type IS '会话类型';
COMMENT ON COLUMN sys_channel_endpoint.display_name IS '展示名称';
COMMENT ON COLUMN sys_channel_endpoint.endpoint_cipher IS '端点凭据密文';
COMMENT ON COLUMN sys_channel_endpoint.config_json IS '渠道扩展配置 JSON';
COMMENT ON COLUMN sys_channel_endpoint.enabled IS '是否启用';
COMMENT ON COLUMN sys_channel_endpoint.create_time IS '创建时间';
COMMENT ON COLUMN sys_channel_endpoint.update_time IS '更新时间';
COMMENT ON COLUMN sys_channel_provider_credential.id IS '主键';
COMMENT ON COLUMN sys_channel_provider_credential.tenant_id IS '租户ID';
COMMENT ON COLUMN sys_channel_provider_credential.integration_id IS '渠道集成ID';
COMMENT ON COLUMN sys_channel_provider_credential.endpoint_id IS '渠道端点ID';
COMMENT ON COLUMN sys_channel_provider_credential.provider IS '凭据所属平台或提供方';
COMMENT ON COLUMN sys_channel_provider_credential.credential_name IS '凭据名称';
COMMENT ON COLUMN sys_channel_provider_credential.secret_cipher IS '凭据密文';
COMMENT ON COLUMN sys_channel_provider_credential.create_time IS '创建时间';
COMMENT ON COLUMN sys_channel_provider_credential.update_time IS '更新时间';
COMMENT ON COLUMN sys_channel_message.id IS '主键';
COMMENT ON COLUMN sys_channel_message.tenant_id IS '租户ID';
COMMENT ON COLUMN sys_channel_message.integration_id IS '渠道集成ID';
COMMENT ON COLUMN sys_channel_message.endpoint_id IS '渠道端点ID';
COMMENT ON COLUMN sys_channel_message.direction IS '消息方向：INBOUND/OUTBOUND';
COMMENT ON COLUMN sys_channel_message.message_type IS '消息类型';
COMMENT ON COLUMN sys_channel_message.schema_version IS '消息结构版本';
COMMENT ON COLUMN sys_channel_message.payload_json IS '消息载荷 JSON';
COMMENT ON COLUMN sys_channel_message.provider_message_id IS '渠道平台侧消息标识';
COMMENT ON COLUMN sys_channel_message.delivery_id IS '投递任务标识';
COMMENT ON COLUMN sys_channel_message.status IS '消息状态';
COMMENT ON COLUMN sys_channel_message.trace_id IS '分布式链路追踪标识';
COMMENT ON COLUMN sys_channel_message.create_time IS '创建时间';
COMMENT ON COLUMN sys_channel_message.update_time IS '更新时间';
COMMENT ON COLUMN sys_channel_message_attachment.id IS '主键';
COMMENT ON COLUMN sys_channel_message_attachment.tenant_id IS '租户ID';
COMMENT ON COLUMN sys_channel_message_attachment.message_id IS '渠道消息ID';
COMMENT ON COLUMN sys_channel_message_attachment.file_id IS '关联的存储文件ID';
COMMENT ON COLUMN sys_channel_message_attachment.direction IS '消息方向：INBOUND/OUTBOUND';
COMMENT ON COLUMN sys_channel_message_attachment.kind IS '附件类型';
COMMENT ON COLUMN sys_channel_message_attachment.role IS '附件业务角色';
COMMENT ON COLUMN sys_channel_message_attachment.ordinal IS '附件顺序，从0开始';
COMMENT ON COLUMN sys_channel_message_attachment.file_name_snapshot IS '附件文件名快照';
COMMENT ON COLUMN sys_channel_message_attachment.mime_type_snapshot IS '附件 MIME 类型快照';
COMMENT ON COLUMN sys_channel_message_attachment.file_size_snapshot IS '附件文件大小快照，单位字节';
COMMENT ON COLUMN sys_channel_message_attachment.file_extension_snapshot IS '附件扩展名快照';
COMMENT ON COLUMN sys_channel_message_attachment.transfer_status IS '附件传输状态';
COMMENT ON COLUMN sys_channel_message_attachment.metadata_json IS '附件扩展元数据 JSON';
COMMENT ON COLUMN sys_channel_message_attachment.create_time IS '创建时间';
COMMENT ON COLUMN sys_channel_message_attachment.update_time IS '更新时间';
COMMENT ON COLUMN sys_channel_inbound_event.id IS '主键';
COMMENT ON COLUMN sys_channel_inbound_event.tenant_id IS '租户ID';
COMMENT ON COLUMN sys_channel_inbound_event.integration_id IS '渠道集成ID';
COMMENT ON COLUMN sys_channel_inbound_event.provider_event_id IS '渠道平台侧事件标识';
COMMENT ON COLUMN sys_channel_inbound_event.provider_message_id IS '渠道平台侧消息标识';
COMMENT ON COLUMN sys_channel_inbound_event.dedup_key IS '事件去重键';
COMMENT ON COLUMN sys_channel_inbound_event.raw_payload_ref IS '原始事件载荷存储引用';
COMMENT ON COLUMN sys_channel_inbound_event.status IS '事件处理状态';
COMMENT ON COLUMN sys_channel_inbound_event.retry_count IS '已重试次数';
COMMENT ON COLUMN sys_channel_inbound_event.lease_owner IS '当前处理租约持有者';
COMMENT ON COLUMN sys_channel_inbound_event.lease_until IS '处理租约到期时间';
COMMENT ON COLUMN sys_channel_inbound_event.received_time IS '事件接收时间';
COMMENT ON COLUMN sys_channel_inbound_event.processed_time IS '事件处理完成时间';
COMMENT ON COLUMN sys_channel_inbound_event.create_time IS '创建时间';
COMMENT ON COLUMN sys_channel_inbound_event.update_time IS '更新时间';
COMMENT ON COLUMN sys_channel_delivery_attempt.id IS '主键';
COMMENT ON COLUMN sys_channel_delivery_attempt.tenant_id IS '租户ID';
COMMENT ON COLUMN sys_channel_delivery_attempt.delivery_id IS '投递任务标识';
COMMENT ON COLUMN sys_channel_delivery_attempt.integration_id IS '渠道集成ID';
COMMENT ON COLUMN sys_channel_delivery_attempt.endpoint_id IS '渠道端点ID';
COMMENT ON COLUMN sys_channel_delivery_attempt.attempt_number IS '投递尝试序号';
COMMENT ON COLUMN sys_channel_delivery_attempt.status IS '投递状态';
COMMENT ON COLUMN sys_channel_delivery_attempt.provider_message_id IS '渠道平台侧消息标识';
COMMENT ON COLUMN sys_channel_delivery_attempt.safe_error_code IS '可安全对外暴露的错误编码';
COMMENT ON COLUMN sys_channel_delivery_attempt.retryable IS '失败后是否允许重试';
COMMENT ON COLUMN sys_channel_delivery_attempt.attempt_time IS '本次投递尝试时间';
COMMENT ON COLUMN sys_channel_delivery_attempt.create_time IS '创建时间';
COMMENT ON COLUMN sys_channel_delivery_attempt.update_time IS '更新时间';
COMMENT ON COLUMN sys_channel_outbox.id IS '主键';
COMMENT ON COLUMN sys_channel_outbox.tenant_id IS '租户ID';
COMMENT ON COLUMN sys_channel_outbox.delivery_id IS '投递任务标识';
COMMENT ON COLUMN sys_channel_outbox.integration_id IS '渠道集成ID';
COMMENT ON COLUMN sys_channel_outbox.endpoint_id IS '渠道端点ID';
COMMENT ON COLUMN sys_channel_outbox.message_id IS '渠道消息ID';
COMMENT ON COLUMN sys_channel_outbox.status IS '投递状态';
COMMENT ON COLUMN sys_channel_outbox.attempt_count IS '已尝试次数';
COMMENT ON COLUMN sys_channel_outbox.next_attempt_time IS '下次允许尝试时间';
COMMENT ON COLUMN sys_channel_outbox.completed_time IS '投递完成时间';
COMMENT ON COLUMN sys_channel_outbox.create_time IS '创建时间';
COMMENT ON COLUMN sys_channel_outbox.update_time IS '更新时间';
COMMENT ON TABLE sys_param_history IS '参数变更历史表';
COMMENT ON TABLE scheduler_job_param IS '租户级任务参数覆盖表';
COMMENT ON TABLE auth_tenant_template IS '租户开通模板表';
COMMENT ON TABLE auth_tenant_provision_step IS '租户开通步骤表';
COMMENT ON TABLE auth_tenant_template_apply IS '租户模板应用记录表';
COMMENT ON TABLE auth_external_identity IS '全局外部身份表';
COMMENT ON TABLE sys_channel_provider_credential IS '渠道平台凭据表';
