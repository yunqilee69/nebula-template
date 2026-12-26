-- SaaS 重构迁移校验（PostgreSQL）：每条查询都必须返回 0 或空结果。

SELECT 'auth_tenant' AS t, COUNT(*) AS n FROM auth_tenant WHERE id = '__system__'
UNION ALL SELECT 'auth_user', COUNT(*) FROM auth_user WHERE tenant_id = '__system__'
UNION ALL SELECT 'auth_org', COUNT(*) FROM auth_org WHERE tenant_id = '__system__'
UNION ALL SELECT 'auth_role', COUNT(*) FROM auth_role WHERE tenant_id = '__system__'
UNION ALL SELECT 'auth_menu', COUNT(*) FROM auth_menu WHERE tenant_id = '__system__'
UNION ALL SELECT 'auth_button', COUNT(*) FROM auth_button WHERE tenant_id = '__system__'
UNION ALL SELECT 'auth_api', COUNT(*) FROM auth_api WHERE tenant_id = '__system__'
UNION ALL SELECT 'auth_permission', COUNT(*) FROM auth_permission WHERE tenant_id = '__system__'
UNION ALL SELECT 'sys_dict_type', COUNT(*) FROM sys_dict_type WHERE tenant_id = '__system__'
UNION ALL SELECT 'sys_param', COUNT(*) FROM sys_param WHERE tenant_id = '__system__';

SELECT 'platform_dict_types' AS metric, COUNT(*) AS n FROM sys_dict_type WHERE tenant_id = '0'
UNION ALL SELECT 'platform_dict_items', COUNT(*) FROM sys_dict_item WHERE tenant_id = '0'
UNION ALL SELECT 'platform_roles', COUNT(*) FROM auth_role WHERE tenant_id = '0'
UNION ALL SELECT 'platform_menus', COUNT(*) FROM auth_menu WHERE tenant_id = '0'
UNION ALL SELECT 'platform_scheduler_jobs', COUNT(*) FROM scheduler_job WHERE tenant_id = '0';

SELECT tenant_id, dict_code, item_value, COUNT(*) AS n
FROM sys_dict_item GROUP BY tenant_id, dict_code, item_value HAVING COUNT(*) > 1;

SELECT i.id, i.tenant_id, i.platform_item_id
FROM sys_dict_item i
LEFT JOIN sys_dict_item p ON p.id = i.platform_item_id AND p.tenant_id = '0'
WHERE i.platform_item_id IS NOT NULL AND p.id IS NULL;

SELECT COUNT(*) AS equal_dict_rows FROM sys_dict_item i
JOIN sys_dict_item p ON p.tenant_id = '0' AND p.dict_code = i.dict_code AND p.item_value = i.item_value
WHERE i.tenant_id <> '0' AND i.platform_item_id IS NULL
  AND i.name IS NOT DISTINCT FROM p.name
  AND i.sort IS NOT DISTINCT FROM p.sort
  AND i.is_enabled IS NOT DISTINCT FROM p.is_enabled;

SELECT id, template_code, template_version, provision_status FROM auth_tenant
WHERE template_code IS NULL OR template_version IS NULL OR provision_status <> 'ACTIVE';

SELECT tenant_id, COUNT(*) AS n FROM scheduler_job WHERE tenant_id <> '0' GROUP BY tenant_id;

SELECT q.tenant_id, q.used_bytes, COALESCE(f.total, 0) AS actual, q.reserved_bytes
FROM storage_quota_usage q
LEFT JOIN (SELECT tenant_id, SUM(file_size) AS total FROM storage_file GROUP BY tenant_id) f
  ON f.tenant_id = q.tenant_id
WHERE q.used_bytes <> COALESCE(f.total, 0) OR q.reserved_bytes <> 0;

SELECT COUNT(*) AS unbound_identity FROM auth_oauth2_account
WHERE namespace_type IS NULL OR namespace_id IS NULL OR external_subject IS NULL;

SELECT indexname FROM pg_indexes
WHERE schemaname = current_schema()
  AND indexname IN ('uk_dict_item_value', 'uk_dict_type_platform', 'uk_oauth2_external',
                    'uk_notify_template_platform', 'uk_notify_category_platform',
                    'uk_provision_step', 'uk_job_param');
