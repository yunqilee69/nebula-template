-- ============================================================================
-- Nebula 升级脚本（MySQL，未发版）：登记通知记录批量删除按钮权限码
--
-- 背景：通知记录页新增「批量删除」，后端 DELETE /api/notify/records/batch 上挂的是
--       @NebulaPermission(NOTIFY_RECORD_DELETE)。按钮码不落 auth_button 的后果是静默的：
--       管理端「按钮权限」页看不到这个码、授不出去，除 ADMIN 外所有角色
--       都会被后端拒绝；启动期「权限登记对账」还会把它报成「未登记」。
--
-- 归属菜单：NOTIFY_RECORD（通知记录，菜单 ID 0196dbe0a6f17000a000000000000024）。
--
-- 幂等：按 code upsert，可重复执行。
-- 影响：只新增按钮行与 ADMIN 的对应授权行，不改动既有授权。
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. 登记按钮码
-- ----------------------------------------------------------------------------
SET @default_tenant_id = (SELECT id FROM auth_tenant WHERE code = 'default' LIMIT 1);

INSERT INTO auth_button (
    id, tenant_id, menu_id, code, name, type, sort, status, create_time, update_time
) VALUES
    ('0196dbe0a6f17000a00000000000010d', @default_tenant_id, '0196dbe0a6f17000a000000000000024', 'NOTIFY_RECORD_DELETE', '删除通知记录', 'delete', 2, 1, NOW(), NOW())
AS new_values ON DUPLICATE KEY UPDATE
    menu_id = new_values.menu_id,
    name = new_values.name,
    type = new_values.type,
    sort = new_values.sort,
    status = new_values.status,
    update_time = new_values.update_time;

-- ----------------------------------------------------------------------------
-- 2. 为 ADMIN 角色补授权
--    按钮码不授权，ADMIN 在界面上也看不到（ADMIN 角色按码绕过校验，但按钮显隐靠授权数据下发）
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
WHERE b.code = 'NOTIFY_RECORD_DELETE'
  AND b.tenant_id = @default_tenant_id
  AND NOT EXISTS (
      SELECT 1 FROM auth_permission p
      WHERE p.tenant_id = b.tenant_id
        AND p.subject_type = 'ROLE'
        AND p.subject_id = '0194f3c8b6b77c0d91a7d9af9c7d0002'
        AND p.resource_type = 'BUTTON'
        AND p.resource_id = b.id
  );
