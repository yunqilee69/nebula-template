-- ============================================================================
-- Nebula 升级脚本（MySQL，未发版）：登记存储配置页的按钮与接口权限码
--
-- 背景：高级配置（系统配置 → 高级配置）新增「存储」tab，读取 GET /api/storage/settings、保存
--       PUT /api/storage/settings。保存是界面上真实存在的按钮，因此走
--       @NebulaPermission(STORAGE_SETTINGS_UPDATE) 落 auth_button；
--       读取没有独立控件，走 @NebulaApiPermission(STORAGE_SETTINGS_QUERY) 落 auth_api。
--
-- 归属菜单：GENERAL_CONFIG（高级配置，菜单 ID 0196dbe0a6f17000a000000000000014），
--           与 PARAM_GENERAL_CONFIG_EDIT 同菜单——存储参数与页面其它参数同属参数中心。
--
-- 幂等：按 code upsert，可重复执行（已按企业设置菜单登记过的库，会被 upsert 改到高级配置菜单）。
-- 影响：只新增两行权限码与 ADMIN 的对应授权行，不改动既有授权。
-- ============================================================================

SET @default_tenant_id = (SELECT id FROM auth_tenant WHERE code = 'default' LIMIT 1);

-- ----------------------------------------------------------------------------
-- 1. 登记按钮码（保存存储配置）
-- ----------------------------------------------------------------------------
INSERT INTO auth_button (
    id, tenant_id, menu_id, code, name, type, sort, status, create_time, update_time
) VALUES
    ('0196dbe0a6f17000a000000000000803', @default_tenant_id, '0196dbe0a6f17000a000000000000014', 'STORAGE_SETTINGS_UPDATE', '保存存储配置', 'edit', 2, 1, NOW(), NOW())
AS new_values ON DUPLICATE KEY UPDATE
    menu_id = new_values.menu_id,
    name = new_values.name,
    type = new_values.type,
    sort = new_values.sort,
    status = new_values.status,
    update_time = new_values.update_time;

-- ----------------------------------------------------------------------------
-- 2. 登记接口码（读取存储配置）
-- ----------------------------------------------------------------------------
INSERT INTO auth_api (
    id, tenant_id, code, name, module, sort, remark, status, create_time, update_time
) VALUES
    ('0196dbe0a6f17000a00000000000040e', @default_tenant_id, 'STORAGE_SETTINGS_QUERY', '读取存储配置', 'storage', 14, '高级配置 → 存储 tab 读取两层配置；页面上没有独立查询按钮，属列表接口准入', 1, NOW(), NOW())
AS new_values ON DUPLICATE KEY UPDATE
    name = new_values.name,
    module = new_values.module,
    sort = new_values.sort,
    remark = new_values.remark,
    status = new_values.status,
    update_time = new_values.update_time;

-- ----------------------------------------------------------------------------
-- 3. 为 ADMIN 角色补授权
--    不授权时按钮在界面上不可见（显隐靠授权数据下发），接口码则由服务端拒绝。
-- ----------------------------------------------------------------------------
INSERT INTO auth_permission (
    id, tenant_id, subject_type, subject_id, resource_type, resource_id, effect, scope, create_time, update_time
)
SELECT
    REPLACE(UUID(), '-', ''), b.tenant_id,
    'ROLE',
    '0194f3c8b6b77c0d91a7d9af9c7d0002',
    'BUTTON',
    b.id,
    'Allow',
    'ALL',
    NOW(),
    NOW()
FROM auth_button b
WHERE b.code = 'STORAGE_SETTINGS_UPDATE'
  AND b.tenant_id = @default_tenant_id
  AND NOT EXISTS (
      SELECT 1 FROM auth_permission p
      WHERE p.tenant_id = b.tenant_id
        AND p.subject_type = 'ROLE'
        AND p.subject_id = '0194f3c8b6b77c0d91a7d9af9c7d0002'
        AND p.resource_type = 'BUTTON'
        AND p.resource_id = b.id
  );

INSERT INTO auth_permission (
    id, tenant_id, subject_type, subject_id, resource_type, resource_id, effect, scope, create_time, update_time
)
SELECT
    REPLACE(UUID(), '-', ''), a.tenant_id,
    'ROLE',
    '0194f3c8b6b77c0d91a7d9af9c7d0002',
    'API',
    a.id,
    'Allow',
    'ALL',
    NOW(),
    NOW()
FROM auth_api a
WHERE a.code = 'STORAGE_SETTINGS_QUERY'
  AND a.tenant_id = @default_tenant_id
  AND NOT EXISTS (
      SELECT 1 FROM auth_permission p
      WHERE p.tenant_id = a.tenant_id
        AND p.subject_type = 'ROLE'
        AND p.subject_id = '0194f3c8b6b77c0d91a7d9af9c7d0002'
        AND p.resource_type = 'API'
        AND p.resource_id = a.id
  );

-- ----------------------------------------------------------------------------
-- 4. 存量租户的存储后端类型不动
--    storage.backend.type 的默认值已从 filesystem 改为 application（跟随
--    application.yml），但升级时刻意不改存量行：正在用 filesystem 存文件的租户
--    一旦被改成 application，读取路径会立刻指向新的后端，旧文件读不到。
--    需要跟随 application.yml 的租户，请在「系统配置 → 高级配置 → 存储」显式切换。
-- ----------------------------------------------------------------------------
