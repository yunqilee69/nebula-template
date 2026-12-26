-- ============================================================================
-- Nebula - PostgreSQL 布尔列类型修正（增量脚本，仅 PostgreSQL）
-- File: 01-boolean-column-types.sql
-- 背景:
--   以下列在实体中是 Boolean，MySQL 建表用 TINYINT(1) / VARCHAR(1)，驱动会把
--   setBoolean 转成 1/0，工作正常；但 PostgreSQL 建表沿用了 SMALLINT / VARCHAR(1)，
--   PostgreSQL 不会把 boolean 隐式转成 smallint/varchar，MyBatis 默认
--   BooleanTypeHandler 与 Quartz 的 setBoolean 写入会直接报类型不匹配。
--   全量初始化脚本（init/postgresql/）已同步改为 BOOLEAN，本脚本用于存量 PG 库升级。
-- 影响列:
--   auth_login_record.is_success
--   scheduler_job.enabled / manual_trigger_enabled / param_override_enabled
--   qrtz_job_details 的 4 个布尔列
--   qrtz_simprop_triggers 的 2 个布尔列
--   qrtz_fired_triggers 的 2 个布尔列
-- 幂等:
--   USING 统一走 col::text，SMALLINT / VARCHAR / BOOLEAN 三种来源都能求值；
--   列已是 BOOLEAN 时 ALTER COLUMN ... TYPE BOOLEAN 为无操作。
-- ============================================================================

SET search_path TO public;

ALTER TABLE auth_login_record
    ALTER COLUMN is_success DROP DEFAULT,
    ALTER COLUMN is_success TYPE BOOLEAN USING (LOWER(is_success::text) IN ('1', 'true', 't', 'y', 'yes')),
    ALTER COLUMN is_success SET DEFAULT FALSE;

ALTER TABLE scheduler_job
    ALTER COLUMN enabled DROP DEFAULT,
    ALTER COLUMN enabled TYPE BOOLEAN USING (LOWER(enabled::text) IN ('1', 'true', 't', 'y', 'yes')),
    ALTER COLUMN enabled SET DEFAULT TRUE,
    ALTER COLUMN manual_trigger_enabled DROP DEFAULT,
    ALTER COLUMN manual_trigger_enabled TYPE BOOLEAN USING (LOWER(manual_trigger_enabled::text) IN ('1', 'true', 't', 'y', 'yes')),
    ALTER COLUMN manual_trigger_enabled SET DEFAULT TRUE,
    ALTER COLUMN param_override_enabled DROP DEFAULT,
    ALTER COLUMN param_override_enabled TYPE BOOLEAN USING (LOWER(param_override_enabled::text) IN ('1', 'true', 't', 'y', 'yes')),
    ALTER COLUMN param_override_enabled SET DEFAULT TRUE;

-- Quartz 可空列带 DEFAULT NULL，PostgreSQL 不允许该默认值自动转 boolean，先 DROP DEFAULT。
ALTER TABLE qrtz_job_details
    ALTER COLUMN is_durable TYPE BOOLEAN USING (LOWER(is_durable::text) IN ('1', 'true', 't', 'y', 'yes')),
    ALTER COLUMN is_nonconcurrent TYPE BOOLEAN USING (LOWER(is_nonconcurrent::text) IN ('1', 'true', 't', 'y', 'yes')),
    ALTER COLUMN is_update_data TYPE BOOLEAN USING (LOWER(is_update_data::text) IN ('1', 'true', 't', 'y', 'yes')),
    ALTER COLUMN requests_recovery TYPE BOOLEAN USING (LOWER(requests_recovery::text) IN ('1', 'true', 't', 'y', 'yes'));

ALTER TABLE qrtz_simprop_triggers
    ALTER COLUMN bool_prop_1 DROP DEFAULT,
    ALTER COLUMN bool_prop_1 TYPE BOOLEAN USING (LOWER(bool_prop_1::text) IN ('1', 'true', 't', 'y', 'yes')),
    ALTER COLUMN bool_prop_2 DROP DEFAULT,
    ALTER COLUMN bool_prop_2 TYPE BOOLEAN USING (LOWER(bool_prop_2::text) IN ('1', 'true', 't', 'y', 'yes'));

ALTER TABLE qrtz_fired_triggers
    ALTER COLUMN is_nonconcurrent DROP DEFAULT,
    ALTER COLUMN is_nonconcurrent TYPE BOOLEAN USING (LOWER(is_nonconcurrent::text) IN ('1', 'true', 't', 'y', 'yes')),
    ALTER COLUMN requests_recovery DROP DEFAULT,
    ALTER COLUMN requests_recovery TYPE BOOLEAN USING (LOWER(requests_recovery::text) IN ('1', 'true', 't', 'y', 'yes'));
