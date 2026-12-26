-- ============================================================================
-- 存储配额口径切换为「只统计正式文件」（MySQL）
--
-- 旧口径在直传完成（仍是临时文件）时就计入 used_bytes，且正式文件释放时从未扣减；
-- 本次改为：临时上传不校验、不占用配额；绑定为正式文件时按 storage_file 记录逐条累加；
-- 释放/删除正式文件记录时按记录大小扣减。本脚本用正式文件记录重算历史用量，
-- 并移除已废弃的上传任务预留列。可重复执行。
-- ============================================================================

UPDATE storage_quota_usage q
LEFT JOIN (
    SELECT tenant_id, SUM(file_size) AS total
    FROM storage_file
    GROUP BY tenant_id
) f ON f.tenant_id = q.tenant_id
SET q.used_bytes = COALESCE(f.total, 0),
    q.reserved_bytes = 0,
    q.update_time = CURRENT_TIMESTAMP;

INSERT INTO storage_quota_usage (
    id, tenant_id, used_bytes, reserved_bytes, is_limited, create_time, update_time
)
SELECT REPLACE(UUID(), '-', ''), f.tenant_id,
       COALESCE(SUM(f.file_size), 0), 0, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM storage_file f
GROUP BY f.tenant_id
ON DUPLICATE KEY UPDATE
    used_bytes = VALUES(used_bytes),
    reserved_bytes = 0,
    update_time = CURRENT_TIMESTAMP;

SET @sql = IF(
    (SELECT COUNT(*) FROM information_schema.columns
     WHERE table_schema = DATABASE()
       AND table_name = 'storage_upload_task'
       AND column_name = 'reserve_bytes') > 0,
    'ALTER TABLE storage_upload_task DROP COLUMN reserve_bytes',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

ALTER TABLE storage_quota_usage
    MODIFY COLUMN used_bytes BIGINT NOT NULL DEFAULT 0 COMMENT '正式文件占用',
    MODIFY COLUMN reserved_bytes BIGINT NOT NULL DEFAULT 0 COMMENT '预留字节（临时上传不预留，固定为 0）';
