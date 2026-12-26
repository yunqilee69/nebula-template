-- ============================================================================
-- storage_quota_usage 升级为 BaseEntity 结构（PostgreSQL）
-- 旧结构：tenant_id 作为主键；目标：id 主键 + tenant_id 唯一索引，
-- 并补充 is_limited / create_time 审计列。表不存在或已是新结构时为空操作。
-- ============================================================================

DO $$
DECLARE
    pk_name text;
BEGIN
    IF to_regclass('storage_quota_usage') IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM pg_attribute
            WHERE attrelid = 'storage_quota_usage'::regclass
              AND attname = 'id'
              AND NOT attisdropped
        ) THEN
            ALTER TABLE storage_quota_usage ADD COLUMN id CHAR(32);
        END IF;

        IF NOT EXISTS (
            SELECT 1 FROM pg_attribute
            WHERE attrelid = 'storage_quota_usage'::regclass
              AND attname = 'is_limited'
              AND NOT attisdropped
        ) THEN
            ALTER TABLE storage_quota_usage
                ADD COLUMN is_limited BOOLEAN NOT NULL DEFAULT TRUE;
        END IF;

        IF NOT EXISTS (
            SELECT 1 FROM pg_attribute
            WHERE attrelid = 'storage_quota_usage'::regclass
              AND attname = 'create_time'
              AND NOT attisdropped
        ) THEN
            ALTER TABLE storage_quota_usage
                ADD COLUMN create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;
        END IF;

        UPDATE storage_quota_usage
        SET id = REPLACE(gen_random_uuid()::text, '-', '')
        WHERE id IS NULL;

        ALTER TABLE storage_quota_usage ALTER COLUMN id SET NOT NULL;

        SELECT c.conname INTO pk_name
        FROM pg_constraint c
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
        WHERE c.conrelid = 'storage_quota_usage'::regclass
          AND c.contype = 'p'
          AND a.attname = 'tenant_id'
        LIMIT 1;

        IF pk_name IS NOT NULL THEN
            EXECUTE format('ALTER TABLE storage_quota_usage DROP CONSTRAINT %I', pk_name);
        END IF;

        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conrelid = 'storage_quota_usage'::regclass AND contype = 'p'
        ) THEN
            ALTER TABLE storage_quota_usage ADD PRIMARY KEY (id);
        END IF;

        EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS uk_storage_quota_usage_tenant '
            || 'ON storage_quota_usage (tenant_id)';

        COMMENT ON COLUMN storage_quota_usage.id IS '主键，UUID v7';
        COMMENT ON COLUMN storage_quota_usage.is_limited IS '是否启用配额上限校验';
        COMMENT ON COLUMN storage_quota_usage.create_time IS '创建时间';
        COMMENT ON COLUMN storage_quota_usage.update_time IS '更新时间';
    END IF;
END $$;
