-- ============================================================================
-- 存储配额口径切换为「只统计正式文件」（PostgreSQL）
--
-- 旧口径在直传完成（仍是临时文件）时就计入 used_bytes，且正式文件释放时从未扣减；
-- 本次改为：临时上传不校验、不占用配额；绑定为正式文件时按 storage_file 记录逐条累加；
-- 释放/删除正式文件记录时按记录大小扣减。本脚本用正式文件记录重算历史用量，
-- 并移除已废弃的上传任务预留列。可重复执行。
-- ============================================================================

UPDATE storage_quota_usage q
SET used_bytes = COALESCE((
        SELECT SUM(f.file_size)
        FROM storage_file f
        WHERE f.tenant_id = q.tenant_id
    ), 0),
    reserved_bytes = 0,
    update_time = CURRENT_TIMESTAMP;

INSERT INTO storage_quota_usage (
    id, tenant_id, used_bytes, reserved_bytes, is_limited, create_time, update_time
)
SELECT REPLACE(gen_random_uuid()::text, '-', ''), f.tenant_id,
       COALESCE(SUM(f.file_size), 0), 0, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM storage_file f
GROUP BY f.tenant_id
ON CONFLICT (tenant_id) DO UPDATE SET
    used_bytes = EXCLUDED.used_bytes,
    reserved_bytes = 0,
    update_time = CURRENT_TIMESTAMP;

ALTER TABLE storage_upload_task DROP COLUMN IF EXISTS reserve_bytes;

COMMENT ON COLUMN storage_quota_usage.used_bytes IS '正式文件占用';
COMMENT ON COLUMN storage_quota_usage.reserved_bytes IS '预留字节（临时上传不预留，固定为 0）';
