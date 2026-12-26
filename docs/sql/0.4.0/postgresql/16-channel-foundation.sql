-- Unified channel foundation: tenant-scoped integrations, endpoints, normalized messages,
-- inbound inbox, delivery attempts, and outbound outbox. Safe to re-run.
SET search_path TO public;

CREATE TABLE IF NOT EXISTS sys_channel_integration (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    platform VARCHAR(32) NOT NULL,
    transport_mode VARCHAR(32) NOT NULL,
    display_name VARCHAR(150) NOT NULL,
    credential_ref VARCHAR(500),
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    desired_state VARCHAR(20) NOT NULL DEFAULT 'STOPPED',
    runtime_state VARCHAR(20) NOT NULL DEFAULT 'STOPPED',
    owner_instance VARCHAR(150),
    lease_until TIMESTAMP,
    connection_epoch BIGINT NOT NULL DEFAULT 0,
    heartbeat_time TIMESTAMP,
    config_json TEXT,
    safe_error_code VARCHAR(80),
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_channel_integration_tenant_id UNIQUE (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS idx_channel_integration_tenant_enabled
    ON sys_channel_integration (tenant_id, enabled, platform, transport_mode);

CREATE TABLE IF NOT EXISTS sys_channel_endpoint (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    integration_id CHAR(32) NOT NULL,
    endpoint_type VARCHAR(32) NOT NULL,
    provider_endpoint_id VARCHAR(255),
    conversation_type VARCHAR(32),
    display_name VARCHAR(150) NOT NULL,
    endpoint_cipher TEXT,
    config_json TEXT,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_channel_endpoint_tenant_id UNIQUE (tenant_id, id),
    CONSTRAINT uk_channel_endpoint_provider UNIQUE (tenant_id, integration_id, provider_endpoint_id)
);
CREATE INDEX IF NOT EXISTS idx_channel_endpoint_integration
    ON sys_channel_endpoint (tenant_id, integration_id, enabled);

CREATE TABLE IF NOT EXISTS sys_channel_provider_credential (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    integration_id CHAR(32) NOT NULL,
    endpoint_id CHAR(32) NOT NULL,
    provider VARCHAR(32) NOT NULL,
    credential_name VARCHAR(64) NOT NULL,
    secret_cipher TEXT NOT NULL,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_channel_provider_credential_scope
        UNIQUE (tenant_id, integration_id, endpoint_id, provider, credential_name)
);
CREATE INDEX IF NOT EXISTS idx_channel_provider_credential_endpoint
    ON sys_channel_provider_credential (tenant_id, endpoint_id);

CREATE TABLE IF NOT EXISTS sys_channel_message (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    integration_id CHAR(32) NOT NULL,
    endpoint_id CHAR(32),
    direction VARCHAR(16) NOT NULL,
    message_type VARCHAR(32) NOT NULL,
    schema_version INT NOT NULL,
    payload_json TEXT NOT NULL,
    provider_message_id VARCHAR(255),
    delivery_id VARCHAR(64),
    status VARCHAR(32) NOT NULL,
    trace_id VARCHAR(128),
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_channel_message_tenant_id UNIQUE (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS idx_channel_message_endpoint_time
    ON sys_channel_message (tenant_id, endpoint_id, create_time);
CREATE INDEX IF NOT EXISTS idx_channel_message_delivery
    ON sys_channel_message (tenant_id, delivery_id);
CREATE INDEX IF NOT EXISTS idx_channel_message_provider
    ON sys_channel_message (tenant_id, integration_id, provider_message_id);

-- Authoritative message attachment relation; Storage source bindings never replace these rows.
CREATE TABLE IF NOT EXISTS sys_channel_message_attachment (
    id CHAR(32) PRIMARY KEY,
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
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_channel_attachment_tenant_id UNIQUE (tenant_id, id),
    CONSTRAINT uk_channel_attachment_message_ordinal UNIQUE (tenant_id, message_id, ordinal),
    CONSTRAINT uk_channel_attachment_message_file UNIQUE (tenant_id, message_id, file_id)
);
CREATE INDEX IF NOT EXISTS idx_channel_attachment_tenant_file
    ON sys_channel_message_attachment (tenant_id, file_id);
CREATE INDEX IF NOT EXISTS idx_channel_attachment_message
    ON sys_channel_message_attachment (tenant_id, message_id, ordinal);
COMMENT ON TABLE sys_channel_message_attachment IS '渠道消息附件关系';
COMMENT ON COLUMN sys_channel_message_attachment.provider_media_reference IS '平台媒体引用，不是 Storage fileId 或临时 URL';

CREATE TABLE IF NOT EXISTS sys_channel_inbound_event (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    integration_id CHAR(32) NOT NULL,
    provider_event_id VARCHAR(255),
    provider_message_id VARCHAR(255),
    dedup_key VARCHAR(255) NOT NULL,
    raw_payload_ref VARCHAR(500),
    status VARCHAR(32) NOT NULL,
    retry_count INT NOT NULL DEFAULT 0,
    lease_owner VARCHAR(64),
    lease_until TIMESTAMP,
    received_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    processed_time TIMESTAMP,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_channel_inbound_dedup UNIQUE (tenant_id, integration_id, dedup_key)
);
CREATE INDEX IF NOT EXISTS idx_channel_inbound_status
    ON sys_channel_inbound_event (tenant_id, integration_id, status, lease_until, received_time);

CREATE TABLE IF NOT EXISTS sys_channel_delivery_attempt (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    delivery_id VARCHAR(64) NOT NULL,
    integration_id CHAR(32) NOT NULL,
    endpoint_id CHAR(32) NOT NULL,
    attempt_number INT NOT NULL,
    status VARCHAR(32) NOT NULL,
    provider_message_id VARCHAR(255),
    safe_error_code VARCHAR(80),
    retryable BOOLEAN NOT NULL DEFAULT FALSE,
    attempt_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_channel_delivery_attempt_number UNIQUE (tenant_id, delivery_id, attempt_number)
);
CREATE INDEX IF NOT EXISTS idx_channel_delivery_endpoint_time
    ON sys_channel_delivery_attempt (tenant_id, endpoint_id, attempt_time);
CREATE INDEX IF NOT EXISTS idx_channel_delivery_status
    ON sys_channel_delivery_attempt (tenant_id, status, attempt_time);

CREATE TABLE IF NOT EXISTS sys_channel_outbox (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    delivery_id VARCHAR(64) NOT NULL,
    integration_id CHAR(32) NOT NULL,
    endpoint_id CHAR(32) NOT NULL,
    message_id CHAR(32) NOT NULL,
    status VARCHAR(32) NOT NULL,
    attempt_count INT NOT NULL DEFAULT 0,
    next_attempt_time TIMESTAMP,
    completed_time TIMESTAMP,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_channel_outbox_delivery UNIQUE (tenant_id, delivery_id)
);
CREATE INDEX IF NOT EXISTS idx_channel_outbox_ready
    ON sys_channel_outbox (tenant_id, status, next_attempt_time);

COMMENT ON TABLE sys_channel_integration IS '渠道集成';
COMMENT ON TABLE sys_channel_endpoint IS '渠道端点';
COMMENT ON TABLE sys_channel_message IS '渠道消息';
COMMENT ON TABLE sys_channel_inbound_event IS '渠道入站事件';
COMMENT ON TABLE sys_channel_delivery_attempt IS '渠道投递尝试';
COMMENT ON TABLE sys_channel_outbox IS '渠道投递发件箱';
