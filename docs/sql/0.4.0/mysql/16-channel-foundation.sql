-- Unified channel foundation: tenant-scoped integrations, endpoints, normalized messages,
-- inbound inbox, delivery attempts, and outbound outbox. Safe to re-run.
CREATE TABLE IF NOT EXISTS sys_channel_integration (
    id CHAR(32) NOT NULL,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    platform VARCHAR(32) NOT NULL,
    transport_mode VARCHAR(32) NOT NULL,
    display_name VARCHAR(150) NOT NULL,
    credential_ref VARCHAR(500),
    enabled TINYINT(1) NOT NULL DEFAULT 0,
    desired_state VARCHAR(20) NOT NULL DEFAULT 'STOPPED',
    runtime_state VARCHAR(20) NOT NULL DEFAULT 'STOPPED',
    owner_instance VARCHAR(150),
    lease_until DATETIME,
    connection_epoch BIGINT NOT NULL DEFAULT 0,
    heartbeat_time DATETIME,
    config_json TEXT,
    safe_error_code VARCHAR(80),
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_channel_integration_tenant_id (tenant_id, id),
    KEY idx_channel_integration_tenant_enabled (tenant_id, enabled, platform, transport_mode)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='渠道集成';

CREATE TABLE IF NOT EXISTS sys_channel_endpoint (
    id CHAR(32) NOT NULL,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    integration_id CHAR(32) NOT NULL,
    endpoint_type VARCHAR(32) NOT NULL,
    provider_endpoint_id VARCHAR(255),
    conversation_type VARCHAR(32),
    display_name VARCHAR(150) NOT NULL,
    endpoint_cipher TEXT,
    config_json TEXT,
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_channel_endpoint_tenant_id (tenant_id, id),
    UNIQUE KEY uk_channel_endpoint_provider (tenant_id, integration_id, provider_endpoint_id),
    KEY idx_channel_endpoint_integration (tenant_id, integration_id, enabled)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='渠道端点';

CREATE TABLE IF NOT EXISTS sys_channel_provider_credential (
    id CHAR(32) NOT NULL,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    integration_id CHAR(32) NOT NULL,
    endpoint_id CHAR(32) NOT NULL,
    provider VARCHAR(32) NOT NULL,
    credential_name VARCHAR(64) NOT NULL,
    secret_cipher TEXT NOT NULL,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_channel_provider_credential_scope
        (tenant_id, integration_id, endpoint_id, provider, credential_name),
    KEY idx_channel_provider_credential_endpoint (tenant_id, endpoint_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='渠道 provider 加密凭据';

CREATE TABLE IF NOT EXISTS sys_channel_message (
    id CHAR(32) NOT NULL,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    integration_id CHAR(32) NOT NULL,
    endpoint_id CHAR(32),
    direction VARCHAR(16) NOT NULL,
    message_type VARCHAR(32) NOT NULL,
    schema_version INT NOT NULL,
    payload_json MEDIUMTEXT NOT NULL,
    provider_message_id VARCHAR(255),
    delivery_id VARCHAR(64),
    status VARCHAR(32) NOT NULL,
    trace_id VARCHAR(128),
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_channel_message_tenant_id (tenant_id, id),
    KEY idx_channel_message_endpoint_time (tenant_id, endpoint_id, create_time),
    KEY idx_channel_message_delivery (tenant_id, delivery_id),
    KEY idx_channel_message_provider (tenant_id, integration_id, provider_message_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='渠道消息';

-- Authoritative message attachment relation; Storage source bindings never replace these rows.
CREATE TABLE IF NOT EXISTS sys_channel_message_attachment (
    id CHAR(32) NOT NULL,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    message_id CHAR(32) NOT NULL,
    file_id CHAR(32) NOT NULL,
    direction VARCHAR(16) NOT NULL,
    kind VARCHAR(32) NOT NULL,
    role VARCHAR(64),
    ordinal INT NOT NULL CHECK (ordinal >= 0),
    file_name_snapshot VARCHAR(512),
    mime_type_snapshot VARCHAR(255),
    file_size_snapshot BIGINT NOT NULL,
    file_extension_snapshot VARCHAR(64),
    provider_media_reference VARCHAR(255),
    transfer_status VARCHAR(32) NOT NULL,
    metadata_json TEXT,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_channel_attachment_message_ordinal (tenant_id, message_id, ordinal),
    UNIQUE KEY uk_channel_attachment_message_file (tenant_id, message_id, file_id),
    KEY idx_channel_attachment_tenant_file (tenant_id, file_id),
    KEY idx_channel_attachment_message (tenant_id, message_id, ordinal)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='渠道消息附件关系';

CREATE TABLE IF NOT EXISTS sys_channel_inbound_event (
    id CHAR(32) NOT NULL,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    integration_id CHAR(32) NOT NULL,
    provider_event_id VARCHAR(255),
    provider_message_id VARCHAR(255),
    dedup_key VARCHAR(255) NOT NULL,
    raw_payload_ref VARCHAR(500),
    status VARCHAR(32) NOT NULL,
    retry_count INT NOT NULL DEFAULT 0,
    lease_owner VARCHAR(64),
    lease_until DATETIME,
    received_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    processed_time DATETIME,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_channel_inbound_dedup (tenant_id, integration_id, dedup_key),
    KEY idx_channel_inbound_status (tenant_id, integration_id, status, lease_until, received_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='渠道入站事件';

CREATE TABLE IF NOT EXISTS sys_channel_delivery_attempt (
    id CHAR(32) NOT NULL,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    delivery_id VARCHAR(64) NOT NULL,
    integration_id CHAR(32) NOT NULL,
    endpoint_id CHAR(32) NOT NULL,
    attempt_number INT NOT NULL,
    status VARCHAR(32) NOT NULL,
    provider_message_id VARCHAR(255),
    safe_error_code VARCHAR(80),
    retryable TINYINT(1) NOT NULL DEFAULT 0,
    attempt_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_channel_delivery_attempt_number (tenant_id, delivery_id, attempt_number),
    KEY idx_channel_delivery_endpoint_time (tenant_id, endpoint_id, attempt_time),
    KEY idx_channel_delivery_status (tenant_id, status, attempt_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='渠道投递尝试';

CREATE TABLE IF NOT EXISTS sys_channel_outbox (
    id CHAR(32) NOT NULL,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    delivery_id VARCHAR(64) NOT NULL,
    integration_id CHAR(32) NOT NULL,
    endpoint_id CHAR(32) NOT NULL,
    message_id CHAR(32) NOT NULL,
    status VARCHAR(32) NOT NULL,
    attempt_count INT NOT NULL DEFAULT 0,
    next_attempt_time DATETIME,
    completed_time DATETIME,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_channel_outbox_delivery (tenant_id, delivery_id),
    KEY idx_channel_outbox_ready (tenant_id, status, next_attempt_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='渠道投递发件箱';
