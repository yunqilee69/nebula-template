-- ============================================================================
-- SaaS 重构：一次性、破坏式数据迁移（PostgreSQL，不可回滚）
-- 前置：已执行 14-saas-platform-config.sql；已做物理备份；应用已停止写入。
-- ============================================================================

CREATE TABLE IF NOT EXISTS bak_saas_v040_auth_tenant AS SELECT * FROM auth_tenant;
CREATE TABLE IF NOT EXISTS bak_saas_v040_auth_user AS SELECT * FROM auth_user;
CREATE TABLE IF NOT EXISTS bak_saas_v040_auth_menu AS SELECT * FROM auth_menu;
CREATE TABLE IF NOT EXISTS bak_saas_v040_sys_dict_type AS SELECT * FROM sys_dict_type;
CREATE TABLE IF NOT EXISTS bak_saas_v040_sys_dict_item AS SELECT * FROM sys_dict_item;
CREATE TABLE IF NOT EXISTS bak_saas_v040_sys_param AS SELECT * FROM sys_param;
CREATE TABLE IF NOT EXISTS bak_saas_v040_scheduler_job AS SELECT * FROM scheduler_job;
CREATE TABLE IF NOT EXISTS bak_saas_v040_sys_notify_template AS SELECT * FROM sys_notify_template;

UPDATE auth_role SET tenant_id = '0' WHERE tenant_id = '__system__';
UPDATE auth_menu SET tenant_id = '0' WHERE tenant_id = '__system__';
UPDATE auth_button SET tenant_id = '0' WHERE tenant_id = '__system__';
UPDATE auth_api SET tenant_id = '0' WHERE tenant_id = '__system__';
UPDATE auth_permission SET tenant_id = '0' WHERE tenant_id = '__system__';

UPDATE sys_dict_type SET tenant_id = '0', is_builtin = TRUE WHERE tenant_id = '__system__';
UPDATE sys_dict_item SET tenant_id = '0' WHERE tenant_id = '__system__';
UPDATE sys_param SET tenant_id = '0' WHERE tenant_id = '__system__';

UPDATE sys_notify_category SET tenant_id = '0' WHERE tenant_id = '__system__';
UPDATE sys_notify_template SET tenant_id = '0' WHERE tenant_id = '__system__';
UPDATE sys_notify_template_field SET tenant_id = '0' WHERE tenant_id = '__system__';
UPDATE sys_notify_template_variant SET tenant_id = '0' WHERE tenant_id = '__system__';

DELETE FROM auth_user_role WHERE tenant_id = '__system__'
   OR user_id IN (SELECT id FROM auth_user WHERE tenant_id = '__system__');
DELETE FROM auth_user_org WHERE tenant_id = '__system__'
   OR user_id IN (SELECT id FROM auth_user WHERE tenant_id = '__system__');
DELETE FROM auth_user WHERE tenant_id = '__system__';
DELETE FROM auth_org WHERE tenant_id = '__system__';
DELETE FROM auth_tenant_domain WHERE tenant_id = '__system__';
DELETE FROM auth_tenant_invitation WHERE tenant_id = '__system__';
DELETE FROM auth_tenant WHERE id = '__system__';

DELETE FROM sys_dict_type t
USING sys_dict_type p
WHERE p.tenant_id = '0' AND p.code = t.code
  AND t.tenant_id <> '0' AND t.platform_type_id IS NULL
  AND t.name IS NOT DISTINCT FROM p.name
  AND t.remark IS NOT DISTINCT FROM p.remark;

DELETE FROM sys_dict_item i
USING sys_dict_item p
WHERE p.tenant_id = '0' AND p.dict_code = i.dict_code AND p.item_value = i.item_value
  AND i.tenant_id <> '0' AND i.platform_item_id IS NULL
  AND i.name IS NOT DISTINCT FROM p.name
  AND i.sort IS NOT DISTINCT FROM p.sort
  AND i.is_enabled IS NOT DISTINCT FROM p.is_enabled
  AND i.tag_color IS NOT DISTINCT FROM p.tag_color
  AND i.remark IS NOT DISTINCT FROM p.remark;

DELETE FROM sys_notify_template t
USING sys_notify_template p
WHERE p.tenant_id = '0' AND p.template_code = t.template_code
  AND t.tenant_id <> '0' AND t.platform_template_id IS NULL
  AND t.template_name IS NOT DISTINCT FROM p.template_name
  AND t.remark IS NOT DISTINCT FROM p.remark
  AND t.category_code IS NOT DISTINCT FROM p.category_code;

