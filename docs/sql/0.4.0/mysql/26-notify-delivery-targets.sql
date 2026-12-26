-- ============================================================================
-- Unreleased MySQL migration: delivery targets, dispatches, and recipient schemes
-- ============================================================================

SET @default_tenant_id = (SELECT id FROM auth_tenant WHERE code = 'default' LIMIT 1);

SET @ddl = (SELECT IF(COUNT(*) = 0,
    'ALTER TABLE sys_notify_template ADD COLUMN delivery_target_id VARCHAR(64) NULL COMMENT ''投递目标ID'' AFTER platform_template_id',
    'SELECT 1') FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'sys_notify_template' AND column_name = 'delivery_target_id');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl = (SELECT IF(COUNT(*) = 0,
    'ALTER TABLE sys_notify_template ADD INDEX idx_notify_template_delivery_target (tenant_id, delivery_target_id)',
    'SELECT 1') FROM information_schema.statistics
    WHERE table_schema = DATABASE() AND table_name = 'sys_notify_template' AND index_name = 'idx_notify_template_delivery_target');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl = (SELECT IF(COUNT(*) = 0,
    'ALTER TABLE sys_notify_record ADD COLUMN dispatch_id CHAR(32) NULL COMMENT ''投递批次ID；历史记录可为空'' AFTER tenant_id',
    'SELECT 1') FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'sys_notify_record' AND column_name = 'dispatch_id');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl = (SELECT IF(COUNT(*) = 0,
    'ALTER TABLE sys_notify_record ADD INDEX idx_notify_record_dispatch (tenant_id, dispatch_id, create_time, id)',
    'SELECT 1') FROM information_schema.statistics
    WHERE table_schema = DATABASE() AND table_name = 'sys_notify_record' AND index_name = 'idx_notify_record_dispatch');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS auth_recipient_scheme (
    id CHAR(32) NOT NULL, tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    scheme_name VARCHAR(100) NOT NULL, remark VARCHAR(255), is_enabled TINYINT(1) NOT NULL DEFAULT 1,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY uk_recipient_scheme_name (tenant_id, scheme_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='选人方案表';

CREATE TABLE IF NOT EXISTS auth_recipient_scheme_rule (
    id CHAR(32) NOT NULL, tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    scheme_id CHAR(32) NOT NULL, rule_type VARCHAR(16) NOT NULL, rule_id CHAR(32) NOT NULL,
    is_include_descendants TINYINT(1), sort INT NOT NULL DEFAULT 0,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id), KEY idx_recipient_scheme_rule_scheme (tenant_id, scheme_id, sort, id),
    KEY idx_recipient_scheme_rule_source (tenant_id, rule_type, rule_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='选人方案规则表';

CREATE TABLE IF NOT EXISTS sys_notify_delivery_target (
    id VARCHAR(64) NOT NULL, tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    target_name VARCHAR(128) NOT NULL, remark VARCHAR(500), recipient_scheme_id VARCHAR(64),
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY uk_notify_delivery_target_tenant_id (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='通知投递目标表';

CREATE TABLE IF NOT EXISTS sys_notify_delivery_target_item (
    id VARCHAR(64) NOT NULL, tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    delivery_target_id VARCHAR(64) NOT NULL, item_type VARCHAR(32) NOT NULL,
    item_value VARCHAR(255) NOT NULL, sort_order INT NOT NULL DEFAULT 0,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id), KEY idx_notify_delivery_target_item_parent (tenant_id, delivery_target_id, sort_order, id),
    KEY idx_notify_delivery_target_item_value (tenant_id, item_type, item_value),
    CONSTRAINT fk_notify_delivery_target_item_parent FOREIGN KEY (tenant_id, delivery_target_id)
        REFERENCES sys_notify_delivery_target (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='通知投递目标明细表';

CREATE TABLE IF NOT EXISTS sys_notify_dispatch (
    id CHAR(32) NOT NULL, tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    template_code VARCHAR(100), record_count INT NOT NULL,
    success_count INT NOT NULL DEFAULT 0, failed_count INT NOT NULL DEFAULT 0,
    suppressed_count INT NOT NULL DEFAULT 0,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id), KEY idx_notify_dispatch_create_time (tenant_id, create_time, id),
    KEY idx_notify_dispatch_template_time (tenant_id, template_code, create_time, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='通知投递批次表';

-- Add the resources to default, all existing tenants, and the platform template.
INSERT INTO auth_menu (id, tenant_id, name, parent_id, path, sort, code, icon, component, type, status,
    hidden, external_url, visible_in_breadcrumb, visible_in_tab, active_menu_path, remark, create_time, update_time)
SELECT CASE parent_menu.tenant_id WHEN @default_tenant_id THEN x.id WHEN '0' THEN CONCAT('F', SUBSTRING(x.id, 2))
       ELSE REPLACE(UUID(), '-', '') END,
    parent_menu.tenant_id, x.name, parent_menu.id, x.path, x.sort, x.code, x.icon, x.component,
    'MENU', 1, 0, NULL, 1, 1, NULL, x.remark, NOW(), NOW()
FROM auth_menu parent_menu
JOIN (
    SELECT '0196dbe0a6f17000a000000000000036' id, '选人方案' name, 'system-operation' parent_code,
      '/system/operation/recipient-scheme' path, 17 sort, 'AUTH_RECIPIENT_SCHEME' code,
      'TeamOutlined' icon, 'RecipientSchemeManagementPage' component, '内建选人方案管理菜单' remark
    UNION ALL SELECT '0196dbe0a6f17000a000000000000037', '投递目标', 'system-notify',
      '/system/notify/delivery-target', 24, 'NOTIFY_DELIVERY_TARGET',
      'SendOutlined', 'DeliveryTargetManagementPage', '内建通知投递目标管理菜单'
) x ON parent_menu.code = x.parent_code
WHERE NOT EXISTS (SELECT 1 FROM auth_menu m WHERE m.tenant_id = parent_menu.tenant_id AND m.code = x.code);

INSERT INTO auth_button (id, tenant_id, menu_id, code, name, type, sort, status, create_time, update_time)
SELECT CASE m.tenant_id WHEN @default_tenant_id THEN x.id WHEN '0' THEN CONCAT('F', SUBSTRING(x.id, 2))
       ELSE REPLACE(UUID(), '-', '') END,
    m.tenant_id, m.id, x.code, x.name, x.type, x.sort, 1, NOW(), NOW()
FROM auth_menu m
JOIN (
    SELECT '0196dbe0a6f17000a000000000000271' id, 'AUTH_RECIPIENT_SCHEME' menu_code,
        'AUTH_RECIPIENT_SCHEME_VIEW' code, '查看选人方案' name, 'query' type, 1 sort
    UNION ALL SELECT '0196dbe0a6f17000a000000000000272', 'AUTH_RECIPIENT_SCHEME', 'AUTH_RECIPIENT_SCHEME_MANAGE', '管理选人方案', 'edit', 2
    UNION ALL SELECT '0196dbe0a6f17000a000000000000273', 'NOTIFY_DELIVERY_TARGET', 'NOTIFY_DELIVERY_TARGET_CREATE', '新增投递目标', 'add', 1
    UNION ALL SELECT '0196dbe0a6f17000a000000000000274', 'NOTIFY_DELIVERY_TARGET', 'NOTIFY_DELIVERY_TARGET_EDIT', '编辑投递目标', 'edit', 2
    UNION ALL SELECT '0196dbe0a6f17000a000000000000275', 'NOTIFY_DELIVERY_TARGET', 'NOTIFY_DELIVERY_TARGET_DELETE', '删除投递目标', 'delete', 3
    UNION ALL SELECT '0196dbe0a6f17000a000000000000276', 'NOTIFY_DELIVERY_TARGET', 'NOTIFY_DELIVERY_TARGET_QUERY', '查询投递目标', 'query', 4
) x ON x.menu_code = m.code
WHERE NOT EXISTS (SELECT 1 FROM auth_button b WHERE b.tenant_id = m.tenant_id AND b.code = x.code);

INSERT INTO auth_permission (id, tenant_id, subject_type, subject_id, resource_type, resource_id, effect, scope, create_time, update_time)
SELECT REPLACE(UUID(), '-', ''), r.tenant_id, 'ROLE', r.id, x.resource_type, x.resource_id, 'Allow', 'ALL', NOW(), NOW()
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
