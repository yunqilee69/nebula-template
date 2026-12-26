-- ============================================================================
-- Nebula 升级脚本（MySQL，未发版）：正式文件的上传任务改为租户内唯一
--
-- 同一个上传任务只能转正一次。应用层的行锁挡不住锁失败时的并发插入，
-- 因此用唯一索引兜底：第二次插入失败，整笔转正事务回滚。
-- 幂等：索引已存在时跳过。执行前需确认没有 (tenant_id, upload_task_id) 重复行。
-- ============================================================================

SET @index_exists = (
    SELECT COUNT(1) FROM information_schema.statistics
    WHERE table_schema = DATABASE()
      AND table_name = 'storage_file'
      AND index_name = 'uk_storage_file_upload_task'
);
SET @ddl = IF(@index_exists = 0,
    'ALTER TABLE storage_file ADD UNIQUE KEY uk_storage_file_upload_task (tenant_id, upload_task_id)',
    'SELECT 1');
PREPARE storage_file_upload_task_unique FROM @ddl;
EXECUTE storage_file_upload_task_unique;
DEALLOCATE PREPARE storage_file_upload_task_unique;

SET @old_index_exists = (
    SELECT COUNT(1) FROM information_schema.statistics
    WHERE table_schema = DATABASE()
      AND table_name = 'storage_file'
      AND index_name = 'idx_storage_file_upload_task'
);
SET @drop_ddl = IF(@old_index_exists > 0,
    'ALTER TABLE storage_file DROP INDEX idx_storage_file_upload_task',
    'SELECT 1');
PREPARE storage_file_upload_task_drop FROM @drop_ddl;
EXECUTE storage_file_upload_task_drop;
DEALLOCATE PREPARE storage_file_upload_task_drop;
