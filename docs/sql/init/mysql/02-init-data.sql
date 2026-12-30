-- ============================================================================
-- Nebula - Database Initial Data Script
-- File: 02-init-data.sql
-- Purpose: Initialize all module seed data (MySQL)
-- Usage: mysql -u root -p nebula < 02-init-data.sql
-- Notes:
--   1. Target database: MySQL 8.0.19+.
--   2. Execute this script after 01-init-structure.sql.
--   3. SQL sections are grouped by module for easier future maintenance.
-- ============================================================================

SET NAMES utf8mb4;

-- ============================================================================
-- Module: auth
-- Source: auth/02-auth-init-data-mysql.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- auth-core / built-in seed constants
-- ----------------------------------------------------------------------------
-- platform admin person id : 0194f3c8b6b77c0d91a7d9af9c7d0101（不绑定租户）
-- admin user id      : 0194f3c8b6b77c0d91a7d9af9c7d0001
-- admin person id    : 0194f3c8b6b77c0d91a7d9af9c7d0102
-- admin person-user  : 0194f3c8b6b77c0d91a7d9af9c7d0103
-- admin role id      : 0194f3c8b6b77c0d91a7d9af9c7d0002
-- root org id        : 0194f3c8b6b77c0d91a7d9af9c7d0003
-- user-role relation : 0194f3c8b6b77c0d91a7d9af9c7d0004
-- user-org relation  : 0194f3c8b6b77c0d91a7d9af9c7d0005
-- system template admin user : F194f3c8b6b77c0d91a7d9af9c7d0001
-- system template admin role : F194f3c8b6b77c0d91a7d9af9c7d0002
-- system template root org   : F194f3c8b6b77c0d91a7d9af9c7d0003


-- ----------------------------------------------------------------------------
-- auth-core / tenant & platform account seed data
-- default tenant id : 0194f3c8b6b77c0d91a7d9af9c7d0100
-- platform scope id : 0（平台行，不是租户）
-- 内置账号 platformadmin：platform_admin=1，不绑定任何租户（没有 auth_user / auth_person_user 关联），
-- 只能通过控制平面 /api/auth/platform-login 取得 PLATFORM 会话；单租户模式下没有租户数据可见性。
-- 内置账号 admin：platform_admin=0，绑定默认租户的 ADMIN 成员（auth_user + auth_person_user）。
-- 两个账号初始密码均为 12345678（password 列为 BCrypt 哈希）；重复执行不覆盖既有凭证。
-- ----------------------------------------------------------------------------
INSERT INTO auth_tenant (
    id, code, name, status, logo, contact_email, settings_json, create_time, update_time
) VALUES
    ('0194f3c8b6b77c0d91a7d9af9c7d0100', 'default', 'Default Tenant', 'ACTIVE', NULL, 'admin@nebula.local', NULL, NOW(), NOW())
AS new_values ON DUPLICATE KEY UPDATE
    name = new_values.name,
    status = new_values.status,
    contact_email = new_values.contact_email,
    update_time = new_values.update_time;

SET @default_tenant_id = (SELECT id FROM auth_tenant WHERE code = 'default' LIMIT 1);

INSERT INTO auth_person (
    id, username, display_name, password, credentials_activated, status, platform_admin,
    create_time, update_time
) VALUES
    ('0194f3c8b6b77c0d91a7d9af9c7d0101', 'platformadmin', 'Platform Administrator',
     '$2a$10$qn2rd.nag3iM6Qr0cb9O5eq/g9pkBR1uJBzkKEYcEqBIL4nOurBOy', 1, 'ACTIVE', 1, NOW(), NOW()),
    ('0194f3c8b6b77c0d91a7d9af9c7d0102', 'admin', 'Administrator',
     '$2a$10$qn2rd.nag3iM6Qr0cb9O5eq/g9pkBR1uJBzkKEYcEqBIL4nOurBOy', 1, 'ACTIVE', 0, NOW(), NOW())
ON DUPLICATE KEY UPDATE id = auth_person.id;


-- ----------------------------------------------------------------------------
-- auth-core / role seed data
-- ----------------------------------------------------------------------------
INSERT INTO auth_role (
    id, tenant_id, code, name, description, status, create_time, update_time
) VALUES (
    '0194f3c8b6b77c0d91a7d9af9c7d0002', @default_tenant_id,
    'ADMIN',
    'Administrator',
    'Built-in administrator role',
    1,
    NOW(),
    NOW()
) AS new_values ON DUPLICATE KEY UPDATE
    name = new_values.name,
    description = new_values.description,
    status = new_values.status,
    update_time = new_values.update_time;

-- ----------------------------------------------------------------------------
-- auth-core / organization seed data
-- ----------------------------------------------------------------------------
INSERT INTO auth_org (
    id, tenant_id, name, parent_id, path, sort, code, type, status, create_time, update_time
) VALUES (
    '0194f3c8b6b77c0d91a7d9af9c7d0003', @default_tenant_id,
    'Nebula',
    NULL,
    '/',
    1,
    'ROOT',
    'COMPANY',
    1,
    NOW(),
    NOW()
) AS new_values ON DUPLICATE KEY UPDATE
    name = new_values.name,
    path = new_values.path,
    sort = new_values.sort,
    type = new_values.type,
    status = new_values.status,
    update_time = new_values.update_time;

-- ----------------------------------------------------------------------------
-- auth-core / default tenant administrator membership
-- ----------------------------------------------------------------------------
INSERT INTO auth_user (
    id, tenant_id, nickname, avatar, email, phone, status, create_time, update_time
) VALUES (
    '0194f3c8b6b77c0d91a7d9af9c7d0001', @default_tenant_id,
    'Administrator',
    NULL,
    'admin@nebula.local',
    NULL,
    1,
    NOW(),
    NOW()
) ON DUPLICATE KEY UPDATE id = auth_user.id;

INSERT INTO auth_person_user (
    id, person_id, tenant_id, user_id, link_status, link_source, verified_at, create_time, update_time
) VALUES (
    '0194f3c8b6b77c0d91a7d9af9c7d0103',
    '0194f3c8b6b77c0d91a7d9af9c7d0102', @default_tenant_id,
    '0194f3c8b6b77c0d91a7d9af9c7d0001',
    'ACTIVE', 'ADMIN', NOW(), NOW(), NOW()
) ON DUPLICATE KEY UPDATE id = auth_person_user.id;

-- ----------------------------------------------------------------------------
-- auth-core / relation seed data
-- ----------------------------------------------------------------------------
INSERT INTO auth_user_role (
    id, tenant_id, user_id, role_id, create_time, update_time
) VALUES (
    '0194f3c8b6b77c0d91a7d9af9c7d0004', @default_tenant_id,
    '0194f3c8b6b77c0d91a7d9af9c7d0001',
    '0194f3c8b6b77c0d91a7d9af9c7d0002',
    NOW(),
    NOW()
) AS new_values ON DUPLICATE KEY UPDATE
    update_time = new_values.update_time;

INSERT INTO auth_user_org (
    id, tenant_id, user_id, org_id, is_main_org, create_time, update_time
) VALUES (
    '0194f3c8b6b77c0d91a7d9af9c7d0005', @default_tenant_id,
    '0194f3c8b6b77c0d91a7d9af9c7d0001',
    '0194f3c8b6b77c0d91a7d9af9c7d0003',
    1,
    NOW(),
    NOW()
) AS new_values ON DUPLICATE KEY UPDATE
    is_main_org = new_values.is_main_org,
    update_time = new_values.update_time;

-- ----------------------------------------------------------------------------
-- auth-core / menu seed data
-- Using INSERT ... ON DUPLICATE KEY UPDATE for MySQL
-- ----------------------------------------------------------------------------
DELETE FROM auth_permission
WHERE tenant_id = @default_tenant_id
  AND resource_type = 'MENU'
  AND resource_id = '0196dbe0a6f17000a000000000000023';

DELETE FROM auth_menu
WHERE tenant_id = @default_tenant_id
  AND (id = '0196dbe0a6f17000a000000000000023'
   OR code = 'NOTIFY_SEND');

-- 「站内消息」管理菜单没有对应的前端页面（菜单组件注册表里没有 SiteMessagePage），
-- 已从种子菜单中移除；MySQL 侧本就没有这一行，保留这段是为了与 postgresql 方言脚本对齐，
-- 并清理任何历史环境里残留的同名行。按 tenant_id + code 删除，避免误伤其他租户或 id 已改作他用的环境。
DELETE FROM auth_permission
WHERE tenant_id = @default_tenant_id
  AND resource_type = 'MENU'
  AND resource_id IN (
    SELECT id FROM auth_menu
    WHERE tenant_id = @default_tenant_id
      AND code = 'NOTIFY_SITE_MESSAGE'
  );

DELETE FROM auth_menu
WHERE tenant_id = @default_tenant_id
  AND code = 'NOTIFY_SITE_MESSAGE';

