-- ============================================================================
-- Nebula - Quartz 索引对齐官方 MySQL DDL（增量脚本，仅 MySQL）
-- File: 02-quartz-indexes.sql
-- 背景:
--   全量初始化脚本补 qrtz_job_details(SCHED_NAME, JOB_GROUP) 的 IDX_QRTZ_J_GRP，
--   与 Quartz 2.5.2 官方 tables_mysql_innodb.sql 对齐。
-- 幂等:
--   MySQL 的 CREATE INDEX 不支持 IF NOT EXISTS，先查 information_schema 再动态执行；
--   表名/索引名按大写比较，兼容 lower_case_table_names=0 的 Linux 实例。
-- ============================================================================

SET @ddl = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE QRTZ_JOB_DETAILS ADD INDEX IDX_QRTZ_J_GRP (SCHED_NAME, JOB_GROUP)',
        'SELECT 1'
    )
    FROM information_schema.statistics
    WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'QRTZ_JOB_DETAILS'
      AND UPPER(index_name) = 'IDX_QRTZ_J_GRP'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
