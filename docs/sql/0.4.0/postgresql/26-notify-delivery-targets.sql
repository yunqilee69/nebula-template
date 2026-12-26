-- ============================================================================
-- Unreleased PostgreSQL migration: delivery targets, dispatches, and recipient schemes
-- ============================================================================

SET search_path TO public;
SELECT set_config('nebula.default_tenant_id', (SELECT id FROM auth_tenant WHERE code = 'default'), false);

ALTER TABLE sys_notify_template ADD COLUMN IF NOT EXISTS delivery_target_id VARCHAR(64);
CREATE INDEX IF NOT EXISTS idx_notify_template_delivery_target ON sys_notify_template (tenant_id, delivery_target_id);

ALTER TABLE sys_notify_record ADD COLUMN IF NOT EXISTS dispatch_id CHAR(32);
CREATE INDEX IF NOT EXISTS idx_notify_record_dispatch ON sys_notify_record (tenant_id, dispatch_id, create_time, id);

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

COMMENT ON COLUMN sys_notify_template.delivery_target_id IS '投递目标ID';
COMMENT ON COLUMN sys_notify_record.dispatch_id IS '投递批次ID；历史记录可为空';
COMMENT ON TABLE auth_recipient_scheme IS '选人方案表';
COMMENT ON TABLE auth_recipient_scheme_rule IS '选人方案规则表';
COMMENT ON TABLE sys_notify_delivery_target IS '通知投递目标表';
COMMENT ON TABLE sys_notify_delivery_target_item IS '通知投递目标明细表';
COMMENT ON COLUMN sys_notify_delivery_target_item.item_type IS 'USER_CHANNEL/ADDITIONAL_EMAIL/WEBHOOK_TARGET';
COMMENT ON TABLE sys_notify_dispatch IS '通知投递批次表';

-- Add the resources to default, existing tenants, and the platform template.
INSERT INTO auth_menu (id, tenant_id, name, parent_id, path, sort, code, icon, component, type, status,
    hidden, external_url, visible_in_breadcrumb, visible_in_tab, active_menu_path, remark, create_time, update_time)
SELECT CASE parent_menu.tenant_id WHEN current_setting('nebula.default_tenant_id') THEN x.id
       WHEN '0' THEN 'F' || SUBSTRING(x.id FROM 2) ELSE REPLACE(gen_random_uuid()::text, '-', '') END,
    parent_menu.tenant_id, x.name, parent_menu.id, x.path, x.sort, x.code,
    x.icon, x.component, 'MENU', 1, FALSE, NULL, TRUE, TRUE, NULL, x.remark, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM auth_menu parent_menu
JOIN (VALUES
    ('0196dbe0a6f17000a000000000000036', '选人方案', 'system-operation', '/system/operation/recipient-scheme', 17,
      'AUTH_RECIPIENT_SCHEME', 'TeamOutlined', 'RecipientSchemeManagementPage', '内建选人方案管理菜单'),
    ('0196dbe0a6f17000a000000000000037', '投递目标', 'system-notify', '/system/notify/delivery-target', 24,
      'NOTIFY_DELIVERY_TARGET', 'SendOutlined', 'DeliveryTargetManagementPage', '内建通知投递目标管理菜单')
) AS x(id, name, parent_code, path, sort, code, icon, component, remark) ON parent_menu.code = x.parent_code
ON CONFLICT (tenant_id, code) DO NOTHING;

INSERT INTO auth_button (id, tenant_id, menu_id, code, name, type, sort, status, create_time, update_time)
SELECT CASE m.tenant_id WHEN current_setting('nebula.default_tenant_id') THEN x.id
       WHEN '0' THEN 'F' || SUBSTRING(x.id FROM 2) ELSE REPLACE(gen_random_uuid()::text, '-', '') END,
    m.tenant_id, m.id, x.code, x.name, x.type, x.sort, 1,
    CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM auth_menu m
JOIN (VALUES
    ('0196dbe0a6f17000a000000000000271', 'AUTH_RECIPIENT_SCHEME', 'AUTH_RECIPIENT_SCHEME_VIEW', '查看选人方案', 'query', 1),
    ('0196dbe0a6f17000a000000000000272', 'AUTH_RECIPIENT_SCHEME', 'AUTH_RECIPIENT_SCHEME_MANAGE', '管理选人方案', 'edit', 2),
    ('0196dbe0a6f17000a000000000000273', 'NOTIFY_DELIVERY_TARGET', 'NOTIFY_DELIVERY_TARGET_CREATE', '新增投递目标', 'add', 1),
    ('0196dbe0a6f17000a000000000000274', 'NOTIFY_DELIVERY_TARGET', 'NOTIFY_DELIVERY_TARGET_EDIT', '编辑投递目标', 'edit', 2),
    ('0196dbe0a6f17000a000000000000275', 'NOTIFY_DELIVERY_TARGET', 'NOTIFY_DELIVERY_TARGET_DELETE', '删除投递目标', 'delete', 3),
    ('0196dbe0a6f17000a000000000000276', 'NOTIFY_DELIVERY_TARGET', 'NOTIFY_DELIVERY_TARGET_QUERY', '查询投递目标', 'query', 4)
) AS x(id, menu_code, code, name, type, sort) ON x.menu_code = m.code
ON CONFLICT (tenant_id, code) DO NOTHING;

INSERT INTO auth_permission (id, tenant_id, subject_type, subject_id, resource_type, resource_id, effect, scope, create_time, update_time)
SELECT REPLACE(gen_random_uuid()::text, '-', ''), r.tenant_id, 'ROLE', r.id, x.resource_type,
    x.resource_id, 'Allow', 'ALL', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM auth_role r
JOIN (
    SELECT m.tenant_id, 'MENU' resource_type, m.id resource_id FROM auth_menu m
      WHERE m.code IN ('AUTH_RECIPIENT_SCHEME', 'NOTIFY_DELIVERY_TARGET')
    UNION ALL
    SELECT b.tenant_id, 'BUTTON', b.id FROM auth_button b
      WHERE b.code IN ('AUTH_RECIPIENT_SCHEME_VIEW', 'AUTH_RECIPIENT_SCHEME_MANAGE',
        'NOTIFY_DELIVERY_TARGET_CREATE', 'NOTIFY_DELIVERY_TARGET_EDIT', 'NOTIFY_DELIVERY_TARGET_DELETE', 'NOTIFY_DELIVERY_TARGET_QUERY')
) x ON x.tenant_id = r.tenant_id
WHERE r.code = 'ADMIN' AND NOT EXISTS (
    SELECT 1 FROM auth_permission p WHERE p.tenant_id = r.tenant_id AND p.subject_type = 'ROLE'
      AND p.subject_id = r.id AND p.resource_type = x.resource_type AND p.resource_id = x.resource_id
);
