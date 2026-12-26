-- ============================================================================
-- Nebula - 布尔列类型修正（增量脚本，仅 MySQL）
-- File: 01-boolean-column-types.sql
-- 说明:
--   本版本的布尔列修正只涉及 PostgreSQL（SMALLINT / VARCHAR(1) -> BOOLEAN）。
--   MySQL 侧对应列本来就是 TINYINT(1) / VARCHAR(1)，MyBatis 与 Quartz 通过
--   setBoolean 写入时由 MySQL 驱动转成 1/0，不需要 DDL 变更。
--   保留同名脚本是为了与 postgresql/ 目录成对，升级时按方言整目录执行。
-- ============================================================================

SELECT 1;