INSERT INTO auth_menu (
    id, tenant_id, name, parent_id, path, sort, code, icon, component, type, status,
    hidden, external_url, visible_in_breadcrumb, visible_in_tab,
    active_menu_path, remark, create_time, update_time
) VALUES
    -- Dashboard
    (
        '0196dbe0a6f17000a000000000000001', @default_tenant_id,
        'Dashboard',
        NULL,
        '/dashboard',
        1,
        'dashboard',
        'DashboardOutlined',
        'DashboardPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        'Built-in dashboard menu',
        NOW(),
        NOW()
    ),
    -- 系统管理 (一级菜单组)
    (
        '0196dbe0a6f17000a000000000000002', @default_tenant_id,
        '系统管理',
        NULL,
        '/system',
        100,
        'system-management',
        'SettingOutlined',
        NULL,
        'CATALOG',
        1,
        0,
        NULL,
        1,
        0,
        NULL,
        'Built-in system management catalog menu',
        NOW(),
        NOW()
    ),
    -- 运营管理 (二级菜单组)
    (
        '0196dbe0a6f17000a000000000000003', @default_tenant_id,
        '运营管理',
        '0196dbe0a6f17000a000000000000002',
        '/system/operation',
        11,
        'system-operation',
        'TeamOutlined',
        NULL,
        'CATALOG',
        1,
        0,
        NULL,
        1,
        0,
        NULL,
        'Built-in operation management catalog menu',
        NOW(),
        NOW()
    ),
    -- 用户管理
    (
        '0196dbe0a6f17000a000000000000004', @default_tenant_id,
        '用户管理',
        '0196dbe0a6f17000a000000000000003',
        '/system/operation/user',
        12,
        'system-operation-user',
        'UserOutlined',
        'UserManagementPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        'Built-in user management menu',
        NOW(),
        NOW()
    ),
    -- 组织管理
    (
        '0196dbe0a6f17000a000000000000005', @default_tenant_id,
        '组织管理',
        '0196dbe0a6f17000a000000000000003',
        '/system/operation/org',
        13,
        'system-operation-org',
        'ApartmentOutlined',
        'OrgManagementPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        'Built-in organization management menu',
        NOW(),
        NOW()
    ),
    -- 角色管理
    (
        '0196dbe0a6f17000a000000000000006', @default_tenant_id,
        '角色管理',
        '0196dbe0a6f17000a000000000000003',
        '/system/operation/role',
        14,
        'system-operation-role',
        'UserSwitchOutlined',
        'RoleManagementPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        'Built-in role management menu',
        NOW(),
        NOW()
    ),
    -- 菜单管理
    (
        '0196dbe0a6f17000a000000000000007', @default_tenant_id,
        '菜单管理',
        '0196dbe0a6f17000a000000000000003',
        '/system/operation/menu',
        15,
        'system-operation-menu',
        'MenuOutlined',
        'MenuManagementPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        'Built-in menu management menu',
        NOW(),
        NOW()
    ),
    -- 按钮管理
    (
        '0196dbe0a6f17000a000000000000008', @default_tenant_id,
        '按钮管理',
        '0196dbe0a6f17000a000000000000003',
        '/system/operation/button',
        16,
        'system-operation-button',
        'AppstoreOutlined',
        'ButtonManagementPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        'Built-in button management menu',
        NOW(),
        NOW()
    ),
    -- 选人方案
    (
        '0196dbe0a6f17000a000000000000036', @default_tenant_id,
        '选人方案',
        '0196dbe0a6f17000a000000000000003',
        '/system/operation/recipient-scheme',
        17,
        'AUTH_RECIPIENT_SCHEME',
        'TeamOutlined',
        'RecipientSchemeManagementPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        '内建选人方案管理菜单',
        NOW(),
        NOW()
    ),
    -- 通知管理 (二级菜单组)
    (
        '0196dbe0a6f17000a000000000000020', @default_tenant_id,
        '通知管理',
        '0196dbe0a6f17000a000000000000002',
        '/system/notify',
        17,
        'system-notify',
        'BellOutlined',
        NULL,
        'CATALOG',
        1,
        0,
        NULL,
        1,
        0,
        NULL,
        'Built-in notify management catalog menu',
        NOW(),
        NOW()
    ),
    -- 通知模板
    (
        '0196dbe0a6f17000a000000000000021', @default_tenant_id,
        '通知模板',
        '0196dbe0a6f17000a000000000000020',
        '/system/notify/template',
        18,
        'NOTIFY_TEMPLATE',
        'FileTextOutlined',
        'TemplateManagementPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        'Built-in notify template management menu',
        NOW(),
        NOW()
    ),
    -- 公告管理
    (
        '0196dbe0a6f17000a000000000000022', @default_tenant_id,
        '公告管理',
        '0196dbe0a6f17000a000000000000020',
        '/system/notify/announcement',
        19,
        'NOTIFY_ANNOUNCEMENT',
        'NotificationOutlined',
        'AnnouncementManagementPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        'Built-in announcement management menu',
        NOW(),
        NOW()
    ),
    -- 通知记录
    (
        '0196dbe0a6f17000a000000000000024', @default_tenant_id,
        '通知记录',
        '0196dbe0a6f17000a000000000000020',
        '/system/notify/record',
        20,
        'NOTIFY_RECORD',
        'HistoryOutlined',
        'NotifyRecordPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        'Built-in notify record menu',
        NOW(),
        NOW()
    ),
    -- 渠道目标
    (
        '0196dbe0a6f17000a000000000000028', @default_tenant_id,
        '渠道目标',
        '0196dbe0a6f17000a000000000000020',
        '/system/notify/channel-target',
        22,
        'NOTIFY_CHANNEL_TARGET',
        'LinkOutlined',
        'ChannelTargetManagementPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        'Built-in notify channel target management menu',
        NOW(),
        NOW()
    ),
    -- 投递目标
    (
        '0196dbe0a6f17000a000000000000037', @default_tenant_id,
        '投递目标',
        '0196dbe0a6f17000a000000000000020',
        '/system/notify/delivery-target',
        24,
        'NOTIFY_DELIVERY_TARGET',
        'SendOutlined',
        'DeliveryTargetManagementPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        '内建通知投递目标管理菜单',
        NOW(),
        NOW()
    ),
    -- 通知类别
    (
        '0196dbe0a6f17000a000000000000030', @default_tenant_id,
        '通知类别',
        '0196dbe0a6f17000a000000000000020',
        '/system/notify/category',
        23,
        'NOTIFY_CATEGORY',
        'TagsOutlined',
        'CategoryManagementPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        'Built-in notify category management menu',
        NOW(),
        NOW()
    ),
    -- 权限管理 (二级菜单组)
    (
        '0196dbe0a6f17000a000000000000009', @default_tenant_id,
        '权限管理',
        '0196dbe0a6f17000a000000000000002',
        '/system/permission',
        20,
        'system-permission',
        'SafetyCertificateOutlined',
        NULL,
        'CATALOG',
        1,
        0,
        NULL,
        1,
        0,
        NULL,
        'Built-in permission management catalog menu',
        NOW(),
        NOW()
    ),
    -- 菜单权限
    (
        '0196dbe0a6f17000a000000000000010', @default_tenant_id,
        '菜单权限',
        '0196dbe0a6f17000a000000000000009',
        '/system/permission/menu-permission',
        21,
        'system-permission-menu',
        'LockOutlined',
        'MenuPermissionPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        'Built-in menu permission page',
        NOW(),
        NOW()
    ),
    -- 按钮权限
    (
        '0196dbe0a6f17000a000000000000019', @default_tenant_id,
        '按钮权限',
        '0196dbe0a6f17000a000000000000009',
        '/system/permission/button-permission',
        22,
        'system-permission-button',
        'SafetyCertificateOutlined',
        'ButtonPermissionPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        'Built-in button permission page',
        NOW(),
        NOW()
    ),
    -- 系统配置 (二级菜单组)
    (
        '0196dbe0a6f17000a000000000000011', @default_tenant_id,
        '系统配置',
        '0196dbe0a6f17000a000000000000002',
        '/system/config',
        30,
        'system-config',
        'ToolOutlined',
        NULL,
        'CATALOG',
        1,
        0,
        NULL,
        1,
        0,
        NULL,
        'Built-in system configuration catalog menu',
        NOW(),
        NOW()
    ),
    -- 字典管理
    (
        '0196dbe0a6f17000a000000000000012', @default_tenant_id,
        '字典管理',
        '0196dbe0a6f17000a000000000000011',
        '/system/config/dict',
        31,
        'system-config-dict',
        'BookOutlined',
        'DictManagementPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        'Built-in dictionary management menu',
        NOW(),
        NOW()
    ),
    -- 参数管理
    (
        '0196dbe0a6f17000a000000000000013', @default_tenant_id,
        '参数管理',
        '0196dbe0a6f17000a000000000000011',
        '/system/config/param',
        32,
        'system-config-param',
        'SettingOutlined',
        'ParamManagementPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        'Built-in parameter management menu',
        NOW(),
        NOW()
    ),
    -- 高级配置
    (
        '0196dbe0a6f17000a000000000000014', @default_tenant_id,
        '高级配置',
        '0196dbe0a6f17000a000000000000011',
        '/system/config/general',
        33,
        'system-config-general',
        'ControlOutlined',
        'GeneralConfigPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        'Built-in general configuration menu',
        NOW(),
        NOW()
    ),
    -- 存储管理（正式文件列表：下载、分享、删除）
    (
        '0196dbe0a6f17000a000000000000033', @default_tenant_id,
        '存储管理',
        '0196dbe0a6f17000a000000000000002',
        '/system/storage',
        35,
        'STORAGE_FILE_MANAGEMENT',
        'DatabaseOutlined',
        'StorageFileManagementPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        '当前租户正式文件列表：支持下载、生成分享链接、删除（删除只解除记录，内容按引用计数回收）',
        NOW(),
        NOW()
    ),
    -- 系统监控 (二级菜单组)
    (
        '0196dbe0a6f17000a000000000000015', @default_tenant_id,
        '系统监控',
        '0196dbe0a6f17000a000000000000002',
        '/system/monitor',
        40,
        'system-monitor',
        'MonitorOutlined',
        NULL,
        'CATALOG',
        1,
        0,
        NULL,
        1,
        0,
        NULL,
        'Built-in system monitoring catalog menu',
        NOW(),
        NOW()
    ),
    -- 审计日志
    (
        '0196dbe0a6f17000a000000000000016', @default_tenant_id,
        '审计日志',
        '0196dbe0a6f17000a000000000000015',
        '/system/monitor/audit-log',
        41,
        'system-monitor-audit-log',
        'FileSearchOutlined',
        'AuditLogPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        'Built-in audit log menu',
        NOW(),
        NOW()
    ),
    -- 定时任务
    (
        '0196dbe0a6f17000a000000000000017', @default_tenant_id,
        '定时任务',
        '0196dbe0a6f17000a000000000000015',
        '/system/monitor/scheduled-task',
        42,
        'system-monitor-scheduled-task',
        'ClockCircleOutlined',
        'ScheduledTaskPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        'Built-in scheduled task menu',
        NOW(),
        NOW()
    ),
    -- 事件记录
    (
        '0196dbe0a6f17000a000000000000018', @default_tenant_id,
        '事件记录',
        '0196dbe0a6f17000a000000000000015',
        '/system/monitor/event-log',
        43,
        'system-monitor-event-log',
        'HistoryOutlined',
        'EventLogPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        'Built-in event log menu',
        NOW(),
        NOW()
    ),
    -- 缓存管理
    (
        '0196dbe0a6f17000a000000000000026', @default_tenant_id,
        '缓存管理',
        '0196dbe0a6f17000a000000000000015',
        '/system/monitor/cache-management',
        44,
        'system-monitor-cache-management',
        'DatabaseOutlined',
        'CacheManagementPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        'Built-in cache management menu',
        NOW(),
        NOW()
    ),
    -- 在线用户
    (
        '0196dbe0a6f17000a000000000000027', @default_tenant_id,
        '在线用户',
        '0196dbe0a6f17000a000000000000015',
        '/system/monitor/online-user',
        45,
        'system-monitor-online-user',
        'TeamOutlined',
        'OnlineUserPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        'Built-in online user menu',
        NOW(),
        NOW()
    ),
    -- 登录日志
    (
        '0196dbe0a6f17000a000000000000029', @default_tenant_id,
        '登录日志',
        '0196dbe0a6f17000a000000000000015',
        '/system/monitor/login-log',
        46,
        'system-monitor-login-log',
        'LoginOutlined',
        'LoginLogPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        'Built-in login log menu',
        NOW(),
        NOW()
    ),
    -- 接口管理（接口权限登记，按模块分组）
    (
        '0196dbe0a6f17000a000000000000025', @default_tenant_id,
        '接口管理',
        '0196dbe0a6f17000a000000000000003',
        '/system/operation/api',
        17,
        'system-operation-api',
        'ApiOutlined',
        'ApiManagementPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        'Built-in api permission registry menu',
        NOW(),
        NOW()
    ),
    -- 接口权限（把接口权限授予主体）
    (
        '0196dbe0a6f17000a000000000000031', @default_tenant_id,
        '接口权限',
        '0196dbe0a6f17000a000000000000009',
        '/system/permission/api-permission',
        23,
        'system-permission-api',
        'KeyOutlined',
        'ApiPermissionPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        'Built-in api permission assignment page',
        NOW(),
        NOW()
    ),
    -- 国际化文案（高级配置 → 国际化文案：FRONTEND 界面文案与 BACKEND 错误消息的租户覆写管理）
    (
        '0196dbe0a6f17000a000000000000034', @default_tenant_id,
        '国际化文案',
        '0196dbe0a6f17000a000000000000014',
        '/system/config/i18n',
        34,
        'system-config-i18n',
        'TranslationOutlined',
        'I18nMessageManagementPage',
        'MENU',
        1,
        0,
        NULL,
        1,
        1,
        NULL,
        'Tabs: FRONTEND 界面文案 / BACKEND 错误消息；列表按 scope/locale/module/keyword 筛选，编辑与删除恢复基线',
        NOW(),
        NOW()
    )
