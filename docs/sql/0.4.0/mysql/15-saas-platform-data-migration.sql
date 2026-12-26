-- ============================================================================
-- SaaS 重构：一次性、破坏式数据迁移（不可回滚）
--
-- 前置：
--   1. 已执行 14-saas-platform-config.sql；
--   2. 已对 auth_* / sys_dict_* / sys_param / scheduler_job* / storage_* / sys_notify_* 做物理备份；
--   3. 应用已停止写入。
-- 口径：__system__ 不保留、不设过渡期；等值复制行删除，让平台行继承生效。
-- ============================================================================

-- ---------- 0. 物理备份 ----------
CREATE TABLE IF NOT EXISTS bak_saas_v040_auth_tenant AS SELECT * FROM auth_tenant;
CREATE TABLE IF NOT EXISTS bak_saas_v040_auth_user AS SELECT * FROM auth_user;
CREATE TABLE IF NOT EXISTS bak_saas_v040_auth_menu AS SELECT * FROM auth_menu;
CREATE TABLE IF NOT EXISTS bak_saas_v040_sys_dict_type AS SELECT * FROM sys_dict_type;
CREATE TABLE IF NOT EXISTS bak_saas_v040_sys_dict_item AS SELECT * FROM sys_dict_item;
CREATE TABLE IF NOT EXISTS bak_saas_v040_sys_param AS SELECT * FROM sys_param;
CREATE TABLE IF NOT EXISTS bak_saas_v040_scheduler_job AS SELECT * FROM scheduler_job;
CREATE TABLE IF NOT EXISTS bak_saas_v040_sys_notify_template AS SELECT * FROM sys_notify_template;

-- ---------- 1. __system__ 转为平台行（只转"目录/授权"类） ----------
UPDATE auth_role SET tenant_id = '0' WHERE tenant_id = '__system__';
UPDATE auth_menu SET tenant_id = '0' WHERE tenant_id = '__system__';
UPDATE auth_button SET tenant_id = '0' WHERE tenant_id = '__system__';
UPDATE auth_api SET tenant_id = '0' WHERE tenant_id = '__system__';
UPDATE auth_permission SET tenant_id = '0' WHERE tenant_id = '__system__';

UPDATE sys_dict_type SET tenant_id = '0', is_builtin = 1 WHERE tenant_id = '__system__';
UPDATE sys_dict_item SET tenant_id = '0' WHERE tenant_id = '__system__';
UPDATE sys_param SET tenant_id = '0' WHERE tenant_id = '__system__';

UPDATE sys_notify_category SET tenant_id = '0' WHERE tenant_id = '__system__';
UPDATE sys_notify_template SET tenant_id = '0' WHERE tenant_id = '__system__';
UPDATE sys_notify_template_field SET tenant_id = '0' WHERE tenant_id = '__system__';
UPDATE sys_notify_template_variant SET tenant_id = '0' WHERE tenant_id = '__system__';

-- ---------- 2. 物理删除 __system__ 的组织/账号/关联与租户行 ----------
DELETE FROM auth_user_role WHERE tenant_id = '__system__' OR user_id IN (SELECT id FROM auth_user WHERE tenant_id = '__system__');
DELETE FROM auth_user_org WHERE tenant_id = '__system__' OR user_id IN (SELECT id FROM auth_user WHERE tenant_id = '__system__');
DELETE FROM auth_user WHERE tenant_id = '__system__';
DELETE FROM auth_org WHERE tenant_id = '__system__';
DELETE FROM auth_tenant_domain WHERE tenant_id = '__system__';
DELETE FROM auth_tenant_invitation WHERE tenant_id = '__system__';
DELETE FROM auth_tenant WHERE id = '__system__';

-- ---------- 3. 删除与平台行完全等值的租户复制行（让继承生效） ----------
DELETE t FROM sys_dict_type t
JOIN sys_dict_type p ON p.tenant_id = '0' AND p.code = t.code
WHERE t.tenant_id <> '0' AND t.platform_type_id IS NULL
  AND (t.name <=> p.name) AND (t.remark <=> p.remark);

DELETE i FROM sys_dict_item i
JOIN sys_dict_item p ON p.tenant_id = '0' AND p.dict_code = i.dict_code AND p.item_value = i.item_value
WHERE i.tenant_id <> '0' AND i.platform_item_id IS NULL
  AND (i.name <=> p.name) AND (i.sort <=> p.sort) AND (i.is_enabled <=> p.is_enabled)
  AND (i.tag_color <=> p.tag_color) AND (i.remark <=> p.remark);

DELETE t FROM sys_notify_template t
JOIN sys_notify_template p ON p.tenant_id = '0' AND p.template_code = t.template_code
WHERE t.tenant_id <> '0' AND t.platform_template_id IS NULL
  AND (t.template_name <=> p.template_name) AND (t.remark <=> p.remark)
  AND (t.category_code <=> p.category_code);

