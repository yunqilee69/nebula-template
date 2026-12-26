-- Persistent per-tenant content sentinels serialize bind, release and final cleanup.
CREATE TABLE IF NOT EXISTS storage_content_lock (
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    file_hash CHAR(64) NOT NULL,
    file_size BIGINT NOT NULL,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, file_hash, file_size)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='内容寻址协调锁';

-- Durable object deletion requests survive process restarts and are retryable after failure.
CREATE TABLE IF NOT EXISTS storage_content_cleanup (
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    storage_key_hash CHAR(64) NOT NULL,
    storage_key VARCHAR(500) NOT NULL,
    file_hash CHAR(64) NOT NULL,
    file_size BIGINT NOT NULL,
    storage_provider VARCHAR(32) NOT NULL,
    storage_bucket VARCHAR(100) DEFAULT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    lease_until DATETIME DEFAULT NULL,
    attempt_count INT NOT NULL DEFAULT 0,
    last_error VARCHAR(1000) DEFAULT NULL,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, storage_key_hash),
    KEY idx_storage_content_cleanup_state (tenant_id, status, lease_until)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='正式内容持久化清理任务';
