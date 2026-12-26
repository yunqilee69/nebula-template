-- =====================================================================
-- 企业设置并入「高级配置」页：按钮改挂菜单 + 删除独立菜单
-- 背景：企业设置（企业资料、品牌、第三方登录、存储等）与高级配置同属
--       运行期可调的管理面配置，独立占一个菜单只会让管理员多找一处。
--       web 侧已把企业设置面板嵌入 /system/config/general 的「企业设置」tab。
-- 动作：
--   1. auth_button 的 TENANT_PROFILE_QUERY / TENANT_PROFILE_UPDATE
--      改挂「高级配置」菜单（GENERAL_CONFIG，0196dbe0a6f17000a000000000000014）；
--      code 不变，已授权的角色不受影响，只是按钮在授权树上换了个分组。
--   2. 删除「企业设置」菜单（TENANT_ENTERPRISE_SETTINGS）及其 MENU 授权行；
--      页面由高级配置页承载，菜单行不再使用。
-- 幂等：按 code 更新按钮、按 code 删除菜单，可重复执行。
-- 影响：持有 TENANT_ENTERPRISE_SETTINGS 菜单授权的角色少一个菜单项
--      （页面内容并入高级配置，功能不丢失）；未给角色单独授权过
--       GENERAL_CONFIG 菜单的租户需补授权，否则进不了高级配置页。
-- =====================================================================

-- 1) 按钮 code 不变，menu_id 改指高级配置菜单
UPDATE auth_button b
SET menu_id = '0196dbe0a6f17000a000000000000014',
    sort = CASE b.code WHEN 'TENANT_PROFILE_QUERY' THEN 2 ELSE 3 END,
    update_time = CURRENT_TIMESTAMP
WHERE b.tenant_id = current_setting('nebula.default_tenant_id')
  AND b.code IN ('TENANT_PROFILE_QUERY', 'TENANT_PROFILE_UPDATE')
  AND b.menu_id IN ('0196dbe0a6f17000a000000000000032', '0196dbe0a6f17000a000000000000014');

-- 2) 删除企业设置菜单与其 MENU 授权（先删授权，避免悬挂外键）
DELETE FROM auth_permission
WHERE resource_type = 'MENU'
  AND resource_id IN (SELECT id FROM auth_menu WHERE code = 'TENANT_ENTERPRISE_SETTINGS');

DELETE FROM auth_menu WHERE code = 'TENANT_ENTERPRISE_SETTINGS';