DELETE c FROM sys_notify_category c
JOIN sys_notify_category p ON p.tenant_id = '0' AND p.code = c.code
WHERE c.tenant_id <> '0' AND c.platform_category_id IS NULL
  AND (c.name <=> p.name) AND (c.description <=> p.description)
  AND (c.allowed_channels <=> p.allowed_channels) AND (c.sort <=> p.sort);

-- ---------- 4. 租户回填 ----------
UPDATE auth_tenant
SET template_code = COALESCE(template_code, 'default'),
    template_version = COALESCE(template_version, 1),
    provision_status = 'ACTIVE'
WHERE id <> '__system__';

-- ---------- 5. 定时任务：定义收敛到平台层 ----------
-- 保留默认租户的一份定义作为平台定义；其余租户的差异参数进入 scheduler_job_param。
INSERT INTO scheduler_job_param (id, tenant_id, job_code, param_json, param_version)
SELECT REPLACE(UUID(), '-', ''), j.tenant_id, j.job_code, j.default_param_json, 1
FROM scheduler_job j
WHERE j.tenant_id NOT IN ('0', '0194f3c8b6b77c0d91a7d9af9c7d0100')
  AND j.default_param_json IS NOT NULL;

UPDATE scheduler_job SET tenant_id = '0' WHERE tenant_id = '0194f3c8b6b77c0d91a7d9af9c7d0100';
DELETE FROM scheduler_job WHERE tenant_id <> '0';

-- Quartz 旧 trigger 全部清空，启动后按 0:jobCode 重建
DELETE FROM QRTZ_CRON_TRIGGERS;
DELETE FROM QRTZ_SIMPLE_TRIGGERS;
DELETE FROM QRTZ_TRIGGERS;
DELETE FROM QRTZ_JOB_DETAILS;

-- ---------- 6. 存储用量初始化 ----------
INSERT INTO storage_quota_usage (
    id, tenant_id, used_bytes, reserved_bytes, is_limited, create_time, update_time
)
SELECT REPLACE(UUID(), '-', ''), tenant_id,
       COALESCE(SUM(file_size), 0), 0, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM storage_file
GROUP BY tenant_id
ON DUPLICATE KEY UPDATE used_bytes = VALUES(used_bytes);

-- 默认租户不限制配额上限，但继续记录用量
UPDATE storage_quota_usage
SET is_limited = 0, update_time = CURRENT_TIMESTAMP
WHERE tenant_id IN (SELECT id FROM auth_tenant WHERE code = 'default');

-- 未完成的直传/分片任务全部置过期，由清理作业释放
UPDATE storage_upload_task
SET expire_time = CURRENT_TIMESTAMP
WHERE status IN ('INIT', 'UPLOADING');

-- ---------- 7. 第三方绑定命名空间回填 ----------
UPDATE auth_oauth2_account
SET namespace_type = 'WECHAT_APP',
    namespace_id = COALESCE(JSON_UNQUOTE(JSON_EXTRACT(provider_attributes, '$.appId')), 'wechat-app'),
    external_subject = COALESCE(JSON_UNQUOTE(JSON_EXTRACT(provider_attributes, '$.openid')), provider_user_id)
WHERE namespace_type IS NULL AND provider_id LIKE '%wechat%';

UPDATE auth_oauth2_account
SET namespace_type = 'GITHUB',
    namespace_id = 'github',
    external_subject = provider_user_id
WHERE namespace_type IS NULL AND provider_id LIKE '%github%';

UPDATE auth_oauth2_account
SET namespace_type = 'OIDC_ISSUER',
    namespace_id = provider_id,
    external_subject = provider_user_id
WHERE namespace_type IS NULL;

-- 判不出命名空间的历史绑定直接删除，让用户重新绑定（不保留人工隔离表）
DELETE FROM auth_oauth2_account WHERE namespace_type IS NULL OR external_subject IS NULL;

-- ---------- 8. 唯一键重建 ----------
ALTER TABLE auth_oauth2_account DROP INDEX uk_provider_user;
ALTER TABLE auth_oauth2_account
    ADD UNIQUE KEY uk_oauth2_external (tenant_id, provider_config_id, namespace_type, namespace_id, external_subject);

-- ---------- 9. 平台字典类型标记 ----------
UPDATE sys_dict_type SET is_builtin = 1 WHERE tenant_id = '0';

-- ---------- 10. 开户模板初始行（内容与代码模板一致） ----------
INSERT INTO auth_tenant_template (id, code, name, version, status, content_json, remark, create_time, update_time)
SELECT REPLACE(UUID(), '-', ''), 'default', '默认模板', 1, 'PUBLISHED',
       '{"roles":[{"code":"ADMIN","name":"管理员","builtin":true},{"code":"MEMBER","name":"成员","builtin":true}],"entitlements":{"storage.quota.bytes":10737418240},"defaults":{"locale":"zh-CN","timezone":"Asia/Shanghai"}}',
       '由 __system__ 模板导出', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM auth_tenant_template WHERE code = 'default' AND version = 1);
