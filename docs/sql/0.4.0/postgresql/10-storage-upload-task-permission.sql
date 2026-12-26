-- ============================================================================
-- Nebula 升级脚本（PostgreSQL，未发版）：登记临时上传任务删除接口权限
--
-- 删除临时上传任务是存储管理操作，仅清除任务临时内容与元数据，不删除正式文件。
-- 接口没有独立菜单或按钮，按 docs/spec/09-security.md 2.3.3 登记在 auth_api。
-- 幂等：按租户与权限 code 补齐资源和 ADMIN API 授权。
-- ============================================================================

SELECT set_config('nebula.default_tenant_id', (SELECT id FROM auth_tenant WHERE code = 'default'), false);

-- 默认租户使用初始化资源 ID；已有该 code 的行仅刷新描述，不改变其 ID。
INSERT INTO auth_api (
    id, tenant_id, code, name, module, sort, remark, status, create_time, update_time
) VALUES
    ('0196dbe0a6f17000a00000000000040f', current_setting('nebula.default_tenant_id'), 'STORAGE_UPLOAD_TASK_DELETE', '删除临时上传任务', 'storage', 15, '删除临时上传任务及临时内容；不删除绑定后的正式文件', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT (tenant_id, code) DO UPDATE SET
    name = EXCLUDED.name,
    module = EXCLUDED.module,
    sort = EXCLUDED.sort,
    remark = EXCLUDED.remark,
    status = EXCLUDED.status,
    update_time = EXCLUDED.update_time;

-- 为升级前已存在的其它租户补齐接口资源。
INSERT INTO auth_api (
    id, tenant_id, code, name, module, sort, remark, status, create_time, update_time
)
SELECT
    REPLACE(gen_random_uuid()::text, '-', ''), t.id, 'STORAGE_UPLOAD_TASK_DELETE', '删除临时上传任务', 'storage', 15,
    '删除临时上传任务及临时内容；不删除绑定后的正式文件', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM auth_tenant t
WHERE t.id <> '__system__'
  AND t.id <> current_setting('nebula.default_tenant_id')
  AND NOT EXISTS (
      SELECT 1 FROM auth_api a
      WHERE a.tenant_id = t.id AND a.code = 'STORAGE_UPLOAD_TASK_DELETE'
  );

-- 已有租户的 ADMIN 角色直接获得该 API 授权。
INSERT INTO auth_permission (
    id, tenant_id, subject_type, subject_id, resource_type, resource_id, effect, scope, create_time, update_time
)
SELECT
    REPLACE(gen_random_uuid()::text, '-', ''), a.tenant_id, 'ROLE', r.id, 'API', a.id, 'Allow', 'ALL', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM auth_api a
JOIN auth_role r ON r.tenant_id = a.tenant_id AND r.code = 'ADMIN'
WHERE a.code = 'STORAGE_UPLOAD_TASK_DELETE'
  AND a.tenant_id <> '__system__'
ON CONFLICT (tenant_id, subject_type, subject_id, resource_type, resource_id) DO NOTHING;

-- 系统租户是后续新租户的模板源：复制 API 行并授予模板 ADMIN。
INSERT INTO auth_api (
    id, tenant_id, code, name, module, sort, remark, status, create_time, update_time
)
SELECT
    ('F' || SUBSTRING(id FROM 2))::CHAR(32), '__system__', code, name, module, sort, remark, status, create_time, update_time
FROM auth_api
WHERE tenant_id = current_setting('nebula.default_tenant_id')
  AND code = 'STORAGE_UPLOAD_TASK_DELETE'
ON CONFLICT (tenant_id, code) DO NOTHING;

INSERT INTO auth_permission (
    id, tenant_id, subject_type, subject_id, resource_type, resource_id, effect, scope, create_time, update_time
)
SELECT
    REPLACE(gen_random_uuid()::text, '-', ''), a.tenant_id, 'ROLE', r.id, 'API', a.id, 'Allow', 'ALL', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM auth_api a
JOIN auth_role r ON r.tenant_id = a.tenant_id AND r.code = 'ADMIN'
WHERE a.code = 'STORAGE_UPLOAD_TASK_DELETE'
  AND a.tenant_id = '__system__'
ON CONFLICT (tenant_id, subject_type, subject_id, resource_type, resource_id) DO NOTHING;
