-- ============================================================================
-- Nebula - Quartz 索引对齐官方 PostgreSQL DDL（增量脚本，仅 PostgreSQL）
-- File: 02-quartz-indexes.sql
-- 背景:
--   全量初始化脚本与 Quartz 2.5.2 官方 tables_postgres.sql 对齐：
--   1. 补 qrtz_job_details(sched_name, job_group) 的 idx_qrtz_j_grp；
--   2. 修正 idx_qrtz_t_jg 的列（旧脚本误写成 trigger_group，官方为 job_group）。
-- 幂等:
--   idx_qrtz_t_jg 先 DROP 再建，旧库的错误定义会被替换；新库 DROP IF EXISTS 为无操作。
-- ============================================================================

SET search_path TO public;

DROP INDEX IF EXISTS idx_qrtz_t_jg;
CREATE INDEX IF NOT EXISTS idx_qrtz_t_jg ON qrtz_triggers (sched_name, job_group);
CREATE INDEX IF NOT EXISTS idx_qrtz_j_grp ON qrtz_job_details (sched_name, job_group);
