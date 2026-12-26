-- ============================================================================
-- Nebula 升级脚本（PostgreSQL，未发版）：新增「存储管理」菜单并授权给 ADMIN
--
-- 背景：系统管理下新增「存储管理」页面（component = StorageFileManagementPage，path =
--       /system/storage），以表格查看当前租户的正式文件，支持下载、分享、删除。
--       三个操作都走后端既有接口，因此都会被审计记录：
--         - 列表：POST /api/storage/files/page（STORAGE_FILE_QUERY）
--         - 下载：GET  /api/storage/download（STORAGE_FILE_QUERY）
--         - 分享：POST /api/storage/generate-signed-url（STORAGE_FILE_QUERY，审计 GENERATE_SIGNED_URL）
--         - 删除：DELETE /api/storage/files/{fileId}（STORAGE_FILE_DELETE，审计 DELETE_FILE）
--       接口码与按钮码无需新增：STORAGE_FILE_QUERY / STORAGE_FILE_DELETE 已在 auth_api 登记。
--
-- 菜单归属：系统管理（菜单 ID 0196dbe0a6f17000a000000000000002），sort=35（排在系统配置之后）。
-- 幂等：按主键 upsert，可重复执行。影响：新增 1 行菜单 + ADMIN 的 1 行菜单授权。
-- ============================================================================

SELECT set_config('nebula.default_tenant_id', (SELECT id FROM auth_tenant WHERE code = 'default'), false);

-- ----------------------------------------------------------------------------
-- 1. 菜单行
-- ----------------------------------------------------------------------------
INSERT INTO auth_menu (
    id, tenant_id, name, parent_id, path, sort, code, icon, component, type, status,
    hidden, external_url, visible_in_breadcrumb, visible_in_tab,
    active_menu_path, remark, create_time, update_time
) VALUES
    ('0196dbe0a6f17000a000000000000033', current_setting('nebula.default_tenant_id'), '存储管理',
     '0196dbe0a6f17000a000000000000002', '/system/storage', 35, 'STORAGE_FILE_MANAGEMENT',
     'DatabaseOutlined', 'StorageFileManagementPage', 'MENU', 1, FALSE, NULL, TRUE, TRUE, NULL,
     '当前租户正式文件列表：支持下载、生成分享链接、删除（删除只解除记录，内容按引用计数回收）',
     CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT (tenant_id, code) DO UPDATE SET
    name = EXCLUDED.name,
    parent_id = EXCLUDED.parent_id,
    path = EXCLUDED.path,
    sort = EXCLUDED.sort,
    icon = EXCLUDED.icon,
    component = EXCLUDED.component,
    type = EXCLUDED.type,
    status = EXCLUDED.status,
    remark = EXCLUDED.remark,
    update_time = EXCLUDED.update_time;

-- ----------------------------------------------------------------------------
-- 2. ADMIN 菜单授权（不授权时菜单在界面上不可见）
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
WHERE m.tenant_id = current_setting('nebula.default_tenant_id')
  AND m.code = 'STORAGE_FILE_MANAGEMENT'
  AND NOT EXISTS (
      SELECT 1 FROM auth_permission p
      WHERE p.tenant_id = m.tenant_id
        AND p.subject_type = 'ROLE'
        AND p.subject_id = '0194f3c8b6b77c0d91a7d9af9c7d0002'
        AND p.resource_type = 'MENU'
        AND p.resource_id = m.id
  );

-- ----------------------------------------------------------------------------
-- 3. 系统租户模板行
--    系统租户是新建租户的模板源：缺了这一行，之后新建的企业看不到该菜单。
--    主键沿用初始化脚本的 'F' + 原 ID 后 31 位重映射规则。
-- ----------------------------------------------------------------------------
INSERT INTO auth_menu (
    id, tenant_id, name, parent_id, path, sort, code, icon, component, type, status,
    hidden, external_url, visible_in_breadcrumb, visible_in_tab,
    active_menu_path, remark, create_time, update_time
)
SELECT
    ('F' || SUBSTRING(id FROM 2))::CHAR(32),
    '__system__',
    name,
    CASE WHEN parent_id IS NULL THEN NULL
         ELSE ('F' || SUBSTRING(parent_id FROM 2))::CHAR(32) END,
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
WHERE tenant_id = current_setting('nebula.default_tenant_id')
  AND code = 'STORAGE_FILE_MANAGEMENT'
ON CONFLICT DO NOTHING;

-- ----------------------------------------------------------------------------
-- 4. 系统租户 ADMIN 模板授权
--    与初始化脚本一致：系统租户的 ADMIN 持有全部模板资源权限。
-- ----------------------------------------------------------------------------
INSERT INTO auth_permission (
    id, tenant_id, subject_type, subject_id, resource_type, resource_id, effect, scope, create_time, update_time
)
SELECT
    REPLACE(gen_random_uuid()::text, '-', ''),
    '__system__',
    'ROLE',
    'F194f3c8b6b77c0d91a7d9af9c7d0002',
    'MENU',
    m.id,
    'Allow',
    'ALL',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM auth_menu m
WHERE m.tenant_id = '__system__'
  AND m.code = 'STORAGE_FILE_MANAGEMENT'
  AND NOT EXISTS (
      SELECT 1 FROM auth_permission p
      WHERE p.tenant_id = '__system__'
        AND p.subject_type = 'ROLE'
        AND p.subject_id = 'F194f3c8b6b77c0d91a7d9af9c7d0002'
        AND p.resource_type = 'MENU'
        AND p.resource_id = m.id
  );
