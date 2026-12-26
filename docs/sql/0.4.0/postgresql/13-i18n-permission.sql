-- ============================================================================
-- Nebula 升级脚本（PostgreSQL，未发版）：登记国际化文案管理页的权限码与菜单
--
-- 背景：高级配置新增「国际化文案」管理入口（/system/config/i18n），调用
--       GET /api/i18n/messages、GET /api/i18n/baseline-keys（查询/对照，无独立按钮）
--       与 PUT/DELETE /api/i18n/messages（保存覆写、删除恢复基线，走按钮码）。
--       查询走 @NebulaApiPermission(FRONTEND_I18N_MESSAGE_QUERY) 落 auth_api；
--       保存/删除走 @NebulaPermission(FRONTEND_I18N_MESSAGE_EDIT) 落 auth_button。
--
-- 归属菜单：新建「国际化文案」菜单（ID 0196dbe0a6f17000a000000000000034），挂在
--           「高级配置」（0196dbe0a6f17000a000000000000014）下；按钮码同挂该菜单。
--
-- 幂等：菜单按 id upsert、权限码按 code upsert，可重复执行。
-- 影响：只新增一行菜单、两个权限码与 ADMIN 的对应授权行，不改动既有授权。
-- ============================================================================

SELECT set_config('nebula.default_tenant_id', (SELECT id FROM auth_tenant WHERE code = 'default'), false);

-- ----------------------------------------------------------------------------
-- 1. 新增「国际化文案」菜单（高级配置 → 国际化文案）
-- ----------------------------------------------------------------------------
INSERT INTO auth_menu (
    id, tenant_id, name, parent_id, path, sort, code, icon, component, type, status,
    hidden, external_url, visible_in_breadcrumb, visible_in_tab,
    active_menu_path, remark, create_time, update_time
) VALUES (
    '0196dbe0a6f17000a000000000000034', current_setting('nebula.default_tenant_id'),
    '国际化文案',
    '0196dbe0a6f17000a000000000000014',
    '/system/config/i18n',
    34,
    'system-config-i18n',
    'TranslationOutlined',
    'I18nMessageManagementPage',
    'MENU',
    1,
    FALSE,
    NULL,
    TRUE,
    TRUE,
    NULL,
    'Tabs: FRONTEND 界面文案 / BACKEND 错误消息；列表按 scope/locale/module/keyword 筛选，编辑与删除恢复基线',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
)
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    parent_id = EXCLUDED.parent_id,
    path = EXCLUDED.path,
    sort = EXCLUDED.sort,
    icon = EXCLUDED.icon,
    component = EXCLUDED.component,
    type = EXCLUDED.type,
    status = EXCLUDED.status,
    hidden = EXCLUDED.hidden,
    external_url = EXCLUDED.external_url,
    visible_in_breadcrumb = EXCLUDED.visible_in_breadcrumb,
    visible_in_tab = EXCLUDED.visible_in_tab,
    active_menu_path = EXCLUDED.active_menu_path,
    remark = EXCLUDED.remark,
    update_time = EXCLUDED.update_time;

-- ----------------------------------------------------------------------------
-- 2. 登记按钮码（编辑国际化文案：保存覆写与删除恢复基线）
-- ----------------------------------------------------------------------------
INSERT INTO auth_button (
    id, tenant_id, menu_id, code, name, type, sort, status, create_time, update_time
) VALUES
    ('0196dbe0a6f17000a000000000000804', current_setting('nebula.default_tenant_id'), '0196dbe0a6f17000a000000000000034', 'FRONTEND_I18N_MESSAGE_EDIT', '编辑国际化文案', 'edit', 1, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT (tenant_id, code) DO UPDATE SET
    menu_id = EXCLUDED.menu_id,
    name = EXCLUDED.name,
    type = EXCLUDED.type,
    sort = EXCLUDED.sort,
    status = EXCLUDED.status,
    update_time = EXCLUDED.update_time;

-- ----------------------------------------------------------------------------
-- 3. 登记接口码（查询国际化文案：列表 + 后端基线条目）
-- ----------------------------------------------------------------------------
INSERT INTO auth_api (
    id, tenant_id, code, name, module, sort, remark, status, create_time, update_time
) VALUES
    ('0196dbe0a6f17000a000000000000410', current_setting('nebula.default_tenant_id'), 'FRONTEND_I18N_MESSAGE_QUERY', '查询国际化文案', 'frontend', 16, '国际化覆写列表与后端基线条目读取共用；页面上没有独立查询按钮，属列表接口准入', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT (tenant_id, code) DO UPDATE SET
    name = EXCLUDED.name,
    module = EXCLUDED.module,
    sort = EXCLUDED.sort,
    remark = EXCLUDED.remark,
    status = EXCLUDED.status,
    update_time = EXCLUDED.update_time;

-- ----------------------------------------------------------------------------
-- 4. 为 ADMIN 角色补授权
--    不授权时新菜单在侧边栏不可见（菜单树按授权数据下发），按钮不可点，接口码被服务端拒绝。
-- ----------------------------------------------------------------------------
INSERT INTO auth_permission (
    id, tenant_id, subject_type, subject_id, resource_type, resource_id, effect, scope, create_time, update_time
)
SELECT
    REPLACE(gen_random_uuid()::text, '-', ''), m.tenant_id,
    'ROLE',
    '0194f3c8b6b77c0d91a7d9af9c7d0002',
    'MENU',
    m.id,
    'Allow',
    'ALL',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM auth_menu m
WHERE m.code = 'system-config-i18n'
  AND m.tenant_id = current_setting('nebula.default_tenant_id')
ON CONFLICT (tenant_id, subject_type, subject_id, resource_type, resource_id) DO NOTHING;

INSERT INTO auth_permission (
    id, tenant_id, subject_type, subject_id, resource_type, resource_id, effect, scope, create_time, update_time
)
SELECT
    REPLACE(gen_random_uuid()::text, '-', ''), b.tenant_id,
    'ROLE',
    '0194f3c8b6b77c0d91a7d9af9c7d0002',
    'BUTTON',
    b.id,
    'Allow',
    'ALL',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM auth_button b
WHERE b.code = 'FRONTEND_I18N_MESSAGE_EDIT'
  AND b.tenant_id = current_setting('nebula.default_tenant_id')
ON CONFLICT (tenant_id, subject_type, subject_id, resource_type, resource_id) DO NOTHING;

INSERT INTO auth_permission (
    id, tenant_id, subject_type, subject_id, resource_type, resource_id, effect, scope, create_time, update_time
)
SELECT
    REPLACE(gen_random_uuid()::text, '-', ''), a.tenant_id,
    'ROLE',
    '0194f3c8b6b77c0d91a7d9af9c7d0002',
    'API',
    a.id,
    'Allow',
    'ALL',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM auth_api a
WHERE a.code = 'FRONTEND_I18N_MESSAGE_QUERY'
  AND a.tenant_id = current_setting('nebula.default_tenant_id')
ON CONFLICT (tenant_id, subject_type, subject_id, resource_type, resource_id) DO NOTHING;
