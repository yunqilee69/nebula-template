-- ============================================================================
-- storage_quota_usage 升级为 BaseEntity 结构（MySQL）
-- 旧结构：tenant_id 作为主键；目标：id 主键 + tenant_id 唯一索引，
-- 并补充 is_limited / create_time 审计列。表不存在或已是新结构时为空操作。
-- ============================================================================

SET @quota_table_exists = (
    SELECT COUNT(*) FROM information_schema.tables
    WHERE table_schema = DATABASE() AND table_name = 'storage_quota_usage'
);

SET @sql = IF(
    @quota_table_exists > 0 AND (
        SELECT COUNT(*) FROM information_schema.columns
        WHERE table_schema = DATABASE() AND table_name = 'storage_quota_usage' AND column_name = 'id'
    ) = 0,
    'ALTER TABLE storage_quota_usage ADD COLUMN id CHAR(32) NULL FIRST',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
    @quota_table_exists > 0 AND (
        SELECT COUNT(*) FROM information_schema.columns
        WHERE table_schema = DATABASE() AND table_name = 'storage_quota_usage' AND column_name = 'is_limited'
    ) = 0,
    'ALTER TABLE storage_quota_usage ADD COLUMN is_limited TINYINT(1) NOT NULL DEFAULT 1 COMMENT ''是否启用配额上限校验'' AFTER reserved_bytes',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
    @quota_table_exists > 0 AND (
        SELECT COUNT(*) FROM information_schema.columns
        WHERE table_schema = DATABASE() AND table_name = 'storage_quota_usage' AND column_name = 'create_time'
    ) = 0,
    'ALTER TABLE storage_quota_usage ADD COLUMN create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT ''创建时间'' AFTER is_limited',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
    @quota_table_exists > 0,
    'UPDATE storage_quota_usage SET id = REPLACE(UUID(), ''-'', '''') WHERE id IS NULL',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
    @quota_table_exists > 0 AND (
        SELECT COUNT(*) FROM information_schema.columns
        WHERE table_schema = DATABASE() AND table_name = 'storage_quota_usage'
          AND column_name = 'id' AND is_nullable = 'YES'
    ) > 0,
    'ALTER TABLE storage_quota_usage MODIFY COLUMN id CHAR(32) NOT NULL COMMENT ''主键，UUID v7''',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
    @quota_table_exists > 0 AND (
        SELECT COUNT(*) FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'storage_quota_usage'
          AND index_name = 'PRIMARY' AND column_name = 'tenant_id'
    ) > 0,
    'ALTER TABLE storage_quota_usage DROP PRIMARY KEY',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
    @quota_table_exists > 0 AND (
        SELECT COUNT(*) FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'storage_quota_usage'
          AND index_name = 'PRIMARY' AND column_name = 'id'
    ) = 0,
    'ALTER TABLE storage_quota_usage ADD PRIMARY KEY (id)',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
    @quota_table_exists > 0 AND (
        SELECT COUNT(*) FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'storage_quota_usage'
          AND index_name = 'uk_storage_quota_usage_tenant'
    ) = 0,
    'ALTER TABLE storage_quota_usage ADD UNIQUE KEY uk_storage_quota_usage_tenant (tenant_id)',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