AS new_values ON DUPLICATE KEY UPDATE
    name = new_values.name,
    parent_id = new_values.parent_id,
    path = new_values.path,
    sort = new_values.sort,
    icon = new_values.icon,
    component = new_values.component,
    type = new_values.type,
    status = new_values.status,
    hidden = new_values.hidden,
    external_url = new_values.external_url,
    visible_in_breadcrumb = new_values.visible_in_breadcrumb,
    visible_in_tab = new_values.visible_in_tab,
    active_menu_path = new_values.active_menu_path,
    remark = new_values.remark,
    update_time = new_values.update_time;

-- 内置按钮（认证 / 通知 / 参数 / 调度 / 前端）
-- menu_id 必须指向真实存在的菜单：按钮权限页按菜单树逐个菜单拉取按钮，
-- menu_id 指向不存在的菜单会让按钮在授权页不可见、授不出去（静默失败）。
-- 新增按钮码时三件事缺一不可：所属模块的 *ButtonCodes 定义常量、控制器方法加
-- @NebulaPermission、在此处或对应版本增量脚本里登记同名 code 与真实 menu_id。
INSERT INTO auth_button (
    id, tenant_id, menu_id, code, name, type, sort, status, create_time, update_time
) VALUES
    ('0196dbe0a6f17000a000000000000201', @default_tenant_id, '0196dbe0a6f17000a000000000000004', 'AUTH_USER_CREATE', '新增用户', 'add', 1, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000202', @default_tenant_id, '0196dbe0a6f17000a000000000000004', 'AUTH_USER_EDIT', '编辑用户', 'edit', 2, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000203', @default_tenant_id, '0196dbe0a6f17000a000000000000004', 'AUTH_USER_ASSIGN', '分配用户角色组织', 'assign', 3, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000204', @default_tenant_id, '0196dbe0a6f17000a000000000000004', 'AUTH_USER_RESET_PASSWORD', '重置用户密码', 'reset-password', 4, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000205', @default_tenant_id, '0196dbe0a6f17000a000000000000004', 'AUTH_USER_CHANGE_PASSWORD', '修改用户密码', 'change-password', 5, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000206', @default_tenant_id, '0196dbe0a6f17000a000000000000004', 'AUTH_USER_DELETE', '删除用户', 'delete', 6, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000207', @default_tenant_id, '0196dbe0a6f17000a000000000000006', 'AUTH_ROLE_CREATE', '新增角色', 'add', 1, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000208', @default_tenant_id, '0196dbe0a6f17000a000000000000006', 'AUTH_ROLE_EDIT', '编辑角色', 'edit', 2, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000209', @default_tenant_id, '0196dbe0a6f17000a000000000000006', 'AUTH_ROLE_DELETE', '删除角色', 'delete', 3, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000210', @default_tenant_id, '0196dbe0a6f17000a000000000000005', 'AUTH_ORG_CREATE', '新增组织', 'add', 1, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000211', @default_tenant_id, '0196dbe0a6f17000a000000000000005', 'AUTH_ORG_EDIT', '编辑组织', 'edit', 2, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000212', @default_tenant_id, '0196dbe0a6f17000a000000000000005', 'AUTH_ORG_DELETE', '删除组织', 'delete', 3, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000213', @default_tenant_id, '0196dbe0a6f17000a000000000000007', 'AUTH_MENU_CREATE', '新增菜单', 'add', 1, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000214', @default_tenant_id, '0196dbe0a6f17000a000000000000007', 'AUTH_MENU_EDIT', '编辑菜单', 'edit', 2, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000215', @default_tenant_id, '0196dbe0a6f17000a000000000000007', 'AUTH_MENU_DELETE', '删除菜单', 'delete', 3, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000216', @default_tenant_id, '0196dbe0a6f17000a000000000000008', 'AUTH_BUTTON_CREATE', '新增按钮', 'add', 1, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000217', @default_tenant_id, '0196dbe0a6f17000a000000000000008', 'AUTH_BUTTON_EDIT', '编辑按钮', 'edit', 2, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000218', @default_tenant_id, '0196dbe0a6f17000a000000000000008', 'AUTH_BUTTON_DELETE', '删除按钮', 'delete', 3, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000301', @default_tenant_id, '0196dbe0a6f17000a000000000000025', 'AUTH_API_CREATE', '新增接口权限', 'add', 1, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000302', @default_tenant_id, '0196dbe0a6f17000a000000000000025', 'AUTH_API_EDIT', '编辑接口权限', 'edit', 2, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000303', @default_tenant_id, '0196dbe0a6f17000a000000000000025', 'AUTH_API_DELETE', '删除接口权限', 'delete', 3, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000219', @default_tenant_id, '0196dbe0a6f17000a000000000000019', 'AUTH_PERMISSION_CREATE', '新增授权', 'add', 1, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000220', @default_tenant_id, '0196dbe0a6f17000a000000000000019', 'AUTH_PERMISSION_EDIT', '编辑授权', 'edit', 2, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000221', @default_tenant_id, '0196dbe0a6f17000a000000000000019', 'AUTH_PERMISSION_DELETE', '删除授权', 'delete', 3, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000222', @default_tenant_id, '0196dbe0a6f17000a000000000000010', 'AUTH_DATA_SCOPE_CREATE', '新增数据范围', 'add', 4, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000223', @default_tenant_id, '0196dbe0a6f17000a000000000000010', 'AUTH_DATA_SCOPE_EDIT', '编辑数据范围', 'edit', 5, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000224', @default_tenant_id, '0196dbe0a6f17000a000000000000010', 'AUTH_DATA_SCOPE_DELETE', '删除数据范围', 'delete', 6, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000225', @default_tenant_id, '0196dbe0a6f17000a000000000000027', 'AUTH_ONLINE_USER_KICK_OUT', '踢出在线用户', 'kick-out', 1, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000226', @default_tenant_id, '0196dbe0a6f17000a000000000000027', 'AUTH_ONLINE_USER_KICK_OUT_ALL', '踢出用户全部会话', 'kick-out-all', 2, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000271', @default_tenant_id, '0196dbe0a6f17000a000000000000036', 'AUTH_RECIPIENT_SCHEME_VIEW', '查看选人方案', 'query', 1, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000272', @default_tenant_id, '0196dbe0a6f17000a000000000000036', 'AUTH_RECIPIENT_SCHEME_MANAGE', '管理选人方案', 'edit', 2, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000273', @default_tenant_id, '0196dbe0a6f17000a000000000000037', 'NOTIFY_DELIVERY_TARGET_CREATE', '新增投递目标', 'add', 1, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000274', @default_tenant_id, '0196dbe0a6f17000a000000000000037', 'NOTIFY_DELIVERY_TARGET_EDIT', '编辑投递目标', 'edit', 2, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000275', @default_tenant_id, '0196dbe0a6f17000a000000000000037', 'NOTIFY_DELIVERY_TARGET_DELETE', '删除投递目标', 'delete', 3, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000276', @default_tenant_id, '0196dbe0a6f17000a000000000000037', 'NOTIFY_DELIVERY_TARGET_QUERY', '查询投递目标', 'query', 4, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000101', @default_tenant_id, '0196dbe0a6f17000a000000000000028', 'NOTIFY_CHANNEL_TARGET_CREATE', '新增渠道目标', 'add', 1, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000102', @default_tenant_id, '0196dbe0a6f17000a000000000000028', 'NOTIFY_CHANNEL_TARGET_EDIT', '编辑渠道目标', 'edit', 2, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000103', @default_tenant_id, '0196dbe0a6f17000a000000000000028', 'NOTIFY_CHANNEL_TARGET_DELETE', '删除渠道目标', 'delete', 3, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000104', @default_tenant_id, '0196dbe0a6f17000a000000000000030', 'NOTIFY_CATEGORY_CREATE', '新增通知类别', 'add', 1, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000105', @default_tenant_id, '0196dbe0a6f17000a000000000000030', 'NOTIFY_CATEGORY_EDIT', '编辑通知类别', 'edit', 2, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000106', @default_tenant_id, '0196dbe0a6f17000a000000000000030', 'NOTIFY_CATEGORY_DELETE', '删除通知类别', 'delete', 3, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000107', @default_tenant_id, '0196dbe0a6f17000a000000000000030', 'NOTIFY_CATEGORY_QUERY', '查询通知类别', 'query', 4, 1, NOW(), NOW()),
    -- 通知模块其余按钮
    ('0196dbe0a6f17000a000000000000108', @default_tenant_id, '0196dbe0a6f17000a000000000000021', 'NOTIFY_TEMPLATE_MANAGE', '管理通知模板', 'edit', 1, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000109', @default_tenant_id, '0196dbe0a6f17000a000000000000021', 'NOTIFY_SEND', '发送通知', 'send', 2, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a00000000000010a', @default_tenant_id, '0196dbe0a6f17000a000000000000022', 'NOTIFY_ANNOUNCEMENT_MANAGE', '管理公告', 'edit', 1, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a00000000000010b', @default_tenant_id, '0196dbe0a6f17000a000000000000024', 'NOTIFY_RECORD_VIEW', '查看通知记录', 'query', 1, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a00000000000010d', @default_tenant_id, '0196dbe0a6f17000a000000000000024', 'NOTIFY_RECORD_DELETE', '删除通知记录', 'delete', 2, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a00000000000010c', @default_tenant_id, '0196dbe0a6f17000a000000000000028', 'NOTIFY_CHANNEL_TARGET_QUERY', '查询渠道目标', 'query', 4, 1, NOW(), NOW()),
    -- 参数模块按钮
    ('0196dbe0a6f17000a000000000000501', @default_tenant_id, '0196dbe0a6f17000a000000000000013', 'PARAM_CREATE', '新增参数', 'add', 1, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000502', @default_tenant_id, '0196dbe0a6f17000a000000000000013', 'PARAM_UPDATE', '编辑参数', 'edit', 2, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000503', @default_tenant_id, '0196dbe0a6f17000a000000000000013', 'PARAM_DELETE', '删除参数', 'delete', 3, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000504', @default_tenant_id, '0196dbe0a6f17000a000000000000014', 'PARAM_GENERAL_CONFIG_EDIT', '编辑高级配置', 'edit', 1, 1, NOW(), NOW()),
    -- 调度模块按钮
    ('0196dbe0a6f17000a000000000000601', @default_tenant_id, '0196dbe0a6f17000a000000000000017', 'SCHEDULER_JOB_MANAGE', '管理定时任务', 'edit', 1, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000602', @default_tenant_id, '0196dbe0a6f17000a000000000000017', 'SCHEDULER_JOB_TRIGGER', '手动触发任务', 'trigger', 2, 1, NOW(), NOW()),
    -- 前端模块按钮
    ('0196dbe0a6f17000a000000000000701', @default_tenant_id, '0196dbe0a6f17000a000000000000026', 'FRONTEND_CACHE_DELETE', '清除前端缓存', 'delete', 1, 1, NOW(), NOW()),
    -- 高级配置 → 企业设置（原独立菜单 TENANT_ENTERPRISE_SETTINGS 并入本页）
    ('0196dbe0a6f17000a000000000000801', @default_tenant_id, '0196dbe0a6f17000a000000000000014', 'TENANT_PROFILE_QUERY', '查询企业资料', 'query', 2, 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000802', @default_tenant_id, '0196dbe0a6f17000a000000000000014', 'TENANT_PROFILE_UPDATE', '编辑企业资料', 'edit', 3, 1, NOW(), NOW()),
    -- 高级配置 → 存储（存储后端与上传策略在同一页维护，保存按钮走按钮权限码）
    ('0196dbe0a6f17000a000000000000803', @default_tenant_id, '0196dbe0a6f17000a000000000000014', 'STORAGE_SETTINGS_UPDATE', '保存存储配置', 'edit', 4, 1, NOW(), NOW()),
    -- 高级配置 → 国际化文案（保存覆写与删除恢复基线是同一个按钮权限：两处入口改同一份数据）
    ('0196dbe0a6f17000a000000000000804', @default_tenant_id, '0196dbe0a6f17000a000000000000034', 'FRONTEND_I18N_MESSAGE_EDIT', '编辑国际化文案', 'edit', 1, 1, NOW(), NOW())
AS new_values ON DUPLICATE KEY UPDATE
    menu_id = new_values.menu_id,
    name = new_values.name,
    type = new_values.type,
    sort = new_values.sort,
    status = new_values.status,
    update_time = new_values.update_time;

-- ----------------------------------------------------------------------------
-- auth-core / 接口权限种子数据
-- 这些权限码没有对应的界面控件，只做服务端准入，因此登记在 auth_api 而非 auth_button。
-- module 取值来自字典 param_module，供授权树分组展示。
-- 新增接口权限码时：在所属模块的 *ApiCodes 里定义常量、控制器上加 @NebulaApiPermission，
-- 并在此处（或对应的版本增量脚本）登记同名 code，缺一不可。
-- ----------------------------------------------------------------------------
INSERT INTO auth_api (
    id, tenant_id, code, name, module, sort, remark, status, create_time, update_time
) VALUES
    ('0196dbe0a6f17000a000000000000401', @default_tenant_id, 'AUDIT_RECORD_VIEW', '审计记录查询', 'audit', 1, '审计记录分页与详情查询；界面上没有"查询"按钮，属列表接口准入', 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000402', @default_tenant_id, 'PARAM_GENERAL_CONFIG_QUERY', '通用配置查询', 'param', 2, '通用配置读取；前端初始化时按需拉取', 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000403', @default_tenant_id, 'FRONTEND_APP_RELEASE_QUERY', '应用版本查询', 'frontend', 3, '应用版本分页与详情查询，供升级提示使用', 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000404', @default_tenant_id, 'STORAGE_FILE_QUERY', '文件查询与下载', 'storage', 4, '正式文件详情、分页、按业务实体列出、下载与下载位置解析共用的准入码', 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000405', @default_tenant_id, 'FRONTEND_CACHE_QUERY', '动态缓存查询', 'frontend', 5, '动态缓存列表查询；响应会回传缓存条目值，属管理端调试准入码', 1, NOW(), NOW()),
    -- 以下 10 个码代码侧用权限注解声明，但框架内没有对应管理端页面：
    -- auth_button 行挂不上菜单（部分码甚至没有种子行），管理端看不到也授不出去。
    -- 按 docs/spec/09-security.md 2.3.3 改判为接口权限：代码侧用 @NebulaApiPermission，登记行落 auth_api。
    ('0196dbe0a6f17000a000000000000406', @default_tenant_id, 'STORAGE_UPLOAD', '文件上传', 'storage', 6, '建上传任务、单文件上传、分片上传、完成与绑定共用的准入码；入口散落在各业务的 nebula-upload 组件里，无独立按钮', 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000407', @default_tenant_id, 'STORAGE_FILE_DELETE', '删除文件', 'storage', 7, '删除正式文件；入口在文件列表行内，无独立按钮', 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000408', @default_tenant_id, 'FRONTEND_CONFIG_SAVE', '保存前端配置', 'frontend', 8, '保存前端初始化配置；框架内暂无管理端页面，仅做服务端准入', 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000409', @default_tenant_id, 'FRONTEND_APP_RELEASE_CREATE', '新增应用版本', 'frontend', 9, '新增应用版本发布记录；框架内暂无管理端页面，仅做服务端准入', 1, NOW(), NOW()),
    ('0196dbe0a6f17000a00000000000040a', @default_tenant_id, 'FRONTEND_APP_RELEASE_EDIT', '编辑应用版本', 'frontend', 10, '编辑应用版本发布记录；框架内暂无管理端页面，仅做服务端准入', 1, NOW(), NOW()),
    ('0196dbe0a6f17000a00000000000040b', @default_tenant_id, 'FRONTEND_APP_RELEASE_DELETE', '删除应用版本', 'frontend', 11, '删除应用版本发布记录；框架内暂无管理端页面，仅做服务端准入', 1, NOW(), NOW()),
    ('0196dbe0a6f17000a00000000000040c', @default_tenant_id, 'NOTIFY_PUSH_DEVICE_QUERY', '查询推送设备', 'notify', 12, '管理端查看全系统推送设备；面向当前用户的设备接口不加权限码', 1, NOW(), NOW()),
    ('0196dbe0a6f17000a00000000000040d', @default_tenant_id, 'NOTIFY_PUSH_TEST', '测试推送', 'notify', 13, '向指定用户或设备发起测试推送；会向真实终端下发通知，属运营动作', 1, NOW(), NOW()),
    ('0196dbe0a6f17000a00000000000040e', @default_tenant_id, 'STORAGE_SETTINGS_QUERY', '读取存储配置', 'storage', 14, '高级配置 → 存储 tab 读取两层配置；页面上没有独立查询按钮，属列表接口准入', 1, NOW(), NOW()),
    ('0196dbe0a6f17000a00000000000040f', @default_tenant_id, 'STORAGE_UPLOAD_TASK_DELETE', '删除临时上传任务', 'storage', 15, '删除临时上传任务及临时内容；不删除绑定后的正式文件', 1, NOW(), NOW()),
    ('0196dbe0a6f17000a000000000000410', @default_tenant_id, 'FRONTEND_I18N_MESSAGE_QUERY', '查询国际化文案', 'frontend', 16, '国际化覆写列表与后端基线条目读取共用；页面上没有独立查询按钮，属列表接口准入', 1, NOW(), NOW())
AS new_values ON DUPLICATE KEY UPDATE
    name = new_values.name,
    module = new_values.module,
    sort = new_values.sort,
    remark = new_values.remark,
    status = new_values.status,
    update_time = new_values.update_time;

-- ----------------------------------------------------------------------------
-- auth-core / 系统租户完整模板
-- 平台行不是租户：只保存菜单/按钮/API/角色/授权目录，新租户由 TenantProvisioningService 按 code 复制。
-- 使用 F 前缀生成平台行资源 ID；默认租户保留上面的固定 ID，二者互不覆盖。
-- ----------------------------------------------------------------------------
INSERT INTO auth_role (
    id, tenant_id, code, name, description, status, create_time, update_time
) VALUES (
    'F194f3c8b6b77c0d91a7d9af9c7d0002',
    '0',
    'ADMIN',
    'Administrator',
    'Built-in administrator role',
    1,
    NOW(),
    NOW()
) AS new_values ON DUPLICATE KEY UPDATE
    name = new_values.name,
    description = new_values.description,
    status = new_values.status,
    update_time = new_values.update_time;





INSERT IGNORE INTO auth_menu (
    id, tenant_id, name, parent_id, path, sort, code, icon, component, type, status,
    hidden, external_url, visible_in_breadcrumb, visible_in_tab,
    active_menu_path, remark, create_time, update_time
)
SELECT
    CONCAT('F', SUBSTRING(id, 2)),
    '0',
    name,
    CASE WHEN parent_id IS NULL THEN NULL ELSE CONCAT('F', SUBSTRING(parent_id, 2)) END,
    path,
    sort,
    code,
    icon,
    component,
    type,
    status,
    hidden,
    external_url,
    visible_in_breadcrumb,
    visible_in_tab,
    active_menu_path,
    remark,
    create_time,
    update_time
FROM auth_menu
WHERE tenant_id = @default_tenant_id;

INSERT IGNORE INTO auth_button (
    id, tenant_id, menu_id, code, name, type, sort, status, create_time, update_time
)
SELECT
    CONCAT('F', SUBSTRING(id, 2)),
    '0',
    CONCAT('F', SUBSTRING(menu_id, 2)),
    code,
    name,
    type,
    sort,
    status,
    create_time,
    update_time
FROM auth_button
WHERE tenant_id = @default_tenant_id;

INSERT IGNORE INTO auth_api (
    id, tenant_id, code, name, module, sort, remark, status, create_time, update_time
)
SELECT
    CONCAT('F', SUBSTRING(id, 2)),
    '0',
    code,
    name,
    module,
    sort,
    remark,
    status,
    create_time,
    update_time
FROM auth_api
WHERE tenant_id = @default_tenant_id;




-- ----------------------------------------------------------------------------
-- auth-core / oauth2 seed data
-- Notes: Keep this section intentionally empty by default.
--        Add environment-specific clients here during deployment.
-- ----------------------------------------------------------------------------

-- ============================================================================
-- Module: dict
-- Purpose: Seed dictionaries referenced by system parameters and management UI
-- ============================================================================
INSERT INTO sys_dict_type (
    id, tenant_id, code, name, remark, create_time, update_time
) VALUES
    ('019cf114a00070008000000000000001', @default_tenant_id, 'param_module', '参数模块', '系统参数所属模块分类，用于按模块分组展示参数', NOW(), NOW()),
    ('019cf114a00070008000000000000002', @default_tenant_id, 'common_enable_status', '启用状态', '通用启用/禁用状态，字典项值使用0/1编码', NOW(), NOW()),
    ('019cf114a00070008000000000000004', @default_tenant_id, 'audit_action', '审计动作', '审计动作编码与中文名称映射', NOW(), NOW()),
    ('019cf114a00070008000000000000005', @default_tenant_id, 'NOTIFY_CHANNEL_TYPE', '通知渠道', '通知发送支持的渠道类型', NOW(), NOW())
AS new_values ON DUPLICATE KEY UPDATE
    name = new_values.name,
    remark = new_values.remark,
    update_time = new_values.update_time;

INSERT INTO sys_dict_item (
    id, tenant_id, dict_code, name, item_value, sort, is_enabled, tag_color, remark, create_time, update_time
) VALUES
    ('019cf114a00070008000000000000011', @default_tenant_id, 'param_module', '认证模块', 'auth', 1, 1, NULL, '认证授权相关参数', NOW(), NOW()),
    ('019cf114a00070008000000000000012', @default_tenant_id, 'param_module', '字典模块', 'dict', 2, 1, NULL, '数据字典相关参数', NOW(), NOW()),
    ('019cf114a00070008000000000000013', @default_tenant_id, 'param_module', '参数模块', 'param', 3, 1, NULL, '系统参数中心相关参数', NOW(), NOW()),
    ('019cf114a00070008000000000000014', @default_tenant_id, 'param_module', '通知模块', 'notify', 4, 1, NULL, '公告通知相关参数', NOW(), NOW()),
    ('019cf114a00070008000000000000016', @default_tenant_id, 'param_module', '存储模块', 'storage', 6, 1, NULL, '文件存储相关参数', NOW(), NOW()),
    ('019cf114a00070008000000000000017', @default_tenant_id, 'param_module', '调度模块', 'scheduler', 7, 1, NULL, '任务调度相关参数', NOW(), NOW()),
    ('019cf114a00070008000000000000018', @default_tenant_id, 'param_module', '前端配置模块', 'frontend', 8, 1, NULL, '前端初始化、主题、语言和布局相关参数', NOW(), NOW()),
    ('019cf114a00070008000000000000019', @default_tenant_id, 'param_module', '审计模块', 'audit', 9, 1, NULL, '审计日志相关参数', NOW(), NOW()),
    ('019cf114a00070008000000000000021', @default_tenant_id, 'common_enable_status', '禁用', '0', 1, 1, NULL, '禁用状态', NOW(), NOW()),
    ('019cf114a00070008000000000000022', @default_tenant_id, 'common_enable_status', '启用', '1', 2, 1, NULL, '启用状态', NOW(), NOW()),
    ('019cf114a00070008000000000000041', @default_tenant_id, 'NOTIFY_CHANNEL_TYPE', '站内信', 'SITE', 1, 1, NULL, '站内消息通知渠道', NOW(), NOW()),
    ('019cf114a00070008000000000000042', @default_tenant_id, 'NOTIFY_CHANNEL_TYPE', '邮件', 'EMAIL', 2, 1, NULL, '邮件通知渠道', NOW(), NOW()),
    ('019cf114a00070008000000000000043', @default_tenant_id, 'NOTIFY_CHANNEL_TYPE', '企业微信群机器人', 'WECOM_GROUP_WEBHOOK', 3, 1, NULL, '企业微信群机器人 Webhook 通知渠道', NOW(), NOW()),
    ('019cf114a00070008000000000000044', @default_tenant_id, 'NOTIFY_CHANNEL_TYPE', '飞书群机器人', 'FEISHU_GROUP_WEBHOOK', 4, 1, NULL, '飞书群机器人 Webhook 通知渠道', NOW(), NOW()),
    ('019cf114a00070008000000000000045', @default_tenant_id, 'NOTIFY_CHANNEL_TYPE', '钉钉群机器人', 'DINGTALK_GROUP_WEBHOOK', 5, 1, NULL, '钉钉群机器人 Webhook 通知渠道', NOW(), NOW()),
    ('019cf114a0007000800000000000004b', @default_tenant_id, 'NOTIFY_CHANNEL_TYPE', '移动推送', 'PUSH', 6, 1, NULL, '移动端推送通知渠道', NOW(), NOW())
AS new_values ON DUPLICATE KEY UPDATE
    dict_code = new_values.dict_code,
    name = new_values.name,
    item_value = new_values.item_value,
    sort = new_values.sort,
    is_enabled = new_values.is_enabled,
    tag_color = new_values.tag_color,
    remark = new_values.remark,
    update_time = new_values.update_time;

-- ============================================================================
-- Module: notify
-- Purpose: Seed built-in notification categories and templates
-- ============================================================================
-- 内置通知类别：模板的归类维度，用于按类控制用户是否接收。
-- code 是模板、发送记录与用户偏好共同引用的键，创建后不可修改；is_builtin=1 不可删除。
INSERT INTO sys_notify_category (
    id, tenant_id, code, name, description, is_mandatory, is_default_enabled, sort, allowed_channels, is_builtin, is_enabled, remark, create_time, update_time
) VALUES
    ('019cf114a00070008000000000000046', @default_tenant_id, 'SECURITY', '安全与账号', '登录异常、密码变更等账号安全提醒', 1, 1, 10, 'SITE,EMAIL,PUSH', 1, 1, '强制类别：忽略用户偏好，始终放行', NOW(), NOW()),
    ('019cf114a00070008000000000000047', @default_tenant_id, 'TODO', '待办与审批', '指派给你的待办、审批与流转提醒', 0, 1, 20, 'SITE,PUSH', 1, 1, NULL, NOW(), NOW()),
    ('019cf114a00070008000000000000048', @default_tenant_id, 'BUSINESS', '业务提醒', '订单、库存等业务状态变化提醒', 0, 1, 30, 'SITE,PUSH', 1, 1, NULL, NOW(), NOW()),
    ('019cf114a00070008000000000000049', @default_tenant_id, 'ANNOUNCEMENT', '公告通知', '系统公告与运营通知', 0, 1, 40, 'SITE', 1, 1, NULL, NOW(), NOW()),
    ('019cf114a0007000800000000000004a', @default_tenant_id, 'DEFAULT', '其他通知', '未归类通知的兜底类别', 0, 1, 90, 'SITE,EMAIL,PUSH', 1, 1, '未指定类别的模板与临时消息归入此类', NOW(), NOW())
AS new_values ON DUPLICATE KEY UPDATE
    name = new_values.name,
    description = new_values.description,
    is_mandatory = new_values.is_mandatory,
    is_default_enabled = new_values.is_default_enabled,
    sort = new_values.sort,
    allowed_channels = new_values.allowed_channels,
    is_builtin = new_values.is_builtin,
    is_enabled = new_values.is_enabled,
    remark = new_values.remark,
    update_time = new_values.update_time;

INSERT INTO sys_notify_template (
    id, tenant_id, template_code, template_name, remark, create_time, update_time
) VALUES (
    '019cf114a00090008000000000000001', @default_tenant_id,
    'PASSWORD_RESET',
    '用户密码重置通知',
    '管理员重置用户密码后通知对应用户',
    NOW(),
    NOW()
)
AS new_values ON DUPLICATE KEY UPDATE
    template_name = new_values.template_name,
    remark = new_values.remark,
    update_time = new_values.update_time;

INSERT INTO sys_notify_template_field (
    id, tenant_id, template_id, field_code, field_name, is_required, default_value, example_value, remark, create_time, update_time
) VALUES
    ('019cf114a00090008000000000000004', @default_tenant_id, '019cf114a00090008000000000000001', 'userId', '接收用户ID', 1, NULL, 'user-1', '被重置密码的用户ID', NOW(), NOW()),
    ('019cf114a00090008000000000000005', @default_tenant_id, '019cf114a00090008000000000000001', 'username', '登录账号', 1, NULL, 'alice', '被重置密码的登录账号', NOW(), NOW()),
    ('019cf114a00090008000000000000006', @default_tenant_id, '019cf114a00090008000000000000001', 'nickname', '用户昵称', 0, '', 'Alice', '被重置密码的用户昵称', NOW(), NOW())
AS new_values ON DUPLICATE KEY UPDATE
    field_name = new_values.field_name,
    is_required = new_values.is_required,
    default_value = new_values.default_value,
    example_value = new_values.example_value,
    remark = new_values.remark,
    update_time = new_values.update_time;

INSERT INTO sys_notify_template_variant (
    id, tenant_id, template_id, channel_type, subject_template, content_template, html_content_template,
    is_enabled, remark, create_time, update_time
) VALUES
    (
        '019cf114a00090008000000000000002', @default_tenant_id,
        '019cf114a00090008000000000000001',
        'SITE',
        '密码已重置',
        '您的 Nebula 账号密码已由管理员重置。接收用户：[(${nickname})]（账号：[(${username})]，用户ID：[(${userId})]）。新密码请向管理员索取，或通过忘记密码流程自助重置。请登录后及时修改密码。重置时间：[(${notify.currentDateTime})]',
        NULL,
        1,
        '密码重置站内信通知',
        NOW(),
        NOW()
    ),
    (
        '019cf114a00090008000000000000003', @default_tenant_id,
        '019cf114a00090008000000000000001',
        'EMAIL',
        'Nebula 账号密码已重置',
        '您好，您的 Nebula 账号密码已由管理员重置。接收用户：[(${nickname})]（账号：[(${username})]，用户ID：[(${userId})]）。新密码请向管理员索取，或通过忘记密码流程自助重置。如非本人预期，请联系管理员。重置时间：[(${notify.currentDateTime})]',
        '<!DOCTYPE html><html lang="zh-CN" xmlns:th="http://www.thymeleaf.org"><body style="margin:0;padding:24px;font-family:Arial,sans-serif;color:#333;line-height:1.6;"><p>您好，</p><p>您的 Nebula 账号密码已由管理员重置。</p><p>接收用户：<strong th:text="${nickname}">用户</strong>（账号：<span th:text="${username}">account</span>，用户ID：<span th:text="${userId}">id</span>）</p><p>新密码请向管理员索取，或通过忘记密码流程自助重置。如非本人预期，请联系管理员。</p><p>重置时间：<span th:text="${notify.currentDateTime}">2026-01-01 00:00:00</span></p></body></html>',
        1,
        '密码重置邮件通知',
        NOW(),
        NOW()
    )
AS new_values ON DUPLICATE KEY UPDATE
    subject_template = new_values.subject_template,
    content_template = new_values.content_template,
    html_content_template = new_values.html_content_template,
    is_enabled = new_values.is_enabled,
    remark = new_values.remark,
    update_time = new_values.update_time;

INSERT INTO sys_notify_template (
    id, tenant_id, template_code, template_name, remark, category_code, create_time, update_time
) VALUES
    (
        '019cf114a00090008000000000000007', @default_tenant_id,
        'TENANT_INVITATION',
        '成员邀请通知',
        '邀请成员加入企业时发送的邮件',
        'DEFAULT',
        NOW(),
        NOW()
    ),
    (
        '019cf114a00090008000000000000008', @default_tenant_id,
        'TENANT_JOINED',
        '加入企业欢迎通知',
        '接受邀请成功加入企业后的欢迎邮件',
        'DEFAULT',
        NOW(),
        NOW()
    ),
    (
        '019cf114a00090008000000000000009', @default_tenant_id,
        'EMAIL_VERIFICATION_CODE',
        '邮箱验证码',
        '平台账号邮箱验证码',
        'SECURITY',
        NOW(),
        NOW()
    ),
    (
        '019cf114a0009000800000000000000a', @default_tenant_id,
        'EMAIL_PASSWORD_RECOVERY_CODE',
        '邮箱找回密码验证码',
        '用户通过已验证邮箱找回密码时发送',
        'SECURITY',
        NOW(),
        NOW()
    )
AS new_values ON DUPLICATE KEY UPDATE
    template_name = new_values.template_name,
    remark = new_values.remark,
    category_code = new_values.category_code,
    update_time = new_values.update_time;

INSERT INTO sys_notify_template_field (
    id, tenant_id, template_id, field_code, field_name, is_required, default_value, example_value, remark, create_time, update_time
) VALUES
    ('019cf114a00090008000000000000020', @default_tenant_id, '019cf114a00090008000000000000007', 'tenantName', '企业名称', 1, NULL, 'Acme', '被邀请加入的企业名称', NOW(), NOW()),
    ('019cf114a00090008000000000000021', @default_tenant_id, '019cf114a00090008000000000000007', 'expiresInDays', '有效期天数', 1, NULL, '7', '邀请有效期（天）', NOW(), NOW()),
    ('019cf114a00090008000000000000022', @default_tenant_id, '019cf114a00090008000000000000007', 'entryUrl', '企业入口地址', 0, '', 'https://acme.example.com', '企业登录入口', NOW(), NOW()),
    ('019cf114a00090008000000000000023', @default_tenant_id, '019cf114a00090008000000000000007', 'hasEntryUrl', '是否有企业入口', 0, 'false', 'true', '模板条件变量', NOW(), NOW()),
    ('019cf114a00090008000000000000024', @default_tenant_id, '019cf114a00090008000000000000007', 'invitationToken', '邀请令牌', 0, '', 'raw-token', '邀请原始令牌', NOW(), NOW()),
    ('019cf114a00090008000000000000025', @default_tenant_id, '019cf114a00090008000000000000007', 'hasInvitationToken', '是否有邀请令牌', 0, 'false', 'true', '模板条件变量', NOW(), NOW()),
    ('019cf114a00090008000000000000026', @default_tenant_id, '019cf114a00090008000000000000007', 'invitationLink', '邀请接受链接', 0, '', 'https://acme.example.com/invitations/accept?token=raw-token', '邀请接受链接', NOW(), NOW()),
    ('019cf114a00090008000000000000027', @default_tenant_id, '019cf114a00090008000000000000007', 'hasInvitationLink', '是否有邀请链接', 0, 'false', 'true', '模板条件变量', NOW(), NOW()),
    ('019cf114a00090008000000000000030', @default_tenant_id, '019cf114a00090008000000000000008', 'tenantName', '企业名称', 1, NULL, 'Acme', '已加入的企业名称', NOW(), NOW()),
    ('019cf114a00090008000000000000031', @default_tenant_id, '019cf114a00090008000000000000008', 'entryUrl', '企业入口地址', 0, '', 'https://acme.example.com', '企业登录入口', NOW(), NOW()),
    ('019cf114a00090008000000000000032', @default_tenant_id, '019cf114a00090008000000000000008', 'hasEntryUrl', '是否有企业入口', 0, 'false', 'true', '模板条件变量', NOW(), NOW()),
    ('019cf114a00090008000000000000035', @default_tenant_id, '019cf114a00090008000000000000009', 'code', '验证码', 1, NULL, '123456', '邮箱验证码明文', NOW(), NOW()),
    ('019cf114a00090008000000000000036', @default_tenant_id, '019cf114a00090008000000000000009', 'expireMinutes', '有效期分钟数', 1, NULL, '5', '验证码有效期（分钟）', NOW(), NOW()),
    ('019cf114a00090008000000000000037', @default_tenant_id, '019cf114a0009000800000000000000a', 'code', '验证码', 1, NULL, '123456', '邮箱找回密码验证码明文', NOW(), NOW()),
    ('019cf114a00090008000000000000038', @default_tenant_id, '019cf114a0009000800000000000000a', 'expireMinutes', '有效期分钟数', 1, NULL, '5', '邮箱找回密码验证码有效期（分钟）', NOW(), NOW())
AS new_values ON DUPLICATE KEY UPDATE
    field_name = new_values.field_name,
    is_required = new_values.is_required,
    default_value = new_values.default_value,
    example_value = new_values.example_value,
    remark = new_values.remark,
    update_time = new_values.update_time;

INSERT INTO sys_notify_template_variant (
    id, tenant_id, template_id, channel_type, subject_template, content_template, html_content_template,
    is_enabled, remark, create_time, update_time
) VALUES
    (
        '019cf114a00090008000000000000010', @default_tenant_id,
        '019cf114a00090008000000000000007',
        'EMAIL',
        '邀请您加入 [(${tenantName})]',
        '您好，

您已被邀请加入 [(${tenantName})]。
[# th:if="${hasInvitationLink}"]请打开以下链接接受邀请：
[(${invitationLink})]

[/][# th:if="${hasInvitationToken}"]邀请令牌：[(${invitationToken})]
[/]邀请 [(${expiresInDays})] 天内有效，仅可使用一次。如非本人操作，请忽略本邮件。',
        '<!DOCTYPE html><html lang="zh-CN" xmlns:th="http://www.thymeleaf.org"><head><meta charset="UTF-8"><title>邀请</title></head><body style="margin:0;padding:24px;font-family:Arial,''Microsoft YaHei'',sans-serif;color:#333;line-height:1.6;"><p>您好，</p><p>您已被邀请加入 <strong th:text="${tenantName}">企业</strong>。</p><p th:if="${hasInvitationLink}">请点击以下链接接受邀请：<br><a th:href="${invitationLink}" th:text="${invitationLink}">链接</a></p><p th:if="${hasInvitationToken}">邀请令牌：<code th:text="${invitationToken}">token</code></p><p>邀请 <span th:text="${expiresInDays}">7</span> 天内有效，仅可使用一次。如非本人操作，请忽略本邮件。</p></body></html>',
        1,
        '成员邀请邮件',
        NOW(),
        NOW()
    ),
    (
        '019cf114a00090008000000000000011', @default_tenant_id,
        '019cf114a00090008000000000000008',
        'EMAIL',
        '您已加入 [(${tenantName})]',
        '您好，

您已成功加入 [(${tenantName})]。
[# th:if="${hasEntryUrl}"]企业入口：[(${entryUrl})]
[/]请使用企业账号登录，并及时修改初始密码。',
        '<!DOCTYPE html><html lang="zh-CN" xmlns:th="http://www.thymeleaf.org"><head><meta charset="UTF-8"><title>已加入企业</title></head><body style="margin:0;padding:24px;font-family:Arial,''Microsoft YaHei'',sans-serif;color:#333;line-height:1.6;"><p>您好，</p><p>您已成功加入 <strong th:text="${tenantName}">企业</strong>。</p><p th:if="${hasEntryUrl}">企业入口：<a th:href="${entryUrl}" th:text="${entryUrl}">入口</a></p><p>请使用企业账号登录，并及时修改初始密码。</p></body></html>',
        1,
        '加入企业欢迎邮件',
        NOW(),
        NOW()
    ),
    (
        '019cf114a00090008000000000000012', @default_tenant_id,
        '019cf114a00090008000000000000009',
        'EMAIL',
        '平台账号验证码',
        '您的验证码是：[(${code})]，[(${expireMinutes})] 分钟内有效。如非本人操作，请忽略本邮件。',
        '<!DOCTYPE html><html lang="zh-CN" xmlns:th="http://www.thymeleaf.org"><head><meta charset="UTF-8"><title>验证码</title></head><body style="margin:0;padding:24px;font-family:Arial,''Microsoft YaHei'',sans-serif;color:#333;line-height:1.6;"><p>您的验证码是：</p><p style="font-size:28px;font-weight:bold;letter-spacing:6px;" th:text="${code}">123456</p><p><span th:text="${expireMinutes}">10</span> 分钟内有效。如非本人操作，请忽略本邮件。</p></body></html>',
        1,
        '平台账号邮箱验证码',
        NOW(),
        NOW()
    ),
    (
        '019cf114a00090008000000000000013', @default_tenant_id,
        '019cf114a0009000800000000000000a',
        'EMAIL',
        '找回密码验证码',
        '您的找回密码验证码是：[(${code})]。[(${expireMinutes})] 分钟内有效，仅用于找回密码。如非本人操作，请忽略本邮件。',
        '<!DOCTYPE html><html lang="zh-CN" xmlns:th="http://www.thymeleaf.org"><head><meta charset="UTF-8"><title>找回密码验证码</title></head><body style="margin:0;padding:24px;font-family:Arial,''Microsoft YaHei'',sans-serif;color:#333;line-height:1.6;"><p>您好，</p><p>您正在找回 Nebula 账号密码，验证码是：</p><p style="font-size:28px;font-weight:bold;letter-spacing:6px;" th:text="${code}">123456</p><p><span th:text="${expireMinutes}">5</span> 分钟内有效，仅用于找回密码。</p><p>如非本人操作，请忽略本邮件。</p></body></html>',
        1,
        '用户自助找回密码验证码邮件',
        NOW(),
        NOW()
    )
AS new_values ON DUPLICATE KEY UPDATE
    subject_template = new_values.subject_template,
    content_template = new_values.content_template,
    html_content_template = new_values.html_content_template,
    is_enabled = new_values.is_enabled,
    remark = new_values.remark,
    update_time = new_values.update_time;

-- ============================================================================
-- Module: param
-- Sources: auth/02-auth-init-data-mysql.sql, param/02-param-init-data-mysql.sql
-- ============================================================================
INSERT INTO sys_param (
    id, tenant_id,
    param_key,
    param_name,
    description,
    param_value,
    data_type,
    option_code,
    module_code,
    is_builtin,
    create_time,
    update_time
) VALUES
    ('01959f0aa4d37c0d91a7d9af9c7d1001', @default_tenant_id, 'login.username.allow-register', '用户名注册开关', '用户名密码登录固定开启，仅注册开关允许运行时调整', 'true', 'BOOLEAN', NULL, 'auth', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1002', @default_tenant_id, 'login.username.password-min-length', '用户名密码最小长度', '用户名注册密码最小长度', '8', 'INT', NULL, 'auth', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1003', @default_tenant_id, 'login.username.password-max-length', '用户名密码最大长度', '用户名注册密码最大长度', '20', 'INT', NULL, 'auth', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1024', @default_tenant_id, 'login.username.reset-default-password', '用户名重置默认密码', '管理员重置用户密码时使用的默认密码', '12345678', 'STRING', NULL, 'auth', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1004', @default_tenant_id, 'login.username.login-fail-max-count', '用户名登录失败最大次数', '用户名登录失败最大次数，0表示不开启失败锁定', '5', 'INT', NULL, 'auth', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1005', @default_tenant_id, 'login.username.lock-time-hours', '用户名锁定时长(小时)', '用户名登录锁定时长，按小时配置', '1', 'INT', NULL, 'auth', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1006', @default_tenant_id, 'login.phone.enabled', '手机号登录开关', '手机号登录开关', 'true', 'BOOLEAN', NULL, 'auth', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1007', @default_tenant_id, 'login.phone.allow-register', '手机号注册开关', '手机号注册开关', 'true', 'BOOLEAN', NULL, 'auth', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1008', @default_tenant_id, 'login.phone.code-expire-minutes', '手机号验证码有效期(分钟)', '手机号验证码有效期', '5', 'INT', NULL, 'auth', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1009', @default_tenant_id, 'login.phone.send-interval-seconds', '手机号验证码发送间隔(秒)', '手机号验证码发送间隔', '60', 'INT', NULL, 'auth', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1010', @default_tenant_id, 'login.email.enabled', '邮箱登录开关', '邮箱登录开关', 'true', 'BOOLEAN', NULL, 'auth', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1011', @default_tenant_id, 'login.email.allow-register', '邮箱注册开关', '邮箱注册开关', 'true', 'BOOLEAN', NULL, 'auth', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1012', @default_tenant_id, 'login.email.code-expire-minutes', '邮箱验证码有效期(分钟)', '邮箱验证码有效期', '10', 'INT', NULL, 'auth', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1013', @default_tenant_id, 'login.email.send-interval-seconds', '邮箱验证码发送间隔(秒)', '邮箱验证码发送间隔', '60', 'INT', NULL, 'auth', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1014', @default_tenant_id, 'login.oauth2.enabled', 'OAuth2登录开关', 'OAuth2登录总开关', 'true', 'BOOLEAN', NULL, 'auth', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1015', @default_tenant_id, 'login.oauth2.allow-register', 'OAuth2注册开关', 'OAuth2注册开关', 'true', 'BOOLEAN', NULL, 'auth', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1038', @default_tenant_id, 'login.oauth2.default-role-id', '自助注册默认角色ID', '自助注册自动建号（OAuth2 首登、用户名注册、手机号/邮箱首次登录）绑定的默认角色ID，留空则不绑定；填写的角色必须存在，否则建号失败', NULL, 'STRING', NULL, 'auth', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1039', @default_tenant_id, 'login.oauth2.default-org-id', '自助注册默认组织ID', '自助注册自动建号绑定的默认组织ID（标记为主组织），留空则不绑定；填写的组织必须存在，否则建号失败', NULL, 'STRING', NULL, 'auth', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1020', @default_tenant_id, 'login.oauth2.provider.github.enabled', 'GitHub登录开关', 'GitHub登录提供商开关', 'false', 'BOOLEAN', NULL, 'auth', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1025', @default_tenant_id, 'login.oauth2.provider.wechat.enabled', '微信登录开关', '微信登录提供商开关，覆盖网站应用（扫码）与小程序两个渠道', 'false', 'BOOLEAN', NULL, 'auth', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1042', @default_tenant_id, 'login.oauth2.provider.oidc.enabled', 'OIDC登录开关', '企业 OIDC 登录提供商开关，凭据与准入策略由企业配置', 'false', 'BOOLEAN', NULL, 'auth', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1021', @default_tenant_id, 'audit.request.max.length', '审计请求参数最大长度', '审计请求参数JSON最大字符数', '4000', 'INT', NULL, 'audit', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1022', @default_tenant_id, 'audit.response.max.length', '审计响应数据最大长度', '审计响应数据JSON最大字符数', '4000', 'INT', NULL, 'audit', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1023', @default_tenant_id, 'audit.retention.days', '审计记录保留天数', '审计记录定时清理保留天数', '180', 'INT', NULL, 'audit', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1026', @default_tenant_id, 'notify.email.smtp-host', 'SMTP服务器地址', '通知模块邮件SMTP服务器地址', '', 'STRING', NULL, 'notify', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1027', @default_tenant_id, 'notify.email.smtp-port', 'SMTP端口', '通知模块邮件SMTP端口', '587', 'INT', NULL, 'notify', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1028', @default_tenant_id, 'notify.email.security', 'SMTP加密方式', 'SMTP加密方式，可选 NONE、STARTTLS、SSL', 'STARTTLS', 'STRING', NULL, 'notify', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1029', @default_tenant_id, 'notify.email.username', '邮箱账号', 'SMTP登录邮箱账号，同时作为邮件发件人', '', 'STRING', NULL, 'notify', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1030', @default_tenant_id, 'notify.email.password', '邮箱密码', 'SMTP登录邮箱密码或授权码', '', 'STRING', NULL, 'notify', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1033', @default_tenant_id, 'storage.upload.max-file-size', '单文件大小上限(MB)', '单个文件上传大小上限，单位 MB；必须不大于 application.yml 中 spring.servlet.multipart.max-file-size 的静态传输口径，否则请求会被容器提前以 413 拒绝；不变式 chunk-size <= chunk-threshold <= max-file-size', '100', 'INT', NULL, 'storage', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1034', @default_tenant_id, 'storage.upload.chunk-threshold', '分片上传阈值(MB)', '文件超过该值必须走分片上传，单位 MB；不变式 chunk-size <= chunk-threshold <= max-file-size', '10', 'INT', NULL, 'storage', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1035', @default_tenant_id, 'storage.upload.chunk-size', '分片大小(MB)', '分片上传的单片大小，单位 MB；不变式 chunk-size <= chunk-threshold <= max-file-size，且不超过 2047（超过会溢出 Integer 字节数）', '5', 'INT', NULL, 'storage', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1036', @default_tenant_id, 'storage.upload.allowed-extensions', '允许的扩展名', '允许上传的文件扩展名，逗号分隔，可带或不带前导点（jpg,png 与 .jpg,.png 等价），大小写不敏感，留空表示不限制', '', 'STRING', NULL, 'storage', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1037', @default_tenant_id, 'storage.upload.temp-retention-days', '临时任务保留天数', '临时上传任务及其临时文件的保留天数，超期由定时清理任务删除', '14', 'INT', NULL, 'storage', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1040', @default_tenant_id, 'frontend.default-locale', '默认语言', '平台默认语言标签（BCP 47，如 zh-CN），前端初始化时作为默认语言下发', 'zh-CN', 'STRING', NULL, 'frontend', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1041', @default_tenant_id, 'frontend.locale-options', '可选语言列表', '平台允许切换的语言标签集合，JSON 数组字符串（如 ["zh-CN","en-US"]），前端初始化与语言下拉都读这一份', '["zh-CN","en-US"]', 'STRING', NULL, 'frontend', 1, NOW(), NOW())
AS new_values ON DUPLICATE KEY UPDATE
    param_name = new_values.param_name,
    description = new_values.description,
    param_value = new_values.param_value,
    data_type = new_values.data_type,
    option_code = new_values.option_code,
    module_code = new_values.module_code,
    is_builtin = new_values.is_builtin,
    update_time = new_values.update_time;

-- ----------------------------------------------------------------------------
-- param / 租户集成参数
-- ----------------------------------------------------------------------------
-- 验证码通道、邮箱、存储后端都属于每个租户自己的配置，运行时只读当前租户的行。
-- 默认租户承接平台级通知配置，平台级操作（创建租户、邀请成员）使用默认租户的配置发送通知；平台管理员 platformadmin 不绑定该租户。
-- 其他租户各自维护配置，不存在跨租户兜底。
INSERT INTO sys_param (
    id, tenant_id,
    param_key,
    param_name,
    description,
    param_value,
    data_type,
    option_code,
    module_code,
    is_builtin,
    create_time,
    update_time
) VALUES
    ('01959f0aa4d37c0d91a7d9af9c7d1101', @default_tenant_id, 'auth.code.email.provider', '邮箱验证码提供商', '邮箱验证码下发通道。builtin-smtp 使用本租户配置的 SMTP 邮箱；none 表示关闭', 'builtin-smtp', 'STRING', NULL, 'auth', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1102', @default_tenant_id, 'auth.code.sms.provider', '短信验证码提供商', '短信验证码下发通道。框架不内置短信实现，none 表示未接入', 'none', 'STRING', NULL, 'auth', 1, NOW(), NOW())
AS new_values ON DUPLICATE KEY UPDATE
    param_name = new_values.param_name,
    description = new_values.description,
    data_type = new_values.data_type,
    module_code = new_values.module_code,
    is_builtin = new_values.is_builtin,
    update_time = new_values.update_time;

-- 存储后端参数：每个租户都可独立选择后端，未配置时由代码默认值/启动配置兜底。
INSERT INTO sys_param (
    id, tenant_id,
    param_key,
    param_name,
    description,
    param_value,
    data_type,
    option_code,
    module_code,
    is_builtin,
    create_time,
    update_time
) VALUES
    ('01959f0aa4d37c0d91a7d9af9c7d1103', @default_tenant_id, 'storage.backend.type', '存储后端类型', '正式文件存储后端：filesystem / db / minio / aliyun-oss / tencent-cos', 'filesystem', 'STRING', NULL, 'storage', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1104', @default_tenant_id, 'storage.backend.filesystem.base-dir', '文件系统存储根目录', 'storage.backend.type=filesystem 时的文件根目录', 'build/nebula-storage/files', 'STRING', NULL, 'storage', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1105', @default_tenant_id, 'storage.backend.endpoint', '对象存储 Endpoint', 'MinIO / 阿里云 OSS 的服务地址', '', 'STRING', NULL, 'storage', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1106', @default_tenant_id, 'storage.backend.region', '对象存储 Region', '腾讯云 COS 的地域，如 ap-guangzhou', '', 'STRING', NULL, 'storage', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1107', @default_tenant_id, 'storage.backend.bucket', '对象存储 Bucket', '正式文件写入的桶名称', 'nebula-storage', 'STRING', NULL, 'storage', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1108', @default_tenant_id, 'storage.backend.access-key', '对象存储 Access Key', '对象存储访问凭据，加密存储，接口不回显', '', 'STRING', NULL, 'storage', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1109', @default_tenant_id, 'storage.backend.secret-key', '对象存储 Secret Key', '对象存储访问密钥，加密存储，接口不回显', '', 'STRING', NULL, 'storage', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1110', @default_tenant_id, 'storage.backend.create-bucket-if-missing', 'Bucket 不存在时自动创建', '多数云厂商的 AK 无建桶权限，生产建议关闭', 'true', 'BOOLEAN', NULL, 'storage', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1111', @default_tenant_id, 'storage.download.mode', '下载模式', 'proxy、direct 或 cdn；独立于正式存储后端', 'proxy', 'STRING', NULL, 'storage', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1112', @default_tenant_id, 'storage.download.direct.expire-seconds', '对象存储直链有效期(秒)', '对象存储原生预签名下载地址有效期', '300', 'INT', NULL, 'storage', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1113', @default_tenant_id, 'storage.download.cdn.provider', 'CDN 厂商', '已安装的 CDN URL 适配器：tencent / aliyun', '', 'STRING', NULL, 'storage', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1114', @default_tenant_id, 'storage.download.cdn.base-url', 'CDN 根地址', 'HTTPS CDN 根域名，不含路径、查询或片段', '', 'STRING', NULL, 'storage', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1115', @default_tenant_id, 'storage.download.cdn.auth-mode', 'CDN 鉴权方式', 'none 或 url-sign', 'url-sign', 'STRING', NULL, 'storage', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1116', @default_tenant_id, 'storage.download.cdn.expire-seconds', 'CDN 签名有效期(秒)', 'CDN 签名 URL 有效期', '300', 'INT', NULL, 'storage', 1, NOW(), NOW()),
    ('01959f0aa4d37c0d91a7d9af9c7d1117', @default_tenant_id, 'storage.download.cdn.secret', 'CDN 签名密钥', '加密存储的 CDN URL 签名密钥，接口不回显', '', 'STRING', NULL, 'storage', 1, NOW(), NOW())
AS new_values ON DUPLICATE KEY UPDATE
    param_name = new_values.param_name,
    description = new_values.description,
    data_type = new_values.data_type,
    module_code = new_values.module_code,
    is_builtin = new_values.is_builtin,
    update_time = new_values.update_time;

-- ----------------------------------------------------------------------------
-- storage / 默认租户用量（不限制上限，但仍记录正式文件用量）
-- ----------------------------------------------------------------------------
INSERT INTO storage_quota_usage (
    id, tenant_id, used_bytes, reserved_bytes, is_limited, create_time, update_time
) VALUES (
    '0194f3c8b6b77c0d91a7d9af9c7d0300', @default_tenant_id,
    0, 0, 0, NOW(), NOW()
)
AS new_values ON DUPLICATE KEY UPDATE
    is_limited = 0,
    update_time = new_values.update_time;

-- ----------------------------------------------------------------------------
-- param / 加密标记
-- ----------------------------------------------------------------------------
-- 密钥不在库中（只来自环境变量 NEBULA_CRYPTO_KEY_*），这里只声明「哪些参数的值必须加密
-- 存储」。全新环境的种子值是明文，应用按「无 enc: 前缀即历史明文」直通读取，首次写入时
-- 自愈为密文；存量环境的值由幂等回填作业加密。
UPDATE sys_param
SET is_encrypted = 1
WHERE param_key IN (
    'notify.email.password',
    'login.username.reset-default-password',
    'storage.backend.access-key',
    'storage.backend.secret-key',
    'storage.download.cdn.secret'
);

-- ----------------------------------------------------------------------------
-- param / 清理已废弃参数
-- ----------------------------------------------------------------------------
DELETE FROM sys_param
WHERE param_key IN (
    'storage.backend.direct-download-enabled',
    'storage.backend.direct-download-expire-seconds'
);
-- 上面是 upsert，删掉 INSERT 行不会删掉存量库中已有的记录，必须显式清理。
-- spring.servlet.multipart.* 是启动期装配项，参数中心改它不会生效（容器在请求解析阶段就已限流），
-- 现改由 application.yml 静态配置，并由 nebula-storage 启动自检保证口径不小于业务上限。
DELETE FROM sys_param
WHERE param_key IN (
    'spring.servlet.multipart.max-file-size',
    'spring.servlet.multipart.max-request-size'
);

-- ----------------------------------------------------------------------------
-- auth-core / 权限种子数据（基于 menu 和 button 表自动生成）
-- MySQL 使用预生成的 UUID 替代 PostgreSQL 的 gen_random_uuid()
-- ----------------------------------------------------------------------------

-- 为 ADMIN 角色生成所有 MENU 类型权限
-- 使用 REPLACE(UUID(), '-', '') 生成32位无横线UUID
INSERT INTO auth_permission (
    id, tenant_id, subject_type, subject_id, resource_type, resource_id, effect, scope, create_time, update_time
)
SELECT
    REPLACE(UUID(), '-', ''),
    @default_tenant_id,
    'ROLE',
    '0194f3c8b6b77c0d91a7d9af9c7d0002',
    'MENU',
    m.id,
    'Allow',
    'ALL',
    NOW(),
    NOW()
FROM auth_menu m
WHERE m.tenant_id = @default_tenant_id
  AND NOT EXISTS (
    SELECT 1 FROM auth_permission p
    WHERE p.tenant_id = @default_tenant_id
      AND p.subject_type = 'ROLE'
      AND p.subject_id = '0194f3c8b6b77c0d91a7d9af9c7d0002'
      AND p.resource_type = 'MENU'
      AND p.resource_id = m.id
);

-- 为 ADMIN 角色生成所有 BUTTON 类型权限
INSERT INTO auth_permission (
    id, tenant_id, subject_type, subject_id, resource_type, resource_id, effect, scope, create_time, update_time
)
SELECT
    REPLACE(UUID(), '-', ''),
    @default_tenant_id,
    'ROLE',
    '0194f3c8b6b77c0d91a7d9af9c7d0002',
    'BUTTON',
    b.id,
    'Allow',
    'ALL',
    NOW(),
    NOW()
FROM auth_button b
WHERE b.tenant_id = @default_tenant_id
  AND NOT EXISTS (
    SELECT 1 FROM auth_permission p
    WHERE p.tenant_id = @default_tenant_id
      AND p.subject_type = 'ROLE'
      AND p.subject_id = '0194f3c8b6b77c0d91a7d9af9c7d0002'
      AND p.resource_type = 'BUTTON'
      AND p.resource_id = b.id
);

-- 为 ADMIN 角色生成所有 API 类型权限
-- 接口权限是资源类型 API，与 MENU/BUTTON 并列，授权行同样落在 auth_permission
INSERT INTO auth_permission (
    id, tenant_id, subject_type, subject_id, resource_type, resource_id, effect, scope, create_time, update_time
)
SELECT
    REPLACE(UUID(), '-', ''),
    @default_tenant_id,
    'ROLE',
    '0194f3c8b6b77c0d91a7d9af9c7d0002',
    'API',
    a.id,
    'Allow',
    'ALL',
    NOW(),
    NOW()
FROM auth_api a
WHERE a.tenant_id = @default_tenant_id
  AND NOT EXISTS (
    SELECT 1 FROM auth_permission p
    WHERE p.tenant_id = @default_tenant_id
      AND p.subject_type = 'ROLE'
      AND p.subject_id = '0194f3c8b6b77c0d91a7d9af9c7d0002'
      AND p.resource_type = 'API'
      AND p.resource_id = a.id
);

-- ----------------------------------------------------------------------------
-- auth-core / 系统租户 ADMIN 权限模板
-- 系统租户的 ADMIN 角色持有全部模板资源的权限，新建租户复制时按新 ID 重新映射。
-- 使用 UNION ALL 一次覆盖 MENU / BUTTON / API 三类资源。
-- ----------------------------------------------------------------------------
INSERT INTO auth_permission (
    id, tenant_id, subject_type, subject_id, resource_type, resource_id, effect, scope, create_time, update_time
)
SELECT
    REPLACE(UUID(), '-', ''),
    '0',
    'ROLE',
    'F194f3c8b6b77c0d91a7d9af9c7d0002',
    r.resource_type,
    r.resource_id,
    'Allow',
    'ALL',
    NOW(),
    NOW()
FROM (
    SELECT 'MENU' AS resource_type, id AS resource_id FROM auth_menu WHERE tenant_id = '0'
    UNION ALL
    SELECT 'BUTTON', id FROM auth_button WHERE tenant_id = '0'
    UNION ALL
    SELECT 'API', id FROM auth_api WHERE tenant_id = '0'
) r
WHERE NOT EXISTS (
    SELECT 1 FROM auth_permission p
    WHERE p.tenant_id = '0'
      AND p.subject_type = 'ROLE'
      AND p.subject_id = 'F194f3c8b6b77c0d91a7d9af9c7d0002'
      AND p.resource_type = r.resource_type
      AND p.resource_id = r.resource_id
);

-- ----------------------------------------------------------------------------
-- 模板种子数据写入系统租户
-- 系统租户只作为新建租户的模板源：建租户时由各模块把字典/通知模板复制到目标租户，
-- 租户数据自包含，运行时不再回退系统租户。
-- sys_param 不写模板行：建租户时按代码定义物化该租户的全部内建参数默认值。
-- 主键与模板外键用 'S' + 原 ID 后 31 位重映射，保证与默认租户数据共存。
-- 字典项 path 不在此重写：建租户复制时由 DictTenantDataProvisioner 按 parent_id 重新生成。
-- ----------------------------------------------------------------------------
INSERT IGNORE INTO sys_dict_type (id, tenant_id, code, name, remark, create_time, update_time)
SELECT CONCAT('S', SUBSTRING(id, 2)), '0', code, name, remark, create_time, update_time
FROM sys_dict_type WHERE tenant_id = @default_tenant_id;

INSERT IGNORE INTO sys_dict_item (id, tenant_id, dict_code, name, parent_id, path, item_value,
                                  sort, is_enabled, tag_color, remark, create_time, update_time)
SELECT CONCAT('S', SUBSTRING(id, 2)), '0', dict_code, name,
       CASE WHEN parent_id IS NULL THEN NULL ELSE CONCAT('S', SUBSTRING(parent_id, 2)) END,
       path, item_value, sort, is_enabled, tag_color, remark, create_time, update_time
FROM sys_dict_item WHERE tenant_id = @default_tenant_id;

INSERT IGNORE INTO sys_notify_category (id, tenant_id, code, name, description, is_mandatory,
                                        is_default_enabled, sort, allowed_channels, is_builtin,
                                        is_enabled, remark, create_time, update_time)
SELECT CONCAT('S', SUBSTRING(id, 2)), '0', code, name, description, is_mandatory,
       is_default_enabled, sort, allowed_channels, is_builtin, is_enabled, remark, create_time, update_time
FROM sys_notify_category WHERE tenant_id = @default_tenant_id;

INSERT IGNORE INTO sys_notify_template (id, tenant_id, template_code, template_name, remark,
                                        category_code, create_time, update_time)
SELECT CONCAT('S', SUBSTRING(id, 2)), '0', template_code, template_name, remark,
       category_code, create_time, update_time
FROM sys_notify_template WHERE tenant_id = @default_tenant_id;

INSERT IGNORE INTO sys_notify_template_field (id, tenant_id, template_id, field_code, field_name,
                                              is_required, default_value, example_value, remark,
                                              create_time, update_time)
SELECT CONCAT('S', SUBSTRING(id, 2)), '0', CONCAT('S', SUBSTRING(template_id, 2)),
       field_code, field_name, is_required, default_value, example_value, remark, create_time, update_time
FROM sys_notify_template_field WHERE tenant_id = @default_tenant_id;

INSERT IGNORE INTO sys_notify_template_variant (id, tenant_id, template_id, channel_type,
                                                subject_template, content_template,
                                                html_content_template, is_enabled,
                                                remark, create_time, update_time)
SELECT CONCAT('S', SUBSTRING(id, 2)), '0', CONCAT('S', SUBSTRING(template_id, 2)),
       channel_type, subject_template, content_template, html_content_template,
       is_enabled, remark, create_time, update_time
FROM sys_notify_template_variant WHERE tenant_id = @default_tenant_id;

-- ----------------------------------------------------------------------------
-- 开户模板：default@1（与代码模板 tenant-template/default.json 一致）
-- ----------------------------------------------------------------------------
INSERT INTO auth_tenant_template (
    id, code, name, version, status, content_json, remark, create_time, update_time
) VALUES (
    '0194f3c8b6b77c0d91a7d9af9c7d0200', 'default', '默认模板', 1, 'PUBLISHED',
    '{"roles":[{"code":"ADMIN","name":"管理员","builtin":true},{"code":"MEMBER","name":"成员","builtin":true}],"entitlements":{"storage.quota.bytes":10737418240},"defaults":{"locale":"zh-CN","timezone":"Asia/Shanghai"}}',
    '与代码内置模板保持一致', NOW(), NOW()
) AS new_values ON DUPLICATE KEY UPDATE
    name = new_values.name,
    content_json = new_values.content_json,
    update_time = new_values.update_time;

-- ----------------------------------------------------------------------------
-- 默认租户不保留字典/参数/通知的复制行：这些配置由平台行（tenant_id='0'）继承。
-- ----------------------------------------------------------------------------
DELETE FROM sys_dict_item WHERE tenant_id = @default_tenant_id;
DELETE FROM sys_dict_type WHERE tenant_id = @default_tenant_id;
DELETE FROM sys_notify_template_variant WHERE tenant_id = @default_tenant_id;
DELETE FROM sys_notify_template_field WHERE tenant_id = @default_tenant_id;
DELETE FROM sys_notify_template WHERE tenant_id = @default_tenant_id;
DELETE FROM sys_notify_category WHERE tenant_id = @default_tenant_id;
DELETE FROM sys_param WHERE tenant_id = @default_tenant_id;