DELETE FROM sys_notify_category c
USING sys_notify_category p
WHERE p.tenant_id = '0' AND p.code = c.code
  AND c.tenant_id <> '0' AND c.platform_category_id IS NULL
  AND c.name IS NOT DISTINCT FROM p.name
  AND c.description IS NOT DISTINCT FROM p.description
  AND c.allowed_channels IS NOT DISTINCT FROM p.allowed_channels
  AND c.sort IS NOT DISTINCT FROM p.sort;

UPDATE auth_tenant
SET template_code = COALESCE(template_code, 'default'),
    template_version = COALESCE(template_version, 1),
    provision_status = 'ACTIVE'
WHERE id <> '__system__';

INSERT INTO scheduler_job_param (id, tenant_id, job_code, param_json, param_version)
SELECT replace(gen_random_uuid()::text, '-', ''), j.tenant_id, j.job_code, j.default_param_json, 1
FROM scheduler_job j
WHERE j.tenant_id NOT IN ('0', '0194f3c8b6b77c0d91a7d9af9c7d0100')
  AND j.default_param_json IS NOT NULL;

UPDATE scheduler_job SET tenant_id = '0' WHERE tenant_id = '0194f3c8b6b77c0d91a7d9af9c7d0100';
DELETE FROM scheduler_job WHERE tenant_id <> '0';

DELETE FROM qrtz_cron_triggers;
DELETE FROM qrtz_simple_triggers;
DELETE FROM qrtz_triggers;
DELETE FROM qrtz_job_details;

INSERT INTO storage_quota_usage (
    id, tenant_id, used_bytes, reserved_bytes, is_limited, create_time, update_time
)
SELECT REPLACE(gen_random_uuid()::text, '-', ''), tenant_id,
       COALESCE(SUM(file_size), 0), 0, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM storage_file GROUP BY tenant_id
ON CONFLICT (tenant_id) DO UPDATE SET used_bytes = EXCLUDED.used_bytes;

UPDATE storage_quota_usage
SET is_limited = FALSE, update_time = CURRENT_TIMESTAMP
WHERE tenant_id IN (SELECT id FROM auth_tenant WHERE code = 'default');

UPDATE storage_upload_task SET expire_time = CURRENT_TIMESTAMP WHERE status IN ('INIT', 'UPLOADING');

UPDATE auth_oauth2_account
SET namespace_type = 'WECHAT_APP',
    namespace_id = COALESCE(provider_attributes::jsonb ->> 'appId', 'wechat-app'),
    external_subject = COALESCE(provider_attributes::jsonb ->> 'openid', provider_user_id)
WHERE namespace_type IS NULL AND provider_id LIKE '%wechat%';

UPDATE auth_oauth2_account
SET namespace_type = 'GITHUB', namespace_id = 'github', external_subject = provider_user_id
WHERE namespace_type IS NULL AND provider_id LIKE '%github%';

UPDATE auth_oauth2_account
SET namespace_type = 'OIDC_ISSUER', namespace_id = provider_id, external_subject = provider_user_id
WHERE namespace_type IS NULL;

DELETE FROM auth_oauth2_account WHERE namespace_type IS NULL OR external_subject IS NULL;

DROP INDEX IF EXISTS uk_provider_user;
CREATE UNIQUE INDEX IF NOT EXISTS uk_oauth2_external
    ON auth_oauth2_account (tenant_id, provider_config_id, namespace_type, namespace_id, external_subject);

UPDATE sys_dict_type SET is_builtin = TRUE WHERE tenant_id = '0';

INSERT INTO auth_tenant_template (id, code, name, version, status, content_json, remark, create_time, update_time)
SELECT replace(gen_random_uuid()::text, '-', ''), 'default', '默认模板', 1, 'PUBLISHED',
       '{"roles":[{"code":"ADMIN","name":"管理员","builtin":true},{"code":"MEMBER","name":"成员","builtin":true}],"entitlements":{"storage.quota.bytes":10737418240},"defaults":{"locale":"zh-CN","timezone":"Asia/Shanghai"}}',
       '由 __system__ 模板导出', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM auth_tenant_template WHERE code = 'default' AND version = 1);
