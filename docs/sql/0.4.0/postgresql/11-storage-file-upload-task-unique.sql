-- ============================================================================
-- Nebula 升级脚本（PostgreSQL，未发版）：正式文件的上传任务改为租户内唯一
--
-- 同一个上传任务只能转正一次。应用层的行锁挡不住锁失败时的并发插入，
-- 因此用唯一索引兜底：第二次插入失败，整笔转正事务回滚。
-- 幂等：索引已存在时跳过。执行前需确认没有 (tenant_id, upload_task_id) 重复行。
-- ============================================================================

CREATE UNIQUE INDEX IF NOT EXISTS uk_storage_file_upload_task
    ON storage_file (tenant_id, upload_task_id);

DROP INDEX IF EXISTS idx_storage_file_upload_task;
